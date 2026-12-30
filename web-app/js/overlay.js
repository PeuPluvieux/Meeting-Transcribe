// ==================== FLOATING OVERLAY ====================
// Pop-out captions (Document PiP). The line list is kept even while the window is closed, so
// reopening shows the meeting so far. Caption text is speech/LLM output: textContent only.
let pipWindow = null;
let pipCaptionEl = null;
let pipInterimEl = null;
let pipLatestEl = null;
let pipWarnEl = null;
let pipEls = new Map();      // segId → line element in the open window
let pipFollow = true;        // stick to the newest line until the user scrolls up
let pipItems = [];           // { segId, original, translated, pending, pendingSince, startSeconds }
const pipById = new Map();
const PIP_KEEP = 3000;       // lines kept in memory
const PIP_SHOWN = 1000;      // lines shown in the window
const PIP_STALE_MS = 30000;  // a translation that never answers stops showing "translating…"
let pipDropped = false;      // lines have left memory in this meeting
let pipSettings = MTLib.loadPipSettings(appStorage);
let pipInterim = '';
let pipInterimQueued = false;
const pipWarn = { mic: null, micSince: 0, groqUntil: 0 };
let pipTicker = null;

const PIP_VIEW_MODES = ['original', 'translation', 'both'];
const PIP_VIEW_KEYS = { original: 'pipViewOrig', translation: 'pipViewTrans', both: 'pipViewBoth' };

function pipIsOpen() { return !!(pipWindow && !pipWindow.closed && pipCaptionEl); }

function pipMake(tag, props = {}) {
    return Object.assign(pipWindow.document.createElement(tag), props);
}

// ---------- Lines ----------
function renderPipLine(item) {
    let el = pipEls.get(item.segId);
    if (!el) {
        el = pipMake('div', { className: 'pip-line' });
        el.append(pipMake('div', { className: 'pip-time' }), pipMake('div', { className: 'pip-main' }), pipMake('div', { className: 'pip-sub' }));
        pipEls.set(item.segId, el);
    }
    // showTime always on here: the body.pip-show-time class hides or shows it without a re-render.
    const line = MTLib.formatPipLine(item, pipSettings.view, { showTime: true, translatingLabel: t('pipTranslating'), staleMs: PIP_STALE_MS });
    const [time, main, sub] = el.children;
    el.dataset.state = line.state;
    time.textContent = line.time;
    main.textContent = line.main;
    sub.textContent = line.sub;
    sub.hidden = !line.sub;
    return el;
}

// The placeholder (no lines) or the "earlier lines" note (some lines not shown) at the top.
function syncPipNotes() {
    const want = !pipItems.length ? 'pip-placeholder' : (pipDropped || pipEls.size < pipItems.length) ? 'pip-earlier' : null;
    for (const cls of ['pip-placeholder', 'pip-earlier']) {
        const el = pipCaptionEl.querySelector('.' + cls);
        if (cls !== want) el?.remove();
        else if (!el) pipCaptionEl.prepend(pipMake('div', { className: cls, textContent: t(cls === 'pip-earlier' ? 'pipEarlier' : 'pipPlaceholder') }));
    }
}

// Trims only while following, so lines never disappear under someone reading back.
function trimPipDom() {
    if (!pipFollow) return;
    for (const [id, el] of pipEls) {      // Map order = line order
        if (pipEls.size <= PIP_SHOWN) break;
        el.remove();
        pipEls.delete(id);
    }
}

function followPip() {
    if (!pipIsOpen() || !pipFollow) return;
    const el = pipCaptionEl;
    // The PiP window's own frame callback: the main tab is usually hidden during a meeting.
    pipWindow.requestAnimationFrame(() => { if (pipFollow) el.scrollTop = el.scrollHeight; });
}

