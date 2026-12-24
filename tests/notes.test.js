// Phase 3 (v9.15): My Notes (line times, drafts) and Enhance (merge, stale check, render).
const test = require('node:test');
const assert = require('node:assert/strict');
const MTLib = require('../web-app/js/lib/mt-lib.js');

const L = (t, text) => ({ t, text });
const parse = MTLib.parseNotesLines;

// ---------- parseNotesLines ----------
test('parseNotesLines: new lines take the current time, blank lines are dropped, text is trimmed', () => {
    assert.deepEqual(parse('  ask Amy \n\n   \ncheck jig', [], 12), [L(12, 'ask Amy'), L(12, 'check jig')]);
});

test('parseNotesLines: a line keeps its first-seen time while it is typed', () => {
    let lines = parse('a', [], 5);
    lines = parse('as', lines, 7);
    lines = parse('ask Amy', lines, 11);
    assert.deepEqual(lines, [L(5, 'ask Amy')]);
});

test('parseNotesLines: a typo edit keeps its time', () => {
    const prev = [L(10, 'Chek the supplier'), L(20, 'ship Friday')];
    assert.deepEqual(parse('Check the supplier\nship Friday', prev, 99), [L(10, 'Check the supplier'), L(20, 'ship Friday')]);
    // even the first letter
    assert.deepEqual(parse('ok then\nShip Friday', [L(10, 'ok then'), L(20, 'ship Friday')], 99), [L(10, 'ok then'), L(20, 'Ship Friday')]);
});

test('parseNotesLines: a line inserted in the middle gets now; the others keep theirs', () => {
    const prev = [L(10, 'alpha'), L(20, 'gamma')];
    assert.deepEqual(parse('alpha\nbeta\ngamma', prev, 30), [L(10, 'alpha'), L(30, 'beta'), L(20, 'gamma')]);
    assert.deepEqual(parse('zero\nalpha\ngamma', prev, 30), [L(30, 'zero'), L(10, 'alpha'), L(20, 'gamma')]);
});

test('parseNotesLines: duplicate lines keep their own times', () => {
    const prev = [L(10, 'ok'), L(20, 'ok')];
    assert.deepEqual(parse('ok\nok\nok', prev, 30), [L(10, 'ok'), L(20, 'ok'), L(30, 'ok')]);
    assert.deepEqual(parse('ok', prev, 30), [L(10, 'ok')]);
});

test('parseNotesLines: multi-line paste gets now for every pasted line', () => {
    const prev = [L(10, 'first'), L(20, 'last')];
    assert.deepEqual(parse('first\nred one\nblue two\nlast', prev, 40),
        [L(10, 'first'), L(40, 'red one'), L(40, 'blue two'), L(20, 'last')]);
});

test('parseNotesLines: an edit after the meeting (no time) keeps old times and gives new lines none', () => {
    const prev = [L(10, 'alpha')];
    assert.deepEqual(parse('alpha!\nadded later', prev, null), [L(10, 'alpha!'), L(null, 'added later')]);
});

test('parseNotesLines: empty text and missing previous lines', () => {
    assert.deepEqual(parse('', [L(1, 'x')], 5), []);
    assert.deepEqual(parse('x', undefined, 5), [L(5, 'x')]);
});

// ---------- mergeEnhancements ----------
const NOTES = [L(5, 'jig problem'), L(40, 'ship date')];
const merge = MTLib.mergeEnhancements;

test('mergeEnhancements: additions go under their note, sorted by time', () => {
    const m = merge(NOTES, [
        { additions: [{ note: 1, text: 'Jig replaced Monday', t: '02:00' }] },
        { additions: [{ note: 1, text: 'Jig cracked at pin 3', t: '00:30' }, { note: 2, text: 'Friday', t: '01:05' }] },
    ]);
    assert.deepEqual(m.lines.map(l => l.text), ['jig problem', 'ship date']);
    assert.deepEqual(m.lines[0].additions, [{ t: 30, text: 'Jig cracked at pin 3' }, { t: 120, text: 'Jig replaced Monday' }]);
    assert.deepEqual(m.lines[1].additions, [{ t: 65, text: 'Friday' }]);
    assert.deepEqual(m.also, []);
});

test('mergeEnhancements: null or out-of-range note goes to "Also discussed"', () => {
    const m = merge(NOTES, [{ additions: [
        { note: null, text: 'Audit next week', t: '03:00' },
        { note: 0, text: 'zero', t: '00:01' },
        { note: 3, text: 'three', t: '00:02' },
        { note: '1', text: 'string index', t: '00:03' },
        { note: 1.5, text: 'fraction', t: '00:04' },
    ] }]);
    assert.deepEqual(m.also.map(a => a.text), ['zero', 'three', 'string index', 'fraction', 'Audit next week']);
    assert.equal(m.lines[0].additions.length, 0);
});

