// Pure message builders/validators for the see-through caption overlay (Phase 8).
const { test } = require('node:test');
const assert = require('node:assert');
const M = require('../web-app/js/lib/mt-lib.js');

const item = (over = {}) => ({ segId: 1, original: 'hello', translated: null, pending: false, pendingSince: 0, startSeconds: 3, ...over });

test('overlayLineMsg has the exact line shape', () => {
    assert.deepEqual(M.overlayLineMsg(item({ translated: '你好' })),
        { type: 'line', id: 1, text: 'hello', tr: '你好', pending: false, t: 3 });
});

test('overlayLineMsg truncates, nulls a bad time and rejects a bad id or empty text', () => {
    const m = M.overlayLineMsg(item({ original: 'a'.repeat(3000), translated: 'b'.repeat(3000), startSeconds: undefined }));
    assert.equal(m.text.length, 2000);
    assert.equal(m.tr.length, 2000);
    assert.equal(m.t, null);
    for (const startSeconds of [NaN, Infinity, -1, '3']) assert.equal(M.overlayLineMsg(item({ startSeconds })).t, null);
    for (const segId of [-1, 1.5, '1', null, 2 ** 60]) assert.equal(M.overlayLineMsg(item({ segId })), null);
    assert.equal(M.overlayLineMsg(item({ original: '' })), null);
});

test('overlayLineMsg does not cut a surrogate pair in half', () => {
    const m = M.overlayLineMsg(item({ original: 'a'.repeat(1999) + '😀' }));
    assert.equal(m.text, 'a'.repeat(1999));
});

test('overlayLineMsg: pending goes stale after 30 s', () => {
    assert.equal(M.overlayLineMsg(item({ pending: true, pendingSince: 1000 }), 2000).pending, true);
    assert.equal(M.overlayLineMsg(item({ pending: true, pendingSince: 1000 }), 40000).pending, false);
});

test('overlayStatusMsg clamps elapsed and warn; unknown state is idle', () => {
    assert.deepEqual(M.overlayStatusMsg('recording', 12.7, 'x'.repeat(300)),
        { type: 'status', state: 'recording', elapsed: 12, warn: 'x'.repeat(200) });
    assert.deepEqual(M.overlayStatusMsg('weird', -5, undefined), { type: 'status', state: 'idle', elapsed: 0, warn: '' });
    assert.equal(M.overlayStatusMsg('paused', NaN, '').elapsed, 0);
});

test('parseOverlayHelperMsg accepts the helper shapes', () => {
    const p = o => M.parseOverlayHelperMsg(JSON.stringify(o));
    assert.deepEqual(p({ type: 'hello', app: 'mt-overlay', v: 1, locked: false }), { type: 'hello', locked: false, autostart: false, build: 0 });
    assert.deepEqual(p({ type: 'cmd', cmd: 'pause' }), { type: 'cmd', cmd: 'pause' });
    assert.deepEqual(p({ type: 'cmd', cmd: 'bookmark' }), { type: 'cmd', cmd: 'bookmark' });
    assert.deepEqual(p({ type: 'locked', locked: true }), { type: 'locked', locked: true });
    assert.deepEqual(p({ type: 'bye', reason: 'user-closed' }), { type: 'bye' });
    assert.deepEqual(p({ type: 'error', reason: 'busy' }), { type: 'error', reason: 'busy' });
});

test('parseOverlayHelperMsg rejects everything else', () => {
    const bad = ['not json', '[]', 'null', '5', '',
        JSON.stringify({ type: 'hello', app: 'other', v: 1, locked: false }),
        JSON.stringify({ type: 'hello', app: 'mt-overlay', v: 2, locked: false }),
        JSON.stringify({ type: 'cmd', cmd: 'start' }),
        JSON.stringify({ type: 'cmd', cmd: 'stop' }),
        JSON.stringify({ type: 'locked', locked: 'yes' }),
        JSON.stringify({ type: 'line', id: 1 }),
        JSON.stringify({ type: 'cmd', cmd: 'pause', pad: 'x'.repeat(5000) })];
    for (const raw of bad) assert.equal(M.parseOverlayHelperMsg(raw), null, raw.slice(0, 60));
    assert.equal(M.parseOverlayHelperMsg(new ArrayBuffer(4)), null);
});

test('overlayBackoffMs is 30 s, 60 s, 120 s then 300 s, never below 30 s', () => {
    assert.deepEqual([0, 1, 2, 3, 4].map(M.overlayBackoffMs), [30000, 60000, 120000, 300000, 300000]);
    assert.equal(M.overlayBackoffMs(-1), 30000);
});

test('interimDue only after 200 ms', () => {
    assert.equal(M.interimDue(1000, 1199), false);
    assert.equal(M.interimDue(1000, 1200), true);
});

test('overlayBacklog is the last 200 lines in order', () => {
    const items = Array.from({ length: 250 }, (_, i) => item({ segId: i }));
    const out = M.overlayBacklog(items);
    assert.equal(out.length, 200);
    assert.equal(out[0].id, 50);
    assert.equal(out[199].id, 249);
    assert.equal(out[0].type, 'line');
});

test('overlayLoadPlan: auto-connect only when already allowed, on Windows', () => {
    for (const perm of ['granted', 'prompt', 'denied', null, undefined]) {
        for (const windows of [true, false]) {
            for (const hadConnected of [true, false]) {
                const connect = perm === 'granted' && windows;
                assert.deepEqual(M.overlayLoadPlan(perm, windows, hadConnected), { connect, retry: connect && hadConnected },
                    `${perm} windows=${windows} hadConnected=${hadConnected}`);
            }
        }
    }
});