function pushOverlayCaption(text, segId, { startSeconds, expectTranslation = false } = {}) {
    if (!text?.trim()) return;
    const item = { segId, original: text, translated: null, pending: !!expectTranslation, pendingSince: Date.now(), startSeconds };
    pipItems.push(item);
    pipById.set(segId, item);
    while (pipItems.length > PIP_KEEP) {
        const old = pipItems.shift();
        pipById.delete(old.segId);
        pipEls.get(old.segId)?.remove();
        pipEls.delete(old.segId);
        pipDropped = true;
    }
    if (item.pending) {
        setTimeout(() => MTLib.safeCall(refreshPipLine, item), PIP_STALE_MS + 100);
    }
    MTLib.safeCall(olLine, item);
    if (!pipIsOpen()) return;
    pipCaptionEl.insertBefore(renderPipLine(item), pipInterimEl);
    trimPipDom();
    syncPipNotes();
    followPip();
}

function refreshPipLine(item) {
    if (!pipIsOpen() || pipById.get(item.segId) !== item || !pipEls.has(item.segId)) return;
    renderPipLine(item);
    followPip();
}

// translated = null when the translation failed or was not needed.
function updateOverlayTranslation(segId, translated) {
    const item = pipById.get(segId);
    if (!item) return;   // the line was removed
    item.translated = translated || null;
    item.pending = false;
    MTLib.safeCall(olTranslation, segId, item.translated);
    refreshPipLine(item);
}

// Echo dedupe removes mic lines that were already shown; drop just those from the captions.
function removeOverlayCaptions(segIds) {
    if (!segIds?.length) return;
    const drop = new Set(segIds);
    pipItems = pipItems.filter(x => !drop.has(x.segId));
    for (const id of drop) {
        pipById.delete(id);
        pipEls.get(id)?.remove();
        pipEls.delete(id);
    }
    MTLib.safeCall(olRemove, [...drop]);
    if (pipIsOpen()) syncPipNotes();
}

// New meeting: segment ids start again at 0, so nothing from the old one may stay.
function resetOverlayCaptions() {
    pipItems = [];
    pipById.clear();
    pipDropped = false;
    pipFollow = true;
    pipWarn.groqUntil = 0;
    setOverlayInterim('');
    MTLib.safeCall(olReset);
    if (pipIsOpen()) {
        pipEls.forEach(el => el.remove());
        pipEls.clear();
        pipLatestEl.hidden = true;
        syncPipNotes();
        renderPipWarning();
    }
}

function setOverlayInterim(text) {
    pipInterim = text || '';
    MTLib.safeCall(olInterim, pipInterim);
    if (!pipIsOpen() || pipInterimQueued) return;
    pipInterimQueued = true;   // at most one paint per frame
    pipWindow.requestAnimationFrame(() => {
        pipInterimQueued = false;
        paintPipInterim();
    });
}

function paintPipInterim() {
    if (!pipIsOpen()) return;
    pipInterimEl.textContent = pipInterim;
    pipInterimEl.hidden = !pipInterim;
    followPip();
}

// ---------- Warnings ----------
function noteOverlayMic(status) {
    const mic = (status === 'lost' || status === 'reconnecting') ? status : null;
    if (mic !== pipWarn.mic) { pipWarn.mic = mic; pipWarn.micSince = mic ? Date.now() : 0; }
    MTLib.safeCall(olStatus);
    renderPipWarning();
}

function noteOverlayGroqWait(ms) {
    pipWarn.groqUntil = ms > 0 ? Date.now() + Math.max(ms, 4000) : 0;
    MTLib.safeCall(olStatus);
    renderPipWarning();
}

// The warning to show right now ('' for none). Also used by the see-through overlay.
function pipWarningText(now) {
    const kind = MTLib.pickPipWarning(pipWarn, now);
    if (kind === 'mic') return t('pipMicLost');
    if (kind === 'groq') return t('pipGroqWait').replace('{wait}', fmtWait(pipWarn.groqUntil - now));
    if (kind === 'reconnect') return t('pipReconnecting');
    return '';
}

