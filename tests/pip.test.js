// Pop-out captions (Phase 7): pure helpers.
const test = require('node:test');
const assert = require('node:assert/strict');
const M = require('../web-app/js/lib/mt-lib.js');

function store(initial = {}) {
    const data = new Map(Object.entries(initial));
    return { getItem: k => (data.has(k) ? data.get(k) : null), setItem: (k, v) => data.set(k, String(v)) };
}
const load = obj => M.loadPipSettings(store({ pip_settings: typeof obj === 'string' ? obj : JSON.stringify(obj) }));
const DEF = { view: 'both', size: 20, theme: 'dark', showTime: false, w: 480, h: 320 };

test('loadPipSettings: missing key, bad JSON, non-object and a throwing storage give the defaults', () => {
    assert.deepEqual(M.loadPipSettings(store()), DEF);
    for (const bad of ['{nope', 'null', '5', '"x"']) assert.deepEqual(load(bad), DEF, bad);
    assert.deepEqual(M.loadPipSettings({ getItem() { throw new Error('denied'); } }), DEF);
    assert.deepEqual(M.PIP_DEFAULTS, DEF);
});

test('loadPipSettings: each field is checked on its own', () => {
    assert.equal(load({ size: 30 }).size, 20);
    assert.equal(load({ size: '20' }).size, 20);
    assert.equal(load({ size: 28 }).size, 28);
    assert.equal(load({ view: 'x' }).view, 'both');
    assert.equal(load({ view: 'original' }).view, 'original');
    assert.equal(load({ theme: 'pink' }).theme, 'dark');
    assert.equal(load({ showTime: 'yes' }).showTime, false);
    assert.equal(load({ w: 99999 }).w, 1600);
    assert.equal(load({ w: 1 }).w, 240);
    assert.equal(load({ h: 10 }).h, 160);
    assert.equal(load({ h: 5000 }).h, 1200);
    assert.equal(load({ w: 500.6 }).w, 501);
    assert.equal(load({ w: null }).w, 480);
    assert.equal(load({ h: 'abc' }).h, 320);
    assert.deepEqual(load({ theme: 'light', evil: 1 }), { ...DEF, theme: 'light' });
});

test('savePipSettings: validates, round-trips, and returns false when storage throws', () => {
    const s = store();
    assert.equal(M.savePipSettings(s, { view: 'translation', size: 28, theme: 'light', showTime: true, w: NaN, h: 400, x: 1 }), true);
    assert.deepEqual(M.loadPipSettings(s), { view: 'translation', size: 28, theme: 'light', showTime: true, w: 480, h: 400 });
    assert.equal(M.savePipSettings({ setItem() { throw new Error('quota'); } }, DEF), false);
});

test('stepPipSize stays inside 16..28', () => {
    assert.equal(M.stepPipSize(20, 1), 24);
    assert.equal(M.stepPipSize(20, -1), 16);
    assert.equal(M.stepPipSize(28, 1), 28);
    assert.equal(M.stepPipSize(16, -1), 16);
    assert.equal(M.stepPipSize(99, 1), 24);   // unknown size counts as the default
});

const item = extra => ({ original: 'orig', translated: null, pending: false, pendingSince: 1000, startSeconds: 75, ...extra });
const fmt = (it, view, extra = {}) => M.formatPipLine(it, view, { translatingLabel: 'translating…', now: 2000, ...extra });
const pick = r => ({ main: r.main, sub: r.sub, state: r.state });

test('formatPipLine: every view × translated / pending / neither', () => {
    const tr = item({ translated: 'tr' }), pend = item({ pending: true }), none = item();
    for (const it of [tr, pend, none]) assert.deepEqual(pick(fmt(it, 'original')), { main: 'orig', sub: '', state: 'orig' });
    assert.deepEqual(pick(fmt(tr, 'translation')), { main: 'tr', sub: '', state: 'done' });
    assert.deepEqual(pick(fmt(pend, 'translation')), { main: 'orig', sub: 'translating…', state: 'pending' });
    assert.deepEqual(pick(fmt(none, 'translation')), { main: 'orig', sub: '', state: 'orig' });
    assert.deepEqual(pick(fmt(tr, 'both')), { main: 'tr', sub: 'orig', state: 'done' });
    assert.deepEqual(pick(fmt(pend, 'both')), { main: 'orig', sub: 'translating…', state: 'pending' });
    assert.deepEqual(pick(fmt(none, 'both')), { main: 'orig', sub: '', state: 'orig' });
});

