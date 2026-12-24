// ==================== AI LIBRARY (v9.15) ====================
// Writes every meeting into a folder the user picks (e.g. OneDrive), one Markdown file per month,
// so a Copilot Notebook (or any AI) can answer across all meetings. No API: plain files.
// Rules (sherlock S7-S9b): a meeting that auto-cleanup removed stays in its file (archive);
// one deleted by hand is taken out. Beta writes "(beta)" files. A library error never fails a save.
const LIB_DB_NAME = DB_NAME + '-library';
const LIB_STORE = 'kv';
const LIB_SAVE_DELAY_MS = 3000;       // after a save / rename / delete
const LIB_PATCH_DELAY_MS = 60000;     // clean-pass progress patches: write once it settles, not per window
const LIB_RETRY_MAX_MS = 10 * 60000;

let _libDb = null;
let _libHandle = null;
let _libPermission = 'none';          // none | granted | prompt
let _libPending = new Set();
let _libRemoved = new Set();
let _libTimer = null;
let _libRetryMs = 0;
let _libStatus = { lastAt: 0, lastFile: '', error: '' };
let _libWriting = false;
let _libDirtyAgain = new Set();       // months changed while a write was running

function aiLibrarySupported() { return typeof window.showDirectoryPicker === 'function'; }

function _libOpen() {
    if (_libDb) return Promise.resolve(_libDb);
    return new Promise((resolve, reject) => {
        const req = indexedDB.open(LIB_DB_NAME, 1);
        req.onupgradeneeded = () => { if (!req.result.objectStoreNames.contains(LIB_STORE)) req.result.createObjectStore(LIB_STORE); };
        req.onsuccess = () => { _libDb = req.result; resolve(_libDb); };
        req.onerror = () => reject(req.error);
    });
}
async function _libGet(key) {
    const d = await _libOpen();
    return new Promise((resolve, reject) => {
        const r = d.transaction(LIB_STORE, 'readonly').objectStore(LIB_STORE).get(key);
        r.onsuccess = () => resolve(r.result);
        r.onerror = () => reject(r.error);
    });
}
async function _libSet(key, value) {
    const d = await _libOpen();
    return new Promise((resolve, reject) => {
        const tx = d.transaction(LIB_STORE, 'readwrite');
        tx.objectStore(LIB_STORE).put(value, key);
        tx.oncomplete = () => resolve();
        tx.onerror = () => reject(tx.error);
    });
}
const _libPersistPending = () => _libSet('pending', [..._libPending]).catch(() => {});

async function initAiLibrary() {
    if (!aiLibrarySupported()) { _libRenderSettings(); return; }
    try {
        _libHandle = (await _libGet('handle')) || null;
        _libPending = new Set((await _libGet('pending')) || []);
        _libRemoved = new Set((await _libGet('removed')) || []);
        _libStatus = { ...(_libStatus), ...((await _libGet('status')) || {}), error: '' };
        if (_libHandle) {
            _libPermission = (await _libHandle.queryPermission({ mode: 'readwrite' })) === 'granted' ? 'granted' : 'prompt';
            if (_libPermission === 'granted' && _libPending.size) _libSchedule(LIB_SAVE_DELAY_MS);
        }
    } catch (e) {
        console.warn('[AI Library] init failed:', e);
    }
    _libRenderSettings();
}

// Called by db.js after a meeting is saved / patched / deleted. Never throws.
function libraryOnChange(timestamps, { patch = false } = {}) {
    try {
        if (!_libHandle) return;   // no folder chosen: nothing to keep track of
        for (const ts of timestamps) {
            if (!Number.isFinite(ts)) continue;
            const month = MTLib.monthKey(ts);
            _libPending.add(month);
            if (_libWriting) _libDirtyAgain.add(month);   // the running write may already be past this month
        }
        _libPersistPending();
        _libSchedule(patch ? LIB_PATCH_DELAY_MS : LIB_SAVE_DELAY_MS);
    } catch (e) { console.warn('[AI Library] change hook:', e); }
}

// History ✕ (deleted by hand): take it out of the library too. Auto-cleanup does not call this.
function markLibraryRemoved(id) {
    if (!id) return;
    _libRemoved.add(id);
    _libSet('removed', [..._libRemoved]).catch(() => {});
}

function _libSchedule(delay) {
    clearTimeout(_libTimer);
    _libTimer = setTimeout(_libFlush, delay);
}

