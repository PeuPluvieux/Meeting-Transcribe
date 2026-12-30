// ==================== SEE-THROUGH OVERLAY LINK ====================
// Sends the pop-out's caption feed to the local helper (overlay/caption_overlay.py).
// First connect is a click: Chrome asks for permission to reach this PC at that moment.
// Once allowed, the app also tries once by itself on page load.
// The setup checklist around this is in overlay-setup.js.
// Nothing at top level may touch WebSocket, navigator or document (load-order test).
const OL_URL = 'ws://127.0.0.1:8767';
const OL_HINT_MS = 4000;              // still connecting: Chrome is probably asking
const OL_CONNECT_MS = 60000;
const OL_PROBE_MS = 400;              // pop-out button: how long to wait for the helper
const OL_RETRY_FOR_MS = 30 * 60000;   // after a drop, keep trying this long

let olWs = null;
let olState = 'off';                  // off | connecting | connected | retrying
let olLocked = false;
let olPipWasOpen = false;
let olRetryTimer = null;
let olRetrySince = 0;                 // 0 = not retrying a dropped link
let olAttempt = 0;
let olHintTimer = null;
let olGiveUpTimer = null;
let olInterimTimer = null;
let olInterimText = '';
let olInterimSentAt = 0;
let olLastStatus = null;
let olTicker = null;
let olPermission = null;              // Promise of 'granted' | 'denied' | 'prompt' | null
let olSilent = false;                 // the page-load attempt: no toasts, button unchanged
let olHadConnected = false;           // in this page
let olAvailable = false;              // Windows desktop
let olProbeDone = null;               // set while the pop-out button waits for an answer
let olPermStatus = null;              // Chrome's PermissionStatus, kept to notice "Allow"
let olHelperBuild = 0;                // from the helper's hello
let olAutostart = false;              // the helper's "Start with Windows"
let olOpenedAt = 0;

function overlayIsConnected() { return olState === 'connected'; }

function olSend(obj) {
    if (!obj || olState !== 'connected' || !olWs || olWs.readyState !== WebSocket.OPEN) return;
    try { olWs.send(JSON.stringify(obj)); } catch (e) { console.warn('[overlay]', e); }
}

// ---------- Feed (called from overlay.js; no-ops unless connected) ----------
function olLine(item) { olSend(MTLib.overlayLineMsg(item)); }

function olTranslation(segId, translated) {
    olSend({ type: 'translation', id: segId, tr: translated ? String(translated).slice(0, 2000) : null });
}

function olRemove(ids) {
    for (let i = 0; i < ids.length; i += 500) olSend({ type: 'remove', ids: ids.slice(i, i + 500) });
}

function olReset() {
    clearTimeout(olInterimTimer);
    olInterimTimer = null;
    olInterimText = '';
    olLastStatus = null;   // reset clears the helper's warning, so send the status again
    olSend({ type: 'reset' });
    olStatus();
}

function olFlushInterim() {
    olInterimTimer = null;
    olInterimSentAt = Date.now();
    olSend({ type: 'interim', text: olInterimText.slice(-1000) });
}

// At most ~5 a second, and the latest text always gets through.
function olInterim(text) {
    if (olState !== 'connected') return;
    olInterimText = text || '';
    // Send at once when due: the tab is usually hidden, where Chrome slows timers to 1 a second.
    if (MTLib.interimDue(olInterimSentAt, Date.now())) { clearTimeout(olInterimTimer); olFlushInterim(); }
    else if (!olInterimTimer) olInterimTimer = setTimeout(olFlushInterim, Math.max(0, olInterimSentAt + 200 - Date.now()));
}

function olStatus() {
    if (olState !== 'connected') return;
    const msg = MTLib.overlayStatusMsg(appState, getElapsedSeconds(), pipWarningText(Date.now()));
    const key = msg.state + '|' + msg.warn;   // the helper runs its own clock
    if (key === olLastStatus) return;
    olLastStatus = key;
    olSend(msg);
}

// ---------- Connection ----------
function initOverlayLink() {
    if (!/Windows/.test(navigator.userAgent)) return;   // phones and Macs never see it
    olAvailable = true;
    const btn = document.getElementById('overlayLinkBtn');
    if (btn) btn.style.display = '';
    const help = document.getElementById('overlaySetupLink');
    if (help) help.style.display = '';
    renderOverlayLink();
    olAutoConnect();
}

function olQueryPermission() {
    return Promise.resolve()
        .then(() => navigator.permissions.query({ name: 'loopback-network' }))
        .then(p => { olWatchPermission(p); return p.state; }, () => null);
}

function olWatchPermission(status) {
    if (olPermStatus) return;
    olPermStatus = status;
    status.onchange = olPermissionChanged;
}