test('mergeEnhancements: a bad time is dropped, the text is kept and sorts last', () => {
    const m = merge(NOTES, [{ additions: [
        { note: 1, text: 'no time', t: 'soon' }, { note: 1, text: 'bad seconds', t: '01:75' },
        { note: 1, text: 'missing' }, { note: 1, text: 'good', t: '100:09' },
    ] }]);
    assert.deepEqual(m.lines[0].additions, [{ t: 6009, text: 'good' }, { t: null, text: 'no time' }, { t: null, text: 'bad seconds' }, { t: null, text: 'missing' }]);
});

test('mergeEnhancements: dedupes by normalized text', () => {
    const m = merge(NOTES, [
        { additions: [{ note: 1, text: 'Jig cracked.', t: '00:30' }] },
        { additions: [{ note: null, text: 'jig  CRACKED', t: '00:31' }] },
    ]);
    assert.equal(m.lines[0].additions.length, 1);
    assert.equal(m.also.length, 0);
});

test('mergeEnhancements: never takes back or repeats the user\'s own lines', () => {
    const m = merge(NOTES, [{ additions: [{ note: 1, text: 'Jig problem!', t: '00:30' }, { note: 2, text: 'ship date', t: '00:40' }] }],);
    assert.deepEqual(m.lines.map(l => [l.text, l.additions.length]), [['jig problem', 0], ['ship date', 0]]);
    const evil = merge(NOTES, [{ lines: [{ text: 'rewritten' }], additions: [] }]);
    assert.deepEqual(evil.lines.map(l => l.text), ['jig problem', 'ship date']);
});

test('mergeEnhancements: partial chunks and junk are skipped', () => {
    const m = merge(NOTES, [null, undefined, {}, { additions: 'x' }, { additions: [null, 'x', { note: 1 }, { note: 1, text: '  ' }, { note: 1, text: { a: 1 } }] },
        { additions: [{ note: 2, text: 'kept', t: '00:01' }] }]);
    assert.deepEqual(m.lines[1].additions, [{ t: 1, text: 'kept' }]);
    assert.equal(m.lines[0].additions.length, 0);
});

// ---------- hash / stale / state ----------
const enhancedRec = (over = {}) => ({
    notes: 'jig problem\nship date', notesLines: NOTES, enhanceStatus: 'done',
    enhancedNotes: { hash: MTLib.notesHash(NOTES), ...merge(NOTES, [{ additions: [
        { note: 1, text: 'cracked at pin 3', t: '00:30' }, { note: null, text: 'audit', t: '01:00' }] }]) },
    ...over
});

test('notesHash follows the line texts only', () => {
    assert.equal(MTLib.notesHash(NOTES), MTLib.notesHash([L(null, 'jig problem'), L(1, 'ship date')]));
    assert.notEqual(MTLib.notesHash(NOTES), MTLib.notesHash([L(5, 'jig problems'), L(40, 'ship date')]));
    assert.notEqual(MTLib.notesHash([L(1, 'a b')]), MTLib.notesHash([L(1, 'a'), L(2, 'b')]));
});

test('enhanceState: empty / none / running / done / partial / failed / stale', () => {
    assert.equal(MTLib.enhanceState({ notes: '' }), 'empty');
    assert.equal(MTLib.enhanceState({ notes: 'x', notesLines: [L(0, 'x')] }), 'none');
    assert.equal(MTLib.enhanceState(enhancedRec()), 'done');
    assert.equal(MTLib.enhanceState(enhancedRec(), { running: true }), 'running');
    assert.equal(MTLib.enhanceState(enhancedRec({ enhanceStatus: 'partial' })), 'partial');
    assert.equal(MTLib.enhanceState(enhancedRec({ enhanceStatus: 'failed' })), 'failed');
    assert.equal(MTLib.enhanceState(enhancedRec({ enhanceStatus: 'pending', enhancedNotes: null })), 'failed');   // interrupted
    assert.equal(MTLib.enhanceState(enhancedRec({ notesLines: [L(5, 'changed')], notes: 'changed' })), 'stale');
});

test('notesMarkdown: enhanced lines; stale hash falls back to the raw notes', () => {
    const md = MTLib.notesMarkdown(enhancedRec());
    assert.equal(md, '- jig problem\n  - [00:30] cracked at pin 3\n- ship date\n\n**Also discussed**\n- [01:00] audit');
    const stale = enhancedRec({ notes: 'changed', notesLines: [L(5, 'changed')] });
    assert.equal(MTLib.notesMarkdown(stale), 'changed');
    assert.equal(MTLib.notesMarkdown({ notes: ' raw ' }), 'raw');
    assert.equal(MTLib.notesMarkdown({}), '');
});

