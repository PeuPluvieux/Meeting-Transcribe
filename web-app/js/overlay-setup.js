// ==================== SEE-THROUGH OVERLAY: GUIDED SETUP ====================
// A checklist modal: get the helper, allow it in Chrome, send a test caption, start with Windows.
// The page never runs anything: it links to setup_overlay.cmd, which the user opens.
// Nothing at top level may touch WebSocket, navigator or document (load-order test).
const OL_TEST_ID = 9007199254740991;   // never collides with a real caption id
const OL_POLL_MS = 2000;
const OL_POLL_FOR_MS = 15 * 60000;

let olSetup = { open: false, helper: 'unknown', permission: null, asking: false, testSent: false, testSeen: false,
    notSeen: false, removeHelp: false, reason: '', asked: null, since: 0 };
let olPollTimer = null;
let olTestTimer = null;

function openOverlaySetup(reason) {
    const modal = document.getElementById('overlaySetupModal');
    if (!modal) return;
    if (!olSetup.open) {
        Object.assign(olSetup, { open: true, helper: 'unknown', asking: false, testSent: false, notSeen: false,
            removeHelp: false, reason: '', asked: null, since: Date.now(),
            testSeen: !!appStorage.getItem('overlay_setup_done') });
        modal.style.display = '';
        olQueryPermission().then(p => { olSetup.permission = p; renderOverlaySetup(); olSetupPoll(); });
        clearInterval(olPollTimer);
        olPollTimer = setInterval(olSetupPoll, OL_POLL_MS);
    }
    if (reason) olSetup.reason = reason;
    if (reason === 'blocked') olSetup.permission = 'denied';
    if (reason === 'absent') olSetup.helper = 'absent';   // step 1 already says what to do
    renderOverlaySetup();
}

function closeOverlaySetup() {
    olSetup.open = false;
    clearInterval(olPollTimer);
    olPollTimer = null;
    const modal = document.getElementById('overlaySetupModal');
    if (modal) modal.style.display = 'none';
}

// One quiet connect attempt. With nothing listening it fails at once (Chrome can't ask then).
// A listening helper makes Chrome ask, and that socket is kept until it is answered.
function olSetupPoll() {
    if (!olSetup.open) return;
    if (Date.now() - olSetup.since > OL_POLL_FOR_MS) { clearInterval(olPollTimer); olPollTimer = null; return; }
    renderOverlaySetup();   // a recording may have started or stopped
    if (olState === 'connected' || olWs || olSetup.permission === 'denied') return;
    olDropPending();        // a planned retry may be minutes away
    olRetrySince = 0;
    olSilent = true;
    olOpenSocket();
}

// From overlay-link.js: a socket is still waiting after 300 ms / failed without ever connecting.
function olSetupSocketHeld(ws) {
    if (!olSetup.open || ws !== olWs || ws.readyState !== 0 || olSetup.permission === 'granted') return;
    olSetup.helper = 'present';
    olSetup.asking = true;
    renderOverlaySetup();
}

function olSetupSocketFailed(ms) {
    olSetup.asking = false;
    // A socket waiting for "Allow" stays open; one that gives up soon found nothing listening.
    if (ms < 30000 && olSetup.permission !== 'denied') olSetup.helper = 'absent';
    renderOverlaySetup();
}

function olSetupPermission(state) {
    olSetup.permission = state;
    olSetup.asking = false;
    renderOverlaySetup();
}

function olSetupSendTest() {
    if (olState !== 'connected' || appState === 'recording' || appState === 'paused') return;
    clearTimeout(olTestTimer);
    olSend({ type: 'line', id: OL_TEST_ID, text: t('olTestLine'), tr: t('olTestLineTr'), pending: false, t: null });
    olSend({ type: 'show' });
    olTestTimer = setTimeout(() => olSend({ type: 'remove', ids: [OL_TEST_ID] }), 15000);
    olSetup.testSent = true;
    renderOverlaySetup();
}

function olSetupSaw(seen) {
    olSetup.testSeen = seen;
    olSetup.notSeen = !seen;
    renderOverlaySetup();
}

function olSetupSetStartup(on) {
    olSetup.asked = on;
    olSend({ type: 'autostart', on });
}

function olSetupAutostartReply(on) {
    if (olSetup.asked !== null && olSetup.asked !== on) showToast(t('olStartupFailed'), 'warning');
    olSetup.asked = null;
    renderOverlaySetup();
}

function toggleOverlayRemoveHelp() {
    olSetup.removeHelp = !olSetup.removeHelp;
    renderOverlaySetup();
}

function renderOverlaySetup() {
    const modal = document.getElementById('overlaySetupModal');
    if (!olSetup.open || !modal) return;
    const $ = id => document.getElementById(id);
    // Only write what changed: the list is a live region.
    const text = (el, value) => { if (el && el.textContent !== value) el.textContent = value; };
    const show = (id, on) => { const el = $(id); if (el) el.style.display = on ? '' : 'none'; };

    const connected = olState === 'connected';
    const outdated = connected && MTLib.overlayHelperOutdated(olHelperBuild);
    const steps = MTLib.overlaySetupSteps({
        helper: connected ? (outdated ? 'outdated' : 'present') : olSetup.helper,
        permission: olSetup.permission, connected,
        testSent: olSetup.testSent, testSeen: olSetup.testSeen,
        autostart: connected ? olAutostart : null,
    });

    modal.querySelectorAll('[data-k]').forEach(el => text(el, t(el.dataset.k)));
    modal.querySelectorAll('li[data-step]').forEach(li => {
        const state = steps[li.dataset.step];
        li.className = 'ol-' + state;
        text(li.querySelector('.ol-tick'), state === 'done' ? '✓' : state === 'blocked' ? '!' : '');
    });

    const busy = appState === 'recording' || appState === 'paused';
    show('olSetupConnect', !connected);
    $('olSetupTestBtn').disabled = !connected || busy;
    show('olSetupTestBusy', busy);
    show('olSetupSeeRow', olSetup.testSent);
    show('olSetupTestHelp', olSetup.notSeen);
    const box = $('olSetupStartup');
    box.checked = connected && olAutostart === true;
    box.disabled = !connected || outdated;
    show('olSetupRemoveText', olSetup.removeHelp);

    if (steps.allDone) appStorage.setItem('overlay_setup_done', '1');
    const asking = !connected && olSetup.asking && steps.allow !== 'blocked';
    const status = outdated ? 'olUpdate'
        : !connected && olSetup.permission === 'denied' ? 'overlayBlocked'
        : asking ? 'olAllowNow'
        : steps.allDone ? 'olAllDone'
        : !connected && olSetup.reason === 'version' ? 'overlayVersion'
        : '';
    text($('olSetupStatus'), status ? t(status) : '');
}
