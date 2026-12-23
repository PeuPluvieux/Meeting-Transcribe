// Phase 1 (v9.15): meeting Markdown builder + Ask AI pack + local dates.
process.env.TZ = 'Asia/Taipei';   // the bug: toISOString() dated morning meetings in Taipei as yesterday
const test = require('node:test');
const assert = require('node:assert/strict');
const MTLib = require('../web-app/js/lib/mt-lib.js');

const ts0730 = Date.UTC(2026, 11, 21, 23, 30);   // 2026-12-22 07:30 in Taipei

test('localDateStr uses local time, not UTC', () => {
    assert.equal(new Date(ts0730).toISOString().slice(0, 10), '2026-12-21');   // proves TZ is in effect
    assert.equal(MTLib.localDateStr(ts0730), '2026-12-22');
    assert.equal(MTLib.localDateTimeStr(ts0730), '2026-12-22 07:30');
});

test('localDateStr falls back to now for a missing/invalid time', () => {
    const today = MTLib.localDateStr(Date.now());
    assert.equal(MTLib.localDateStr(undefined), today);
    assert.equal(MTLib.localDateStr('nope'), today);
});

test('parseActionItem splits task / owner / deadline and keeps plain strings', () => {
    assert.deepEqual(MTLib.parseActionItem('Task: Send BOM — Owner: Amy — Deadline: Fri'),
        { task: 'Send BOM', owner: 'Amy', deadline: 'Fri' });
    assert.deepEqual(MTLib.parseActionItem('Call supplier'), { task: 'Call supplier', owner: '', deadline: '' });
    assert.equal(MTLib.parseActionItem({ Task: 'X', Owner: 'Y' }).owner, 'Y');
});

function rec(over = {}) {
    return {
        title: 'Weekly QA', timestamp: ts0730, duration: '12:05',
        summary: 'We reviewed the line.', keyDecisions: ['Ship Friday'],
        actionItems: ['Task: Send BOM — Owner: Amy — Deadline: Fri'], actionItemsChecked: [],
        keyPoints: [], nextSteps: [],
        transcript: [
            { id: 0, timestamp: '00:05', startSeconds: 5, original: 'hello', speaker: 'speaker-1' },
            { id: 1, timestamp: '01:10', startSeconds: 70, original: 'raw', corrected: 'fixed', translated: '已修正' },
        ],
        cleanTranscript: null, transcriptView: 'live',
        ...over
    };
}

test('buildMeetingMarkdown: real date, sections, speaker names, corrected text', () => {
    const md = MTLib.buildMeetingMarkdown(rec(), { speakers: { 'speaker-1': { name: 'Amy' } } });
    assert.match(md, /^## Weekly QA · 2026-12-22 07:30 · 12:05$/m);
    assert.match(md, /### Summary\n\nWe reviewed the line\./);
    assert.match(md, /### Key decisions\n\n- Ship Friday/);
    assert.match(md, /- Send BOM · Owner: Amy · Deadline: Fri/);
    assert.match(md, /\[00:05\] Amy: hello/);
    assert.match(md, /\[01:10\] fixed/);
    assert.ok(!md.includes('raw'));
    assert.ok(!md.includes('Key points'), 'empty sections are left out');
});

test('buildMeetingMarkdown: unnamed speaker id is not printed', () => {
    const md = MTLib.buildMeetingMarkdown(rec(), { speakers: {} });
    assert.match(md, /\[00:05\] hello/);
    assert.ok(!md.includes('speaker-1'));
});

test('buildMeetingMarkdown uses the clean transcript when that view was chosen', () => {
    const clean = [{ id: 0, timestamp: '00:04', startSeconds: 4, original: 'clean words' }];
    const md = MTLib.buildMeetingMarkdown(rec({ cleanTranscript: clean, transcriptView: 'clean' }));
    assert.match(md, /\[00:04\] clean words/);
    assert.ok(!md.includes('hello'));
    const live = MTLib.buildMeetingMarkdown(rec({ cleanTranscript: clean, transcriptView: 'live' }));
    assert.match(live, /hello/);
});

test('buildMeetingMarkdown: notes section when present, bookmarks listed', () => {
    const md = MTLib.buildMeetingMarkdown(rec({ notes: 'check jig\nask Amy', bookmarks: [{ ts: '00:30', label: 'jig' }] }));
    assert.match(md, /### My notes\n\ncheck jig\nask Amy/);
    assert.match(md, /📌 \[00:30\] jig/);
});

test('buildAskAiPack: instruction + whole meeting, not shortened without a limit', () => {
    const p = MTLib.buildAskAiPack(rec());
    assert.match(p.text, /Answer my questions using only this record/);
    assert.match(p.text, /\[00:05\] hello/);
    assert.equal(p.shortened, false);
});

test('buildAskAiPack with maxChars keeps summary/actions, trims transcript, says so', () => {
    const long = Array.from({ length: 400 }, (_, i) => ({ id: i, timestamp: '00:' + String(i % 60).padStart(2, '0'), startSeconds: i, original: 'line number ' + i + ' with some words' }));
    const p = MTLib.buildAskAiPack(rec({ transcript: long }), { maxChars: 3000 });
    assert.equal(p.shortened, true);
    assert.ok(p.text.length <= 3000, 'fits: ' + p.text.length);
    assert.match(p.text, /We reviewed the line/);
    assert.match(p.text, /Send BOM/);
    assert.match(p.text, /line number 0 /);
    assert.ok(!p.text.includes('line number 399'));
    assert.match(p.text, /shortened/i);
});

test('meetingHasContent', () => {
    assert.equal(MTLib.meetingHasContent(rec()), true);
    assert.equal(MTLib.meetingHasContent(rec({ transcript: [] , summary: ''})), false);
    assert.equal(MTLib.meetingHasContent(rec({ transcript: [], summary: '', notes: 'x' })), true);
});

test('safeHttpsUrl accepts only https', () => {
    assert.equal(MTLib.safeHttpsUrl(' https://claude.ai/new '), 'https://claude.ai/new');
    assert.equal(MTLib.safeHttpsUrl('javascript:alert(1)'), null);
    assert.equal(MTLib.safeHttpsUrl('http://x.com'), null);
    assert.equal(MTLib.safeHttpsUrl(''), null);
});
