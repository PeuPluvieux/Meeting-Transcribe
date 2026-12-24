// ==================== MY NOTES + ENHANCE (v9.15) ====================
// The box beside the live transcript belongs to the meeting being recorded. At Stop its text is
// saved with that meeting and the box is emptied; whatever is typed afterwards is kept (NOTES_CARRY_KEY)
// for the next meeting at 00:00. Enhance adds AI details under each line, using the free Groq key only.
const NOTES_CARRY_KEY = 'notes_carry';
const NOTES_CHUNK_CHARS = 5000;     // as the summary: stays under Groq's tokens/minute
const NOTES_PROMPT_CHARS = 2000;    // notes sent with every chunk
const _notesLatest = new Map();     // meetingId -> note fields written in the background this session
const _enhanceRunning = new Map();  // meetingId -> progress text
let _notesEditingId = null;
let _notesComposing = false;        // IME (Zhuyin, Pinyin): wait for the finished text
let _notesDetached = false;         // Stop pressed: the box no longer belongs to that meeting

const _notesBox = () => document.getElementById('notesBox');
const _notesInMeeting = () => !_notesDetached && (appState === 'recording' || appState === 'paused');
const _hasNotes = md => !!String((md && md.notes) || '').trim();

function saveNotesCarry() {
    const box = _notesBox();
    if (!box) return;
    try {
        if (box.value.trim()) appStorage.setItem(NOTES_CARRY_KEY, box.value);
        else appStorage.removeItem(NOTES_CARRY_KEY);
    } catch (e) { console.warn('[Notes] could not keep the typed notes:', e); }
}

function _syncNotes() {
    const box = _notesBox();
    if (!box) return;
    meetingData.notes = box.value;
    meetingData.notesLines = MTLib.parseNotesLines(box.value, meetingData.notesLines, getElapsedSeconds());
}

function onNotesInput() {
    if (_notesComposing) return;
    if (_notesInMeeting()) { _syncNotes(); scheduleDraftSave(); }
    else saveNotesCarry();
}

function onNotesKeydown(e) {
    if (e.key !== 'Enter' || !(e.ctrlKey || e.metaKey) || e.isComposing) return;
    e.preventDefault();
    const box = e.target;
    box.setRangeText('\n', box.selectionStart, box.selectionEnd, 'end');
    onNotesInput();
    if (_notesInMeeting()) dropBookmark();
}

// Start: what is already in the box (typed after the last Stop) opens the new meeting at 00:00.
function takeCarriedNotes() {
    const text = _notesBox()?.value || '';
    Object.assign(meetingData, { notes: text, notesLines: MTLib.parseNotesLines(text, [], 0),
        enhancedNotes: null, enhanceStatus: 'none', enhanceError: null });
    _notesDetached = false;
    _notesEditingId = null;
}

// Stop / New Meeting, while still recording: the notes go with this meeting and the box is emptied.
function commitNotesAtStop() {
    const box = _notesBox();
    if (!box) return;
    _syncNotes();
    writeDraft();
    box.value = '';
    _notesDetached = true;
    saveNotesCarry();
}

function updateNotesBoxHint() {
    const hint = document.getElementById('notesBoxHint');
    if (hint) hint.textContent = t(_notesInMeeting() ? 'notesHintRec' : 'notesHintNext');
    const box = _notesBox();
    if (box) box.placeholder = t('notesPlaceholder');
    // The processing screen covers the page; the box stays usable for the next meeting's notes.
    document.body?.classList.toggle('notes-above-overlay', appState === 'stopping' || appState === 'processing');
}

// Called by setAppState.
function notesOnAppState(was, now) {
    if (now === 'idle' || now === 'done') {
        _notesDetached = false;
        // A start that failed: the text is still in the box, so keep it there and leave no notes-only draft.
        if ((was === 'recording' || was === 'paused') && now === 'idle') {
            saveNotesCarry();
            if (!meetingData.transcript.length) clearDraft();
        }
        renderNotesTab();
    }
    updateNotesBoxHint();
}

// ---------- saving ----------
// meetingData first and the DB second (as clean-pass does), so a later save carries the new state.
function _patchNotes(id, fields) {
    _notesLatest.set(id, { ..._notesLatest.get(id), ...fields });
    if (currentMeetingId === id) Object.assign(meetingData, fields);
    return patchMeeting(id, m => { Object.assign(m, fields); });
}

// saveMeeting / History load: a record read before a background patch must not undo it.
function applyLatestNotes(meeting) {
    const latest = meeting && _notesLatest.get(meeting.id);
    if (latest) Object.assign(meeting, latest);
}