function renderPipWarning() {
    if (!pipIsOpen()) return;
    const now = Date.now();
    const text = pipWarningText(now);
    // role=status: only write on change, or a screen reader repeats it every second.
    if (pipWarnEl.textContent !== text) pipWarnEl.textContent = text;
    pipWarnEl.hidden = !text;
    // A 1 s ticker so a warning appears (reconnecting, after 5 s) and expires (Groq) on time.
    const waiting = pipWarn.groqUntil > now || pipWarn.mic === 'reconnecting';
    if (waiting && !pipTicker) pipTicker = setInterval(renderPipWarning, 1000);
    else if (!waiting) stopPipTicker();
}

function stopPipTicker() {
    if (pipTicker) { clearInterval(pipTicker); pipTicker = null; }
}

// ---------- Window ----------
const PIP_CSS = `
    *, *::before, *::after { box-sizing: border-box; margin: 0; padding: 0; }
    [hidden] { display: none !important; }
    body {
        --bg: #121212; --bar: #1c1c1c; --line: #2c2c2c; --fg: #fff; --sub: rgba(255,255,255,.6); --wait: rgba(255,255,255,.45);
        color-scheme: dark; --btn: #2a2a2a; --btn-hover: #3d3d3d; --rec: #4a1f1f; --rec-fg: #fca5a5;
        background: var(--bg); color: var(--fg);
        font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', system-ui, sans-serif;
        font-size: 16px; line-height: 1.45; overflow: hidden; height: 100vh; display: flex; flex-direction: column;
    }
    body[data-theme="light"] {
        color-scheme: light; --bg: #fafafa; --bar: #f0f0f0; --line: #ddd; --fg: #111; --sub: #555; --wait: #888;
        --btn: #e4e4e4; --btn-hover: #d2d2d2; --rec: #fde2e2; --rec-fg: #b91c1c;
    }
    #pipHeader { display: flex; align-items: center; justify-content: space-between; gap: 6px; padding: 5px 8px; background: var(--bar); border-bottom: 1px solid var(--line); flex-shrink: 0; }
    #pipLeft { display: flex; align-items: center; gap: 6px; flex: 1; min-width: 0; font-size: 11px; font-weight: 500; color: var(--sub); }
    #pipDot { width: 8px; height: 8px; border-radius: 50%; background: var(--wait); flex-shrink: 0; }
    #pipDot.recording { background: #f44; box-shadow: 0 0 6px #f44; animation: blink 1.2s infinite; }
    #pipDot.paused { background: #f59e0b; }
    @keyframes blink { 0%,100%{opacity:1} 50%{opacity:0.4} }
    #pipStatus { white-space: nowrap; overflow: hidden; text-overflow: ellipsis; min-width: 0; }
    #pipTimer { font-variant-numeric: tabular-nums; flex-shrink: 0; }
    #pipControls { display: flex; gap: 3px; flex-shrink: 0; }
    .pip-btn { background: var(--btn); border: none; color: var(--fg); cursor: pointer; border-radius: 5px; padding: 3px 7px; font-size: 11px; font-family: inherit; white-space: nowrap; }
    .pip-btn:hover:not(:disabled) { background: var(--btn-hover); }
    .pip-btn:disabled { opacity: 0.35; cursor: not-allowed; }
    .pip-btn-record { background: var(--rec); color: var(--rec-fg); }
    .pip-hover { opacity: 0; pointer-events: none; transition: opacity .2s; }
    body.pip-show .pip-hover { opacity: 1; pointer-events: auto; }
    #pipWarn { background: #f59e0b; color: #111; font-size: 12px; font-weight: 600; padding: 4px 10px; flex-shrink: 0; }
    #pipScroll { position: relative; flex: 1; min-height: 0; display: flex; flex-direction: column; }
    #pipCaptions { flex: 1; min-height: 0; overflow-y: auto; padding: 8px 14px; display: flex; flex-direction: column; gap: 6px; font-size: var(--pip-size, 20px); }
    #pipCaptions > * { flex-shrink: 0; }
    #pipCaptions > :first-child { margin-top: auto; }
    .pip-main { font-weight: 500; overflow-wrap: anywhere; white-space: pre-wrap; }
    .pip-sub { font-size: .7em; color: var(--sub); overflow-wrap: anywhere; white-space: pre-wrap; }
    .pip-line[data-state="pending"] .pip-sub { font-style: italic; color: var(--wait); }
    .pip-line:not(:nth-last-child(-n+3)) { opacity: .75; }
    .pip-time { display: none; font-size: .6em; color: var(--sub); font-variant-numeric: tabular-nums; }
    body.pip-show-time .pip-time { display: block; }
    .pip-interim { color: var(--wait); font-size: .85em; overflow-wrap: anywhere; }
    .pip-placeholder, .pip-earlier { color: var(--wait); font-size: 13px; font-style: italic; text-align: center; padding: 6px 0; }
    .pip-chip { position: absolute; left: 50%; bottom: 6px; transform: translateX(-50%); background: #2563eb; color: #fff; border: none; border-radius: 999px; padding: 4px 14px; font-size: 12px; font-weight: 600; font-family: inherit; cursor: pointer; white-space: nowrap; }
    #pipFooter { display: flex; align-items: center; gap: 6px; padding: 7px 8px; border-top: 1px solid var(--line); background: var(--bar); flex-shrink: 0; }
    #pipRecordBtn, #pipStopBtn { flex: 1; padding: 6px 10px; font-size: 12px; border-radius: 6px; }
    #pipBmkBtn { padding: 6px 8px; font-size: 12px; border-radius: 6px; }
`;

