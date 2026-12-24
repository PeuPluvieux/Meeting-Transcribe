// Phase 2 (v9.15): AI Library month files (pure parts).
process.env.TZ = 'Asia/Taipei';
const test = require('node:test');
const assert = require('node:assert/strict');
const MTLib = require('../web-app/js/lib/mt-lib.js');

const at = (y, mo, d, h = 10, mi = 0) => new Date(y, mo - 1, d, h, mi).getTime();
const meeting = (id, ts, over = {}) => ({ id, title: 'M ' + id, timestamp: ts, duration: '10:00', summary: 'Summary of ' + id,
    transcript: [{ id: 0, timestamp: '00:01', startSeconds: 1, original: 'text ' + id }], ...over });

test('monthKey is local time (00:30 on 1 Jan Taipei is January, not December UTC)', () => {
    assert.equal(MTLib.monthKey(at(2027, 1, 1, 0, 30)), '2027-01');
    assert.equal(MTLib.monthKey(at(2026, 12, 31, 23, 59)), '2026-12');
});

test('libraryFileName: beta files are marked so beta and main never overwrite each other', () => {
    assert.equal(MTLib.libraryFileName('2026-12', false), 'Meetings 2026-12.md');
    assert.equal(MTLib.libraryFileName('2026-12', true), 'Meetings 2026-12 (beta).md');
});

test('buildMonthMarkdown: only that month, oldest first, empty meetings skipped, markers present', () => {
    const recs = [meeting('b', at(2026, 12, 20)), meeting('a', at(2026, 12, 3)), meeting('x', at(2026, 11, 30)),
        meeting('e', at(2026, 12, 10), { transcript: [], summary: '' })];
    const { text, count } = MTLib.buildMonthMarkdown(recs, '2026-12');
    assert.equal(count, 2);
    assert.match(text, /^# Meetings 2026-12/);
    assert.ok(text.indexOf('<!-- mt:a ') < text.indexOf('<!-- mt:b '), 'oldest first');
    assert.ok(!text.includes('mt:x'), 'other month left out');
    assert.ok(!text.includes('mt:e'), 'empty meeting skipped');
    assert.match(text, /## M a · 2026-12-03 10:00/);
});

test('buildMonthMarkdown keeps an archived block whose meeting left the app (auto-cleanup)', () => {
    const first = MTLib.buildMonthMarkdown([meeting('a', at(2026, 12, 3)), meeting('old', at(2026, 12, 1))], '2026-12').text;
    const again = MTLib.buildMonthMarkdown([meeting('a', at(2026, 12, 3))], '2026-12', { existingText: first, allIds: new Set(['a']) });
    assert.equal(again.count, 2);
    assert.ok(again.text.includes('text old'), 'archived meeting kept');
    assert.ok(again.text.indexOf('mt:old') < again.text.indexOf('mt:a '), 'still in time order');
});

test('buildMonthMarkdown drops a block the user deleted by hand', () => {
    const first = MTLib.buildMonthMarkdown([meeting('a', at(2026, 12, 3)), meeting('gone', at(2026, 12, 1))], '2026-12').text;
    const again = MTLib.buildMonthMarkdown([meeting('a', at(2026, 12, 3))], '2026-12',
        { existingText: first, allIds: new Set(['a']), removedIds: new Set(['gone']) });
    assert.equal(again.count, 1);
    assert.ok(!again.text.includes('gone'));
});

test('buildMonthMarkdown drops the old copy of a meeting that moved to another month', () => {
    const first = MTLib.buildMonthMarkdown([meeting('m', at(2026, 12, 31, 23))], '2026-12').text;
    const again = MTLib.buildMonthMarkdown([meeting('m', at(2027, 1, 2))], '2026-12', { existingText: first, allIds: new Set(['m']) });
    assert.equal(again.count, 0);
    assert.equal(again.text, '');
});

test('buildMonthMarkdown: an updated meeting replaces its old block (no duplicates)', () => {
    const first = MTLib.buildMonthMarkdown([meeting('a', at(2026, 12, 3))], '2026-12').text;
    const again = MTLib.buildMonthMarkdown([meeting('a', at(2026, 12, 3), { title: 'Renamed' })], '2026-12', { existingText: first, allIds: new Set(['a']) });
    assert.equal(again.count, 1);
    assert.match(again.text, /## Renamed/);
    assert.equal((again.text.match(/mt:a /g) || []).length, 1);
});

test('parseMonthBlocks ignores hand-written text outside markers and survives a damaged file', () => {
    const blocks = MTLib.parseMonthBlocks('# header\nnotes\n<!-- mt:a ts:5 -->\n## A\nbody\n<!-- mt:b ts:9 -->\n## B\n');
    assert.deepEqual([...blocks.keys()], ['a', 'b']);
    assert.equal(blocks.get('a').ts, 5);
    assert.match(blocks.get('b').text, /## B/);
    assert.equal(MTLib.parseMonthBlocks('').size, 0);
    assert.equal(MTLib.parseMonthBlocks('<!-- mt: -->junk').size, 0);
});

test('buildMonthMarkdown uses each meeting\'s own speaker names', () => {
    const r = meeting('s', at(2026, 12, 5), { transcript: [{ id: 0, timestamp: '00:01', original: 'hi', speaker: 'speaker-1' }],
        speakers: { 'speaker-1': { name: 'Amy' } } });
    assert.match(MTLib.buildMonthMarkdown([r], '2026-12').text, /\[00:01\] Amy: hi/);
});

test('a title that looks like a marker cannot break the file', () => {
    const r = meeting('t', at(2026, 12, 5), { title: 'x <!-- mt:evil ts:1 --> y' });
    const text = MTLib.buildMonthMarkdown([r], '2026-12').text;
    assert.deepEqual([...MTLib.parseMonthBlocks(text).keys()], ['t']);
});