// ---------- enhance ----------
async function runEnhance(id, { preferClean = false } = {}) {
    if (!id || _enhanceRunning.has(id)) return;
    _enhanceRunning.set(id, t('enhanceStart'));
    try {
        await _enhance(id, preferClean);
    } catch (e) {
        console.warn('[Enhance] failed:', e);
        try { await _patchNotes(id, { enhanceStatus: 'failed', enhanceError: (e && e.message) || String(e) }); }
        catch (e2) { console.warn('[Enhance] could not save the failure:', e2); }
    } finally {
        _enhanceRunning.delete(id);
        renderNotesTab();
    }
}

async function _enhance(id, preferClean) {
    const m = await getMeeting(id);
    if (!m || !_hasNotes(m)) return;
    applyLatestNotes(m);
    const notesLines = m.notesLines?.length ? m.notesLines : MTLib.parseNotesLines(m.notes, [], null);
    const lines = MTLib.enhanceTranscript(m, { preferClean }).map(s => {
        const name = s.speaker && m.speakers?.[s.speaker]?.name;
        return `[${s.timestamp || formatTime(s.startSeconds || 0)}] ${name ? name + ': ' : ''}${String(s.corrected || s.original || '').replace(/\s*\n\s*/g, ' ')}`;
    });
    if (!lines.length) return;   // nothing to add from
    const unavailable = (appStorage.getItem('llm_provider') || 'groq') !== 'groq' ? 'provider'
        : !appStorage.getItem('groq_api_key') ? 'noKey' : null;
    const old = m.enhancedNotes;
    const hash = MTLib.notesHash(notesLines);
    const prevComplete = !!old && old.hash === hash && Array.isArray(old.chunks) && old.chunks.every(Boolean);
    if (unavailable) {
        // A Redo that cannot run keeps the good result already there.
        await _patchNotes(id, prevComplete ? { enhanceStatus: 'done', enhanceError: null } : { enhanceStatus: 'failed', enhanceError: unavailable });
        if (prevComplete) showToast(t('enhanceKept') + ' ' + _enhanceReason(unavailable), 'warning');
        return;
    }
    const chunks = MTLib.chunkByLines(lines, NOTES_CHUNK_CHARS);
    const sourceKey = MTLib.keyFingerprint(chunks.join('\n'));
    // A run that stopped part-way: only the missing parts are sent again.
    const resume = !!old && old.hash === hash && old.sourceKey === sourceKey && old.chunks?.length === chunks.length && !prevComplete;
    const results = chunks.map((_, i) => (resume && old.chunks[i]) || null);
    let numbered = '';
    for (let i = 0; i < notesLines.length; i++) {
        const line = `${i + 1}. ${notesLines[i].text.slice(0, 200)}\n`;
        if (numbered.length + line.length > NOTES_PROMPT_CHARS) break;
        numbered += line;
    }
    if (!(await _patchNotes(id, { enhanceStatus: 'pending', enhanceError: null }))) return;   // meeting deleted
    let error = null;
    for (let i = 0; i < chunks.length; i++) {
        if (results[i]) continue;
        await _refreshRecorderLockState();
        if (_recordingActive()) { error = 'recording'; break; }   // the recording needs the Groq quota
        const progress = t('enhanceRunning').replace('{i}', i + 1).replace('{n}', chunks.length);
        const show = text => { _enhanceRunning.set(id, text); renderNotesTab(); };
        show(progress);
        try {
            results[i] = await _enhanceChunk(numbered, chunks[i], i, chunks.length, s => show(`${progress} ${s}`));
        } catch (e) {
            error = (e && e.message) || String(e);
            break;
        }
    }
    const got = results.filter(Boolean).length;
    if (got < chunks.length && prevComplete) {   // a failed Redo keeps the good result
        await _patchNotes(id, { enhanceStatus: 'done', enhanceError: null });
        showToast(t('enhanceKept') + ' ' + _enhanceReason(error), 'warning');
    } else if (!got) {
        await _patchNotes(id, { enhanceStatus: 'failed', enhanceError: error });
    } else {
        await _patchNotes(id, {
            enhancedNotes: { hash, sourceKey, chunks: results, ...MTLib.mergeEnhancements(notesLines, results) },
            enhanceStatus: got === chunks.length ? 'done' : 'partial',
            enhanceError: got === chunks.length ? null : error
        });
    }
}

async function _enhanceChunk(numbered, chunk, i, total, onStatus) {
    const call = () => groqChat({
        messages: [{ role: 'system', content: NOTES_ENHANCE_PROMPT },
            { role: 'user', content: `USER NOTES:\n${numbered}\nTRANSCRIPT PART ${i + 1} of ${total}:\n${chunk}` }],
        maxTokens: 1500, json: true, onStatus
    });
    const raw = await call();
    let parsed;
    try { parsed = MTLib.parseJsonLoose(raw); }
    catch (e) { parsed = MTLib.parseJsonLoose(await call()); }   // malformed JSON: one more try
    return { additions: Array.isArray(parsed?.additions) ? parsed.additions : [] };
}