function pipButton(id, label, title, onClick, extraClass = '') {
    const b = pipMake('button', { id, type: 'button', className: ('pip-btn ' + extraClass).trim(), textContent: label, title });
    b.addEventListener('click', onClick);
    return b;
}

function applyPipSettings() {
    const body = pipWindow.document.body;
    body.dataset.theme = pipSettings.theme;
    body.style.setProperty('--pip-size', pipSettings.size + 'px');
    body.classList.toggle('pip-show-time', pipSettings.showTime);
    const view = pipWindow.document.getElementById('pipViewBtn');
    if (view) view.textContent = t(PIP_VIEW_KEYS[pipSettings.view]);
    const theme = pipWindow.document.getElementById('pipThemeBtn');
    if (theme) theme.textContent = pipSettings.theme === 'dark' ? '☀' : '☾';
    pipWindow.document.getElementById('pipTimeBtn')?.setAttribute('aria-pressed', String(pipSettings.showTime));
}

function changePipSettings(patch) {
    if (!pipIsOpen()) return;
    Object.assign(pipSettings, patch);
    MTLib.savePipSettings(appStorage, pipSettings);
    applyPipSettings();
    if ('view' in patch) pipEls.forEach((el, id) => renderPipLine(pipById.get(id)));
    followPip();
}