async function _libFlush() {
    _libTimer = null;
    if (!_libHandle || !_libPending.size) return;
    if (_libWriting) { _libSchedule(LIB_SAVE_DELAY_MS); return; }
    try {
        if ((await _libHandle.queryPermission({ mode: 'readwrite' })) !== 'granted') {
            _libPermission = 'prompt';
            _libRenderSettings();
            return;   // pending stays; the reconnect click writes it
        }
    } catch (e) { /* treat as a write error below */ }
    _libPermission = 'granted';
    _libWriting = true;
    try {
        const run = () => _libWritePending();
        if (navigator.locks?.request) await navigator.locks.request('mt-ai-library-' + LIB_DB_NAME, run);   // two tabs never write at once
        else await run();
        _libRetryMs = 0;
        _libStatus.error = '';
    } catch (e) {
        if (e && (e.name === 'NotAllowedError' || e.name === 'SecurityError')) {
            _libPermission = 'prompt';
        } else {
            // Folder moved / file locked by OneDrive / disk full: retry with back-off, and say why.
            _libStatus.error = (e && (e.name || e.message)) || 'error';
            _libRetryMs = Math.min(LIB_RETRY_MAX_MS, _libRetryMs ? _libRetryMs * 2 : 30000);
            _libSchedule(_libRetryMs);
        }
        console.warn('[AI Library] write failed:', e);
    } finally {
        _libWriting = false;
        if (_libDirtyAgain.size) {
            _libDirtyAgain.forEach(m => _libPending.add(m));
            _libDirtyAgain.clear();
            _libPersistPending();
            if (!_libTimer) _libSchedule(LIB_SAVE_DELAY_MS);
        }
        _libRenderSettings();
    }
}

async function _libWritePending() {
    const all = await getAllMeetings();
    const allIds = new Set(all.map(m => m.id));
    for (const month of [..._libPending].sort()) {
        const name = MTLib.libraryFileName(month, IS_BETA);
        let existingText = '';
        try {
            const fh = await _libHandle.getFileHandle(name);
            existingText = await (await fh.getFile()).text();
        } catch (e) {
            if (e.name !== 'NotFoundError') throw e;
        }
        const { text } = MTLib.buildMonthMarkdown(all, month, { existingText, allIds, removedIds: _libRemoved });
        if (!text) {
            if (existingText) await _libHandle.removeEntry(name).catch(e => { if (e.name !== 'NotFoundError') throw e; });
        } else if (text !== existingText) {
            const fh = await _libHandle.getFileHandle(name, { create: true });
            const w = await fh.createWritable();   // replaces the file only when close() succeeds
            await w.write(text);
            await w.close();
            _libStatus.lastAt = Date.now();
            _libStatus.lastFile = name;
        }
        _libPending.delete(month);   // only after the month is safely written
        await _libPersistPending();
    }
    await _libSet('status', { lastAt: _libStatus.lastAt, lastFile: _libStatus.lastFile }).catch(() => {});
}

async function chooseLibraryFolder() {
    if (!aiLibrarySupported()) return;
    try {
        const handle = await window.showDirectoryPicker({ id: 'mt-ai-library', mode: 'readwrite' });
        _libHandle = handle;
        _libPermission = 'granted';
        await _libSet('handle', handle);
        _libRenderSettings();
        await rebuildAllMonths();
    } catch (e) {
        if (e && e.name === 'AbortError') return;   // picker closed
        showToast(t('libChooseFailed') + ' ' + (e.message || ''), 'error');
    }
}

// The reconnect click (requestPermission needs a click).
async function reconnectLibrary() {
    if (!_libHandle) return chooseLibraryFolder();
    try {
        const p = await _libHandle.requestPermission({ mode: 'readwrite' });
        _libPermission = p === 'granted' ? 'granted' : 'prompt';
        _libRenderSettings();
        if (_libPermission === 'granted') _libSchedule(0);
    } catch (e) {
        showToast(t('libChooseFailed') + ' ' + (e.message || ''), 'error');
    }
}

async function rebuildAllMonths() {
    if (!_libHandle) { showToast(t('libNoFolder'), 'warning'); return; }
    try {
        const all = await getAllMeetings();
        all.forEach(m => { if (Number.isFinite(m.timestamp)) _libPending.add(MTLib.monthKey(m.timestamp)); });
        await _libPersistPending();
        if (!_libPending.size) { showToast(t('libNothing'), 'info'); return; }
        await _libFlush();
        if (!_libPending.size) showToast(t('libRebuilt'), 'success');
    } catch (e) {
        showToast(t('libChooseFailed') + ' ' + (e.message || ''), 'error');
    }
}

function _libRenderSettings() {
    const section = document.getElementById('aiLibrarySection');
    const chip = document.getElementById('libraryChip');
    const supported = aiLibrarySupported();
    if (section) section.style.display = supported ? '' : 'none';
    if (chip) chip.style.display = (supported && _libHandle && _libPermission === 'prompt') ? '' : 'none';
    const folderEl = document.getElementById('libFolderName');
    if (folderEl) folderEl.textContent = _libHandle ? _libHandle.name : t('libNoFolderYet');
    const chooseBtn = document.getElementById('libChooseBtn');
    if (chooseBtn) chooseBtn.textContent = _libHandle ? t('libChangeFolder') : t('libChooseFolder');
    const rebuildBtn = document.getElementById('libRebuildBtn');
    if (rebuildBtn) rebuildBtn.disabled = !_libHandle;
    const statusEl = document.getElementById('libStatus');
    if (statusEl) {
        let s = '';
        if (_libHandle && _libPermission === 'prompt') s = t('libPaused');
        else if (_libStatus.error) s = t('libWriteFailed').replace('{reason}', _libStatus.error);
        else if (_libStatus.lastAt) s = t('libLastWritten').replace('{time}', new Date(_libStatus.lastAt).toLocaleString([], { month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit' })).replace('{file}', _libStatus.lastFile);
        statusEl.textContent = s;
    }
}