// ---------- My Notes tab ----------
function _enhanceReason(code) {
    const key = { noKey: 'enhanceNoKey', provider: 'enhanceProvider', recording: 'enhanceRecording' }[code];
    return key ? t(key) : code || t('enhanceInterrupted');
}

function jumpToNoteTime(sec) {
    const segId = MTLib.nearestSegmentId(meetingData.transcript, sec);
    if (segId != null) jumpToSegment(segId);
}

function renderNotesTab() {
    const content = document.getElementById('notesContent');
    if (!content) return;
    const id = currentMeetingId;
    if (_notesEditingId && _notesEditingId !== id) _notesEditingId = null;
    const editing = !!_notesEditingId;
    const state = MTLib.enhanceState(meetingData, { running: _enhanceRunning.has(id) });
    const hasText = MTLib.liveTranscriptOf(meetingData)?.length > 0;
    const idle = appState === 'idle' || appState === 'done';

    let hint = '';
    if (state === 'running') hint = _enhanceRunning.get(id);
    else if (state === 'done') hint = t('enhanceDoneHint');
    else if (state === 'stale') hint = t('enhanceStaleHint');
    else if (state === 'partial') hint = t('enhancePartialHint') + ' ' + _enhanceReason(meetingData.enhanceError);
    else if (state === 'failed') hint = t('enhanceFailedHint') + ' ' + _enhanceReason(meetingData.enhanceError);
    else if (state === 'none' && hasText) hint = t('enhanceNoneHint');
    const hintEl = document.getElementById('notesHint');
    hintEl.textContent = hint;
    hintEl.style.display = hint && !editing ? '' : 'none';

    const redo = document.getElementById('btnNotesRedo');
    redo.textContent = t(state === 'failed' || state === 'partial' ? 'enhanceRetry' : state === 'none' ? 'enhanceRun' : 'enhanceRedo');
    redo.style.display = !editing && id && hasText && !['empty', 'running'].includes(state) ? '' : 'none';
    redo.disabled = !idle;
    const edit = document.getElementById('btnNotesEdit');
    edit.style.display = !editing && id && !['empty', 'running'].includes(state) ? '' : 'none';
    edit.disabled = !idle;
    document.getElementById('notesEditArea').style.display = editing ? '' : 'none';
    content.style.display = editing ? 'none' : '';
    if (state === 'empty') {
        content.textContent = '';
        const p = document.createElement('p');
        p.className = 'no-items';
        p.textContent = t('notesTabEmpty');
        content.appendChild(p);
    } else {
        MTLib.renderNotes(document, content, meetingData, jumpToNoteTime, { alsoTitle: t('notesAlso') });
    }
}

function startEditingNotes() {
    if (!currentMeetingId) return;
    _notesEditingId = currentMeetingId;
    const box = document.getElementById('notesEditBox');
    box.value = meetingData.notes || '';
    renderNotesTab();
    box.focus();
}

function cancelEditingNotes() {
    _notesEditingId = null;
    renderNotesTab();
}

async function saveEditedNotes() {
    const id = _notesEditingId;
    if (!id || id !== currentMeetingId) return cancelEditingNotes();
    const notes = document.getElementById('notesEditBox').value;
    const notesLines = MTLib.parseNotesLines(notes, meetingData.notesLines, null);
    _notesEditingId = null;
    const fields = { notes, notesLines };
    if (!notesLines.length) Object.assign(fields, { enhancedNotes: null, enhanceStatus: 'none', enhanceError: null });
    try { await _patchNotes(id, fields); }
    catch (e) { showToast(t('saveFailedDraftKept') + ' ' + (e.message || ''), 'error'); }
    renderNotesTab();
}

function initNotes() {
    const box = _notesBox();
    if (!box) return;
    box.value = appStorage.getItem(NOTES_CARRY_KEY) || '';
    box.addEventListener('input', onNotesInput);
    box.addEventListener('compositionstart', () => { _notesComposing = true; });
    box.addEventListener('compositionend', () => { _notesComposing = false; onNotesInput(); });
    box.addEventListener('keydown', onNotesKeydown);
    document.getElementById('btnNotesRedo').addEventListener('click', () => {
        if (appState === 'idle' || appState === 'done') runEnhance(currentMeetingId, { preferClean: true });
    });
    document.getElementById('btnNotesEdit').addEventListener('click', startEditingNotes);
    document.getElementById('btnNotesSave').addEventListener('click', saveEditedNotes);
    document.getElementById('btnNotesCancel').addEventListener('click', cancelEditingNotes);
    updateNotesBoxHint();
}