function buildPipWindow() {
    const doc = pipWindow.document;
    doc.head.appendChild(pipMake('style', { textContent: PIP_CSS }));

    const header = pipMake('div', { id: 'pipHeader' });
    const left = pipMake('div', { id: 'pipLeft' });
    left.append(pipMake('div', { id: 'pipDot' }), pipMake('span', { id: 'pipStatus' }),
        pipMake('span', { id: 'pipTimer', textContent: document.getElementById('timer')?.textContent || '00:00:00' }));
    const controls = pipMake('div', { id: 'pipControls', className: 'pip-hover' });
    controls.append(
        pipButton('pipViewBtn', '', t('pipViewTitle'), () =>
            changePipSettings({ view: PIP_VIEW_MODES[(PIP_VIEW_MODES.indexOf(pipSettings.view) + 1) % PIP_VIEW_MODES.length] })),
        pipButton('pipSmallerBtn', 'A−', t('pipSmaller'), () => changePipSettings({ size: MTLib.stepPipSize(pipSettings.size, -1) })),
        pipButton('pipBiggerBtn', 'A+', t('pipBigger'), () => changePipSettings({ size: MTLib.stepPipSize(pipSettings.size, 1) })),
        pipButton('pipThemeBtn', '', t('pipThemeTitle'), () => changePipSettings({ theme: pipSettings.theme === 'dark' ? 'light' : 'dark' })),
        pipButton('pipTimeBtn', '🕒', t('pipTimeTitle'), () => changePipSettings({ showTime: !pipSettings.showTime })),
    );
    header.append(left, controls);

    pipWarnEl = pipMake('div', { id: 'pipWarn', hidden: true });
    pipWarnEl.setAttribute('role', 'status');

    const scroll = pipMake('div', { id: 'pipScroll' });
    pipCaptionEl = pipMake('div', { id: 'pipCaptions' });
    pipInterimEl = pipMake('div', { className: 'pip-interim', hidden: true });
    pipCaptionEl.appendChild(pipInterimEl);
    pipLatestEl = pipMake('button', { id: 'pipLatest', type: 'button', className: 'pip-chip', textContent: t('pipLatest'), hidden: true });
    scroll.append(pipCaptionEl, pipLatestEl);

    const footer = pipMake('div', { id: 'pipFooter', className: 'pip-hover' });
    footer.append(
        pipButton('pipRecordBtn', '⏺ Start', 'Start / Pause / Resume recording', () => handleRecordButton(), 'pip-btn-record'),
        pipButton('pipStopBtn', '⏹ Stop & Process', 'Stop and process', () => stopRecording()),
        pipButton('pipBmkBtn', '📌', 'Drop bookmark (B)', () => dropBookmark()),
    );
    doc.body.append(header, pipWarnEl, scroll, footer);

    pipEls = new Map();
    pipFollow = true;
    pipInterimQueued = false;
    for (const item of pipItems.slice(-PIP_SHOWN)) pipCaptionEl.insertBefore(renderPipLine(item), pipInterimEl);
    applyPipSettings();
    syncPipNotes();

    pipCaptionEl.addEventListener('scroll', () => {
        pipFollow = MTLib.isNearBottom(pipCaptionEl.scrollTop, pipCaptionEl.clientHeight, pipCaptionEl.scrollHeight);
        pipLatestEl.hidden = pipFollow;
    });
    pipLatestEl.addEventListener('click', () => {
        pipFollow = true;
        pipLatestEl.hidden = true;
        trimPipDom();
        syncPipNotes();
        pipCaptionEl.scrollTop = pipCaptionEl.scrollHeight;
    });
}

// Buttons show on hover or keyboard focus (and for 3 s after opening); dot, timer and warnings always.
function wirePipHover(win) {
    const doc = win.document;
    let hovering = false, keyboard = false, opening = true;
    const paint = () => doc.body.classList.toggle('pip-show', hovering || keyboard || opening);
    doc.documentElement.addEventListener('pointerenter', () => { hovering = true; paint(); });
    doc.documentElement.addEventListener('pointerleave', () => { hovering = false; opening = false; paint(); });
    doc.addEventListener('focusin', e => { keyboard = e.target.matches(':focus-visible'); paint(); });
    doc.addEventListener('focusout', () => { keyboard = false; paint(); });
    setTimeout(() => { opening = false; if (!win.closed) paint(); }, 3000);
    paint();
}

let pipOpening = false;
async function openDocumentPiP() {
    if (pipWindow && !pipWindow.closed) {
        pipWindow.close();
        return;
    }
    if (pipOpening) return;
    pipOpening = true;
    try { await openCaptionWindow(); } finally { pipOpening = false; }
}

