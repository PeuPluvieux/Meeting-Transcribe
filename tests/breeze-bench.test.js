const test = require('node:test');
const assert = require('node:assert/strict');
const B = require('../web-app/tools/breeze-bench-lib.js');
const { foldToSimplified } = require('../web-app/js/lib/zh-fold.js');

test('free-space rule needs download + 500 MB floor + 300 MB margin', () => {
    const size = 1222330362;
    const need = size + 800 * 1024 * 1024;
    assert.equal(B.spaceCheck(size, { quota: need + 10, usage: 10 }).ok, true);
    assert.equal(B.spaceCheck(size, { quota: need + 10, usage: 11 }).ok, false);
    assert.equal(B.spaceCheck(size, { quota: need, usage: 0 }).need, need);
    assert.equal(B.spaceCheck(size, null).ok, false);
    assert.equal(B.spaceCheck(size, {}).free, null);
});

test('speed is audio over wall time, and the cap only applies when set', () => {
    assert.equal(B.speed(60, 30), 2);
    assert.equal(B.speed(0, 5), null);
    assert.equal(B.speed(5, 0), null);
    assert.equal(B.capSeconds(300, 60), 60);
    assert.equal(B.capSeconds(30, 60), 30);
    assert.equal(B.capSeconds(300), 300);
});

test('clock text parses and formats', () => {
    assert.equal(B.parseClock('2:30'), 150);
    assert.equal(B.parseClock('90'), 90);
    assert.equal(B.parseClock('1:02:03'), 3723);
    assert.equal(B.parseClock('x'), null);
    assert.equal(B.parseClock(''), null);
    assert.equal(B.formatClock(3723), '1:02:03');
    assert.equal(B.formatClock(150.9), '2:30');
});

test('pieces in a range are clipped, pauses skipped and total never exceeds the length', () => {
    const rec = (seq, startSeconds, seconds = 30) => ({ seq, startSeconds, samples: seconds * 16000 });
    const records = [rec(0, 0), rec(1, 30), rec(2, 200)];   // a pause between 60 and 200
    const p = B.piecesInRange(records, 15, 75);
    assert.deepEqual(p.map(x => [x.seq, x.offset / 16000, x.count / 16000, x.startSeconds, x.endSeconds]),
        [[0, 15, 15, 15, 30], [1, 0, 30, 30, 60]]);
    assert.ok(B.piecesInRange(records, 0, 60).reduce((n, x) => n + x.count, 0) <= 60 * 16000);
    assert.deepEqual(B.piecesInRange(records, 60, 200), []);
    assert.equal(B.piecesInRange(records, 29.8, 60).length, 1);   // a 0.2 s sliver is dropped
});

test('clean segments are matched on startSeconds, start inclusive and end exclusive', () => {
    const segs = [{ startSeconds: 29.9 }, { startSeconds: 30 }, { startSeconds: 59.9 }, { startSeconds: 60 }];
    assert.deepEqual(B.cleanSegmentsIn(segs, 30, 60), [segs[1], segs[2]]);
    assert.deepEqual(B.cleanSegmentsIn(null, 0, 30), []);
});

test('diff treats Traditional and Simplified as equal and ignores punctuation', () => {
    const d = B.diffTexts('這個會議，OK。', '这个会议 ok', foldToSimplified);
    assert.equal(d.score, 1);
    assert.ok(!d.aDiff.includes(true) && !d.bDiff.includes(true));
    const e = B.diffTexts('abc', 'abd');
    assert.deepEqual([e.aDiff, e.bDiff], [[false, false, true], [false, false, true]]);
    assert.equal(B.diffTexts('', '').score, null);
});