test('formatPipLine: pending is dropped after staleMs', () => {
    const it = item({ pending: true });
    assert.equal(fmt(it, 'both', { now: 30999 }).state, 'pending');
    assert.deepEqual(pick(fmt(it, 'both', { now: 31000 })), { main: 'orig', sub: '', state: 'orig' });
});

test('formatPipLine: meeting time, plain strings, markup untouched', () => {
    assert.equal(fmt(item(), 'both').time, '');
    assert.equal(fmt(item(), 'both', { showTime: true }).time, '1:15');
    assert.equal(fmt(item({ startSeconds: 3725 }), 'both', { showTime: true }).time, '1:02:05');
    assert.equal(fmt(item({ startSeconds: 0 }), 'both', { showTime: true }).time, '0:00');
    assert.equal(fmt(item({ startSeconds: undefined }), 'both', { showTime: true }).time, '');
    const xss = '<img src=x onerror=alert(1)> "q"';
    const r = fmt(item({ original: xss }), 'both');
    assert.equal(r.main, xss);
    for (const v of Object.values(r)) assert.equal(typeof v, 'string');
});

test('expectsTranslation mirrors translateText', () => {
    assert.equal(M.expectsTranslation('hello', null, 'en-US', 'none'), false);
    assert.equal(M.expectsTranslation('hello', null, 'en-US', 'en'), false);
    assert.equal(M.expectsTranslation('你好嗎', null, 'zh-TW', 'en'), true);
    assert.equal(M.expectsTranslation('hello', 'en', 'zh-TW+en-US', 'en'), false);
    assert.equal(M.expectsTranslation('你好嗎', 'zh', 'en-US', 'en'), true);
    assert.equal(M.expectsTranslation(' a ', null, 'zh-TW', 'en'), false);
});

test('isNearBottom: boundary and slack', () => {
    assert.equal(M.isNearBottom(700, 300, 1000), true);
    assert.equal(M.isNearBottom(676, 300, 1000), true);
    assert.equal(M.isNearBottom(675, 300, 1000), false);
    assert.equal(M.isNearBottom(675, 300, 1000, 30), true);
    assert.equal(M.isNearBottom(0, 300, 200), true);
});

test('pickPipWarning: mic lost beats groq beats reconnect', () => {
    const w = (mic, micSince, groqUntil) => ({ mic, micSince, groqUntil });
    assert.equal(M.pickPipWarning(w(null, 0, 0), 10000), null);
    assert.equal(M.pickPipWarning(w('lost', 10000, 20000), 10000), 'mic');
    assert.equal(M.pickPipWarning(w(null, 0, 20000), 10000), 'groq');
    assert.equal(M.pickPipWarning(w(null, 0, 20000), 20000), null);   // expired
    assert.equal(M.pickPipWarning(w('reconnecting', 10000, 0), 14900), null);
    assert.equal(M.pickPipWarning(w('reconnecting', 10000, 0), 15000), 'reconnect');
    assert.equal(M.pickPipWarning(w('reconnecting', 10000, 30000), 16000), 'groq');
});

test('safeCall returns the value and swallows a throw', () => {
    assert.equal(M.safeCall((a, b) => a + b, 2, 3), 5);
    const warn = console.warn;
    let logged = 0;
    console.warn = () => { logged++; };
    try { assert.equal(M.safeCall(() => { throw new Error('x'); }), undefined); }
    finally { console.warn = warn; }
    assert.equal(logged, 1);
});