async function openCaptionWindow() {
    // The see-through overlay, when it is there, replaces the pop-out: ask before opening, so the
    // pop-out never flashes up first. The check is short enough to keep the click's permission.
    if (typeof olTakeOver === 'function' && await olTakeOver()) {
        showToast(t('overlayPipHidden'), 'info');
        return;
    }
    if (!('documentPictureInPicture' in window)) {
        showToast('Pop-out overlay requires Chrome or Edge 114+', 'warning');
        return;
    }
    try {
        pipSettings = MTLib.loadPipSettings(appStorage);
        const win = await window.documentPictureInPicture.requestWindow({ width: pipSettings.w, height: pipSettings.h });
        pipWindow = win;
        buildPipWindow();
        wirePipHover(win);

        // Remember the inner size (outer* is nonsense in a PiP window).
        let sizeTimer = null;
        const saveSize = () => {
            if (!(win.innerWidth > 0 && win.innerHeight > 0)) return;
            Object.assign(pipSettings, { w: win.innerWidth, h: win.innerHeight });
            MTLib.savePipSettings(appStorage, pipSettings);
        };
        win.addEventListener('resize', () => {
            followPip();
            clearTimeout(sizeTimer);
            sizeTimer = setTimeout(saveSize, 500);
        });

        updatePiPControls();   // sync initial state
        renderPipWarning();
        paintPipInterim();
        followPip();
        updatePiPButtonState(true);
        win.addEventListener('pagehide', () => {
            clearTimeout(sizeTimer);
            saveSize();
            if (pipWindow !== win) return;
            stopPipTicker();
            pipWindow = null;
            pipCaptionEl = pipInterimEl = pipLatestEl = pipWarnEl = null;
            pipEls = new Map();
            updatePiPButtonState(false);
        });
    } catch (e) {
        showToast('Could not open pop-out: ' + e.message, 'error');
    }
}

function updatePiPControls() {
    if (appState !== 'recording') MTLib.safeCall(setOverlayInterim, '');
    if (appState === 'idle' || appState === 'done' || appState === 'processing') pipWarn.groqUntil = 0;
    MTLib.safeCall(olStatus);
    if (!pipWindow || pipWindow.closed) return;
    MTLib.safeCall(renderPipWarning);
    const pd = pipWindow.document;
    const recBtn = pd.getElementById('pipRecordBtn');
    const stopBtn = pd.getElementById('pipStopBtn');
    const bmkBtn = pd.getElementById('pipBmkBtn');
    const dot = pd.getElementById('pipDot');
    const statusEl = pd.getElementById('pipStatus');

    const isActive = appState === 'recording' || appState === 'paused';
    if (stopBtn) stopBtn.disabled = !isActive;
    if (bmkBtn) bmkBtn.disabled = !isActive;

    if (recBtn) {
        if (appState === 'recording') { recBtn.textContent = '⏸ Pause'; recBtn.disabled = false; }
        else if (appState === 'paused') { recBtn.textContent = '▶ Resume'; recBtn.disabled = false; }
        else if (appState === 'idle' || appState === 'done') { recBtn.textContent = '⏺ ' + (appState === 'done' ? 'New Rec' : 'Start'); recBtn.disabled = false; }
        else { recBtn.textContent = '⏺ Start'; recBtn.disabled = true; }
    }

    if (dot) {
        dot.classList.toggle('recording', appState === 'recording');
        dot.classList.toggle('paused', appState === 'paused');
    }
    if (statusEl) {
        const labels = { idle: t('pipReady'), recording: t('pipRecording'), paused: t('pipPaused'), processing: t('pipProcessing'), stopping: t('pipStopping'), done: t('pipDone') };
        statusEl.textContent = labels[appState] || appState;
    }
}

function updatePiPButtonState(active) {
    const lost = document.getElementById('overlayLostChip');
    if (active && lost) lost.style.display = 'none';
    const btn = document.getElementById('pipToggleBtn');
    if (!btn) return;
    btn.classList.toggle('active', active);
    btn.title = active ? 'Close pop-out overlay' : 'Pop-out overlay (always on top)';
}