// A socket opened before "Allow" stays held by Chrome, and the helper gives up on it after 10 s.
// So on the grant: drop it and open a fresh one (no prompt, no click needed).
function olPermissionChanged() {
    const state = olPermStatus.state;
    olPermission = Promise.resolve(state);
    MTLib.safeCall(olSetupPermission, state);
    if (state !== 'granted' || olState === 'connected') return;
    const silent = olWs ? olSilent : true;
    olDropPending();
    olRetrySince = 0;
    olSilent = silent;
    olOpenSocket();
}

async function olAutoConnect() {
    const plan = MTLib.overlayLoadPlan(await olQueryPermission(), true, olHadConnected);
    if (!plan.connect || olState !== 'off' || olWs) return;   // the user may have clicked meanwhile
    olSilent = true;
    olOpenSocket();
}

function renderOverlayLink() {
    MTLib.safeCall(renderOverlaySetup);
    const help = document.getElementById('overlaySetupLink');
    if (help) help.title = t('olSetupLinkTitle');
    const btn = document.getElementById('overlayLinkBtn');
    if (!btn) return;
    const connected = olState === 'connected';
    btn.textContent = t(connected ? 'overlayConnected' : olState === 'connecting' && !olSilent ? 'overlayConnecting' : 'overlayConnect');
    btn.title = connected ? t('overlayDisconnectTitle') : '';
    btn.classList.toggle('connected', connected);
    const unlock = document.getElementById('overlayUnlockBtn');
    if (unlock) unlock.style.display = connected && olLocked ? '' : 'none';
}

function toggleOverlayLink() {
    if (olState === 'connected' || (olState === 'connecting' && !olSilent)) { disconnectOverlay(); return; }
    connectOverlay();
    if (!appStorage.getItem('overlay_setup_done')) openOverlaySetup();   // first time
}

// Forget a socket still in flight (and any planned retry), or the helper would see two tabs.
function olDropPending() {
    clearTimeout(olRetryTimer);
    clearTimeout(olHintTimer);
    clearTimeout(olGiveUpTimer);
    if (olWs) {
        olWs.onmessage = olWs.onclose = null;
        olWs.close();
        olWs = null;
    }
    olState = 'off';
}

// The pop-out button asks first. true = the overlay has the captions, so no pop-out.
// Only when Chrome already allows it: a permission prompt belongs to the Connect button.
async function olTakeOver() {
    if (!olAvailable) return false;
    if (olState !== 'connected') {
        if (await olQueryPermission() !== 'granted') return false;
        if (olState !== 'connected' && !await olProbe()) return false;
        olPipWasOpen = true;   // captions were asked for: offer the pop-out if the helper closes
    }
    olSend({ type: 'show' });
    return true;
}

// One quiet, short connect attempt. A planned retry carries on if it fails.
function olProbe() {
    const retrySince = olState === 'retrying' ? olRetrySince : 0;
    olDropPending();
    olSilent = true;
    olRetrySince = 0;
    return new Promise(resolve => {
        const timer = setTimeout(() => { if (olWs) olClosed(olWs, 1000); }, OL_PROBE_MS);
        olProbeDone = ok => {
            clearTimeout(timer);
            olProbeDone = null;
            if (!ok && retrySince && olState === 'off') {
                olRetrySince = retrySince;
                olState = 'retrying';
                olRetryTimer = setTimeout(olOpenSocket, MTLib.overlayBackoffMs(olAttempt));
            }
            resolve(ok);
        };
        olOpenSocket();
    });
}

function connectOverlay() {
    olProbeDone?.(false);
    olDropPending();
    olSilent = false;
    olRetrySince = 0;
    olAttempt = 0;
    olOpenSocket();
    // Only used to word the error. Not awaited: the socket must be created inside the click.
    olPermission = olQueryPermission();
    if (olWs) olHintTimer = setTimeout(() => { if (!olSetup.open) showToast(t('overlayAllowHint'), 'info'); }, OL_HINT_MS);
}

function olOpenSocket() {
    let ws;
    try { ws = new WebSocket(OL_URL); }
    catch (e) { console.warn('[overlay]', e); olState = 'off'; renderOverlayLink(); if (!olSilent) openOverlaySetup('absent'); olProbeDone?.(false); return; }
    olWs = ws;
    olOpenedAt = Date.now();
    setTimeout(() => MTLib.safeCall(olSetupSocketHeld, ws), 300);
    if (!olRetrySince) olState = 'connecting';
    renderOverlayLink();
    olGiveUpTimer = setTimeout(() => { if (ws === olWs && olState !== 'connected') olClosed(ws, 1006); }, OL_CONNECT_MS);
    ws.onmessage = e => { if (ws === olWs) olMessage(ws, e.data); };
    ws.onclose = e => olClosed(ws, e.code);
}

