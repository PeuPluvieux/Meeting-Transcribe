// ============================================================
// Meeting Notes AI v9.14.0
// Mic: Web Speech API OR Gladia (switchable) + System Audio via Groq Whisper
// ============================================================

// ==================== DEFAULT CONFIG ====================
// Paste your Groq key here to pre-load it for all users.
// Leave empty ('') if you want users to enter it in Settings.
const DEFAULT_GROQ_KEY = '';

const APP_VERSION = '9.15.0-dev.8';

// ==================== CHANNEL / STORAGE NAMESPACE ====================
// /beta/ is the same origin as the live app, so it must use separate storage.
// `?beta` forces beta mode on localhost for testing.
const IS_BETA = /\/beta\//.test(location.pathname) || new URLSearchParams(location.search).has('beta');
const STORAGE_PREFIX = IS_BETA ? 'beta:' : '';
const appStorage = MTLib.namespacedStorage(localStorage, STORAGE_PREFIX);
// Every localStorage key this app owns. Used by "Copy My Settings From Main App".
const APP_SETTING_KEYS = ['anthropic_api_key', 'auto_cleanup_enabled', 'auto_cleanup_limit', 'auto_correct_enabled',
    'claude_project_url', 'filler_filter_enabled', 'gemini_api_key', 'gladia_api_key', 'groq_api_key', 'llm_provider',
    'meeting_transcription_provider', 'mic_provider', 'mitac_gpt_url', 'ollama_model', 'openai_api_key', 'source_lang',
    'target_lang', 'theme', 'transcript_display_mode', 'translation_provider', 'ui_lang', 'webhook_url',
    'meeting_ai_knowledge_base', 'keep_meeting_audio', 'clean_pass_auto', 'local_whisper_fallback',
    'ask_ai_claude_url', 'ask_ai_copilot_url', 'notes_carry', 'pip_settings', 'overlay_setup_done'];

// ==================== DEV / TEST PARAMS ====================
// ?replay            — "Add Meeting Audio" plays a local audio file instead of screen-share
// ?replay=audible    — same, and you can hear it
// ?nomic             — don't start the mic (clean replay tests)
// ?fault=groq429:N     — first N Groq calls return 429 (retry-after: 2)
// ?fault=groq429long:N — first N Groq calls return 429 (retry-after: 60) → forces the backup model
// ?fault=groqfail      — every Groq call returns 500
const DEV_PARAMS = new URLSearchParams(location.search);
const REPLAY_MODE = DEV_PARAMS.has('replay');
const _fault = (() => {
    const f = DEV_PARAMS.get('fault') || '';
    const m = /groq429:(\d+)/.exec(f);
    const l = /groq429long:(\d+)/.exec(f);
    return { groq429: m ? parseInt(m[1], 10) : 0, groq429long: l ? parseInt(l[1], 10) : 0, groqFail: f.includes('groqfail') };
})();

const sleep = ms => new Promise(r => setTimeout(r, ms));

// Defined here (not in UI helpers): TAB_ID in the drafts section calls it at load time.
function generateUUID() {
    return 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, c => {
        const r = Math.random() * 16 | 0;
        return (c === 'x' ? r : (r & 0x3 | 0x8)).toString(16);
    });
}

async function groqFetch(url, opts) {
    if (_fault.groqFail) {
        return new Response(JSON.stringify({ error: { message: 'Injected failure (?fault=groqfail)' } }), { status: 500 });
    }
    if (_fault.groq429 > 0) {
        _fault.groq429--;
        return new Response(JSON.stringify({ error: { message: 'Injected rate limit (?fault=groq429)' } }),
            { status: 429, headers: { 'retry-after': '2' } });
    }
    if (_fault.groq429long > 0) {
        _fault.groq429long--;
        return new Response(JSON.stringify({ error: { message: 'Injected long rate limit (?fault=groq429long)' } }),
            { status: 429, headers: { 'retry-after': '60' } });
    }
    return fetch(url, opts);
}

function pickAudioFile() {
    return new Promise((resolve, reject) => {
        const input = document.createElement('input');
        input.type = 'file';
        input.accept = 'audio/*';
        input.onchange = () => input.files[0] ? resolve(input.files[0]) : reject(new Error('No file chosen'));
        input.addEventListener('cancel', () => reject(Object.assign(new Error('Replay cancelled'), { name: 'NotAllowedError' })));
        input.click();
    });
}