test('buildMeetingMarkdown uses the enhanced notes, else the raw ones', () => {
    assert.match(MTLib.buildMeetingMarkdown(enhancedRec()), /### My notes\n\n- jig problem\n  - \[00:30\] cracked at pin 3/);
    assert.match(MTLib.buildMeetingMarkdown({ notes: 'plain' }), /### My notes\n\nplain/);
});

// ---------- render (XSS) ----------
function fakeDoc() {
    const all = [];
    const make = tag => {
        const el = { tag, children: [], dataset: {}, className: '', listeners: {}, _text: '',
            set textContent(v) { this._text = String(v); this.children = []; },
            get textContent() { return this._text + this.children.map(c => c.textContent).join(''); },
            set innerHTML(v) { throw new Error('innerHTML must not be used: ' + v); },
            appendChild(c) { this.children.push(c); return c; },
            append(...c) { this.children.push(...c); },
            addEventListener(type, fn) { this.listeners[type] = fn; },
            setAttribute(k, v) { if (/^on/i.test(k)) throw new Error('inline handler'); this[k] = v; } };
        all.push(el);
        return el;
    };
    return { all, createElement: make, createTextNode: s => { const n = make('#text'); n.textContent = s; return n; } };
}
const EVIL = ['<img src=x onerror=alert(1)>', `"');alert(1);//`, '</li><script>alert(1)</script>'];

test('renderNotes puts hostile text in textContent only', () => {
    const lines = [L(1, EVIL[0]), L(2, EVIL[1])];
    const r = { notes: lines.map(l => l.text).join('\n'), notesLines: lines,
        enhancedNotes: { hash: MTLib.notesHash(lines), ...merge(lines, [{ additions: [{ note: 1, text: EVIL[2], t: '00:09' }, { note: null, text: EVIL[1] + ' x', t: '"><b>' }] }]) } };
    const doc = fakeDoc(), box = doc.createElement('div'), jumps = [];
    MTLib.renderNotes(doc, box, r, sec => jumps.push(sec));
    for (const e of EVIL) assert.ok(box.textContent.includes(e), 'shown literally: ' + e);
    assert.ok(doc.all.every(el => ['div', 'span', 'button', 'h4', '#text'].includes(el.tag)));
    const buttons = doc.all.filter(el => el.tag === 'button');
    assert.equal(buttons.length, 1);                       // the bad time gets no link
    assert.equal(buttons[0].dataset.sec, '9');
    assert.equal(buttons[0].textContent, '[00:09]');
    buttons[0].listeners.click();
    assert.deepEqual(jumps, [9]);
});

test('renderNotes replaces what was there and shows raw lines when stale', () => {
    const doc = fakeDoc(), box = doc.createElement('div');
    MTLib.renderNotes(doc, box, enhancedRec(), () => {});
    MTLib.renderNotes(doc, box, enhancedRec({ notes: 'new text', notesLines: [L(1, 'new text')] }), () => {});
    assert.equal(box.textContent, 'new text');
});

// ---------- helpers ----------
test('nearestSegmentId picks the closest start time', () => {
    const tr = [{ id: 7, startSeconds: 0 }, { id: 8, startSeconds: 50 }, { id: 9, startSeconds: 100 }, { id: 10 }];
    assert.equal(MTLib.nearestSegmentId(tr, 60), 8);
    assert.equal(MTLib.nearestSegmentId(tr, 90), 9);
    assert.equal(MTLib.nearestSegmentId([], 5), null);
});

test('chunkByLines keeps lines whole and hard-splits only an oversize line', () => {
    const lines = ['[00:01] aaaa', '[00:02] bbbb', '[00:03] cccc'];
    assert.deepEqual(MTLib.chunkByLines(lines, 26), [lines.slice(0, 2).join('\n'), lines[2]]);
    assert.deepEqual(MTLib.chunkByLines(['x'.repeat(25)], 10), ['x'.repeat(10), 'x'.repeat(10), 'x'.repeat(5)]);
    assert.deepEqual(MTLib.chunkByLines([], 10), []);
});

test('enhanceTranscript: live right after Stop, clean on Redo only when it is complete', () => {
    const live = [{ id: 0, original: 'live' }], clean = [{ id: 0, original: 'clean' }];
    const r = { transcript: live, cleanTranscript: clean, cleanPass: { status: 'done' } };
    assert.equal(MTLib.enhanceTranscript(r, { preferClean: false }), live);
    assert.equal(MTLib.enhanceTranscript(r, { preferClean: true }), clean);
    assert.equal(MTLib.enhanceTranscript({ ...r, cleanPass: { status: 'running' } }, { preferClean: true }), live);
    assert.equal(MTLib.enhanceTranscript({ ...r, cleanPass: { status: 'done', coverage: { full: false } } }, { preferClean: true }), live);
});

// ---------- drafts ----------
const state = md => ({ id: 'm1', startedAt: 1, tabId: 'tabA', meetingData: md });

test('buildDraft carries the notes', () => {
    const d = MTLib.buildDraft(state({ transcript: [], notes: 'x', notesLines: [L(3, 'x')] }), 10);
    assert.equal(d.meetingData.notes, 'x');
    assert.deepEqual(d.meetingData.notesLines, [L(3, 'x')]);
});

test('a notes-only draft is recoverable; a blank one is not', () => {
    const notesOnly = MTLib.buildDraft(state({ transcript: [], notes: 'x' }), 10);
    assert.equal(MTLib.isRecoverableDraft(notesOnly, 11, { tabId: 'tabA' }), true);
    assert.equal(MTLib.isRecoverableDraft(notesOnly, 11, { tabId: 'tabB' }), false);
    assert.equal(MTLib.isRecoverableDraft(MTLib.buildDraft(state({ transcript: [], notes: '  \n ' }), 10), 11, { tabId: 'tabA' }), false);
});