function olMessage(ws, data) {
    const msg = MTLib.parseOverlayHelperMsg(data);
    if (olState !== 'connected') {
        if (msg?.type === 'hello') { olConnected(msg); return; }
        if (msg?.type === 'error') return;   // busy: the close code follows
        const silent = olSilent;
        olClosed(ws, 4000);
        if (!silent) openOverlaySetup('version');
        return;
    }
    if (!msg) return;
    if (msg.type === 'locked') { olLocked = msg.locked; renderOverlayLink(); }
    else if (msg.type === 'autostart') { olAutostart = msg.on; MTLib.safeCall(olSetupAutostartReply, msg.on); }
    else if (msg.type === 'cmd' && (appState === 'recording' || appState === 'paused')) {
        // Never starts a recording.
        if (msg.cmd === 'pause') handleRecordButton();
        else dropBookmark();
    }
}

function olConnected(hello) {
    clearTimeout(olHintTimer);
    clearTimeout(olGiveUpTimer);
    const quiet = olSilent;
    olState = 'connected';
    olHelperBuild = hello.build;
    olAutostart = hello.autostart;
    olSetup.asking = false;
    olSetup.reason = '';
    olSilent = false;
    olHadConnected = true;
    olAttempt = 0;
    olRetrySince = 0;
    olLocked = hello.locked;
    olLastStatus = null;
    olInterimSentAt = 0;
    olSend({ type: 'hello', app: 'mt-app', v: 1, appVersion: APP_VERSION, lang: appStorage.getItem('ui_lang') === 'zh-TW' ? 'zh' : 'en' });
    olSend({ type: 'reset' });
    MTLib.overlayBacklog(pipItems).forEach(olSend);
    olStatus();
    if (pipInterim) olInterim(pipInterim);

    // The overlay replaces the pop-out; remember that it was there.
    const chip = document.getElementById('overlayLostChip');
    olPipWasOpen = pipIsOpen() || chip?.style.display === '';
    if (chip) chip.style.display = 'none';
    if (pipWindow && !pipWindow.closed) pipWindow.close();

    clearInterval(olTicker);
    olTicker = setInterval(olStatus, 1000);   // timed warnings appear and expire
    renderOverlayLink();
    if (MTLib.overlayHelperOutdated(olHelperBuild)) {
        // Never a surprise window on page load or in a meeting; captions flow either way.
        if (!quiet && appState !== 'recording' && appState !== 'paused') openOverlaySetup('outdated');
        else if (!olSetup.open) showToast(t('olUpdate'), 'warning');
    }
    olProbeDone?.(true);
}

// The one place a socket ends: close event, our own disconnect, or a timeout.
function olClosed(ws, code) {
    if (ws !== olWs) return;
    olWs = null;
    ws.onmessage = ws.onclose = null;
    try { ws.close(code === 4000 ? 4000 : 1000); } catch { /* already closed */ }
    clearTimeout(olHintTimer);
    clearTimeout(olGiveUpTimer);
    clearTimeout(olInterimTimer);
    olInterimTimer = null;
    clearInterval(olTicker);
    olTicker = null;
    olLocked = false;
    const was = olState;
    olState = 'off';
    if (was === 'connected') olSetup.helper = 'unknown';
    else if (code === 1006) MTLib.safeCall(olSetupSocketFailed, Date.now() - olOpenedAt);

    if (was === 'connected') {
        // A click is needed to open a pop-out, so offer one.
        const chip = document.getElementById('overlayLostChip');
        if (chip && olPipWasOpen) chip.style.display = '';
    }
    const final = code === 1000 || code === 4000 || code === 4001 || code === 4002;
    if (code === 4002) { if (!olSilent) showToast(t('overlayBusy'), 'warning'); }
    else if (!final && (was === 'connected' || was === 'retrying')) {
        if (was === 'connected') olRetrySince = Date.now();
        if (Date.now() - olRetrySince < OL_RETRY_FOR_MS) {
            olState = 'retrying';
            olRetryTimer = setTimeout(olOpenSocket, MTLib.overlayBackoffMs(olAttempt++));
        }
    } else if (!final && was === 'connecting' && !olSilent) {
        Promise.resolve(olPermission).then(p => openOverlaySetup(p === 'denied' ? 'blocked' : 'absent'));
    }
    if (olState === 'off') { olRetrySince = 0; olSilent = false; }
    renderOverlayLink();
    olProbeDone?.(false);
}

function disconnectOverlay() {
    clearTimeout(olRetryTimer);
    if (olWs) olClosed(olWs, 1000);
    else { olState = 'off'; olRetrySince = 0; renderOverlayLink(); }
}

function unlockOverlay() { olSend({ type: 'unlock' }); }

function reopenPipAfterOverlay() {
    const chip = document.getElementById('overlayLostChip');
    if (chip) chip.style.display = 'none';
    openDocumentPiP();   // first thing in the click, so Chrome allows the window
}