async function getReplayStream() {
    const file = await pickAudioFile();
    const ctx = new AudioContext();
    await ctx.resume();
    const buf = await ctx.decodeAudioData(await file.arrayBuffer());
    const src = ctx.createBufferSource();
    src.buffer = buf;
    const dest = ctx.createMediaStreamDestination();
    src.connect(dest);
    if (DEV_PARAMS.get('replay') === 'audible') src.connect(ctx.destination);
    src.onended = () => showToast('Replay finished — press Stop to test the final flush.', 'info');
    src.start();
    showToast(`Replaying ${file.name} (${Math.round(buf.duration)}s)`, 'info');
    return dest.stream;
}

// ==================== MODEL IDS (single place to update) ====================
// Groq IDs verified against GET /openai/v1/models on 2026-10-29 (see Task 5 Step 1).
const MODELS = {
    groqWhisperLive: ['whisper-large-v3-turbo', 'whisper-large-v3'], // separate quotas → automatic fallback
    groqWhisperClean: ['whisper-large-v3', 'whisper-large-v3-turbo'], // clean pass: accuracy first
    groqChat: [
        { id: 'openai/gpt-oss-120b', extra: { reasoning_effort: 'low' } },
        { id: 'qwen/qwen3.8-27b',   extra: {} },
        { id: 'openai/gpt-oss-20b', extra: { reasoning_effort: 'low' } },
    ],
    claudeSummary: 'claude-sonnet-5-5',
    claudeTranslate: 'claude-haiku-5-5',
    gemini: 'gemini-2.5-flash',
};

// ==================== APP STATE ====================
let appState = 'idle';

function getAppState() { return appState; }
function setAppState(newState) {
    const previous = appState;
    appState = newState;
    if (newState === 'idle' || newState === 'done') releaseRecorderLock(); // defined in scheduler.js (call time)
    if (newState === 'idle' || newState === 'done') { if (typeof stopAudioStore === 'function') stopAudioStore().catch(() => {}); }
    updateRecordingUI();
    if (typeof notesOnAppState === 'function') notesOnAppState(previous, newState);
    // The banner drawn during processing has its buttons disabled; redraw once the app is idle again.
    if ((newState === 'idle' || newState === 'done') && typeof refreshMissingAudioBanner === 'function') refreshMissingAudioBanner();
    if ((newState === 'idle' || newState === 'done') && typeof refreshCleanPassUI === 'function') refreshCleanPassUI();
    // A clean pass that finished while this tab was processing is announced now.
    if ((newState === 'idle' || newState === 'done') && typeof announcePendingCleanReady === 'function') announcePendingCleanReady();
}

// ==================== RECORDING VARS ====================
let recordingStartTime = null;     // When recording started (ms)
let pausedDuration = 0;            // Total ms spent paused
let pauseStartTime = null;         // When current pause started
let timerInterval = null;

// ==================== TRANSCRIPT ====================
let currentSegmentId = 0;
let interimElement = null;
let interimTranslateTimer = null;
let lastInterimTranslation = '';
// Last segment added per source, for the 3 s exact-repeat guard (a shared slot dropped the better meeting copy).
const _lastAdded = { mic: { text: '', at: 0 }, meeting: { text: '', at: 0 } };

// ==================== PARAGRAPH TRANSCRIPT STATE ====================
let _currentParaGroup = null;
let _currentParaText  = null;
let _currentParaTransEl = null;
let _interimSpan = null;
let _lastSegmentEndedAt = 0;
let _currentParaLang = null;
const PARA_GAP_MS = 8000; // 8s gap before a new paragraph block

// ==================== SPEECH WATCHDOG ====================
let _lastSpeechResultAt = 0;
let _speechWatchdogTimer = null;
const SPEECH_WATCHDOG_MS = 25000; // if no result for 25s, assume Chrome API died
// A mic error after the meeting has started must not end the meeting (that greyed out Stop while
// meeting audio kept recording). Only a failure before the first onstart aborts the start.
let _speechStartedThisMeeting = false;
let _micLost = false;
let meetingData = {
    transcript: [],
    bookmarks: [],
    fullTranscript: '',
    summary: '',
    keyPoints: [],
    keyDecisions: [],
    actionItems: [],
    actionItemsChecked: [],
    nextSteps: [],
    citations: null
};

