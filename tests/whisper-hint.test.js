// Phase 4 (v9.15): Whisper hint from your corrections, and saved use counts.
const test = require('node:test');
const assert = require('node:assert/strict');
const MTLib = require('../web-app/js/lib/mt-lib.js');
const A = require('../web-app/js/lib/audio-lib.js');

const { estimateTokens, buildWhisperPrompt, bumpUseCounts } = MTLib;
const TODAY = 'MiTAC Computing Technology QA/OQC meeting. Conducted in Taiwanese Mandarin (台灣中文) and English. Speakers frequently switch languages mid-sentence. Transcribe ALL speech — use Traditional Chinese characters (繁體中文) for Mandarin, keep English as-is. Preserve these terms exactly: OQC, IPQC, DPPM, MDI, NCR, CAPA, FAI, BMC, iDRAC, PTU, PN, SN, ZOU, HOU. Do not translate. Common patterns: "OQC 這邊發現", "DPPM 超標", "NCR 要開", "這個 PN 的 issue".';
const MIXED = 'zh-TW+en-US';
const C = (correct, useCount = 0, created = '2026-01-01T00:00:00Z') => ({ id: correct + created, wrong: 'x', correct, useCount, created });
const KB = (...corrections) => ({ corrections });

test('estimateTokens: empty, latin, CJK and mixed', () => {
    assert.equal(estimateTokens(''), 0);
    assert.equal(estimateTokens(null), 0);
    assert.equal(estimateTokens('abcd'), 1);
    assert.equal(estimateTokens('abcde'), 2);
    assert.equal(estimateTokens('台灣'), 4);
    assert.equal(estimateTokens('台灣abcd'), 5);
});

test('buildWhisperPrompt: an empty KB gives exactly the current mixed prompt', () => {
    for (const kb of [KB(), null, {}]) {
        const r = buildWhisperPrompt(kb, MIXED);
        assert.equal(r.prompt, TODAY);
        assert.equal(r.terms.length, 14);
        assert.equal(r.kbTerms, 0);
        assert.equal(r.skipped, 0);
        assert.equal(r.tokens, estimateTokens(TODAY));
    }
});

test('buildWhisperPrompt: your terms first (most used, then newest), then the built-in ones', () => {
    const r = buildWhisperPrompt(KB(C('Alpha', 1), C('Bravo', 5), C('Older', 2, '2026-01-01'), C('Newer', 2, '2026-02-01')), MIXED);
    assert.deepEqual(r.terms.slice(0, 5), ['Bravo', 'Newer', 'Older', 'Alpha', 'OQC']);
    assert.equal(r.kbTerms, 4);
    assert.ok(r.prompt.includes('Preserve these terms exactly: Bravo, Newer, Older, Alpha, OQC, '));
    assert.ok(r.prompt.startsWith('MiTAC Computing Technology QA/OQC meeting.'));
});

test('buildWhisperPrompt: duplicates are removed, including case-only and built-in ones', () => {
    const r = buildWhisperPrompt(KB(C('Zephyr', 3), C('zephyr', 1), C('oqc', 0)), MIXED);
    const lower = r.terms.map(t => t.toLowerCase());
    assert.equal(new Set(lower).size, lower.length);
    assert.deepEqual(r.terms.slice(0, 2), ['Zephyr', 'oqc']);
});

test('buildWhisperPrompt: many long CJK terms stay under 224 tokens and none is cut', () => {
    const terms = Array.from({ length: 200 }, (_, i) => '品質檢驗指導書編號' + String(i).padStart(3, '0'));
    for (const lang of [MIXED, 'zh-TW']) {
        const r = buildWhisperPrompt(KB(...terms.map(t => C(t))), lang);
        assert.ok(r.tokens <= 224, lang + ' ' + r.tokens);
        assert.equal(r.tokens, estimateTokens(r.prompt));
        assert.ok(r.kbTerms > 0);
        const sent = r.prompt.match(/品質[^,."]*/g);
        assert.equal(sent.length, r.kbTerms);
        for (const s of sent) assert.ok(terms.includes(s), s);
    }
});

test('buildWhisperPrompt: sentence-length corrections are skipped and counted', () => {
    const r = buildWhisperPrompt(KB(
        C('we need to open an NCR for this lot today'),   // > 30 characters
        C('這批料今天要開不良報告給供應商'),                    // > 12 CJK characters
        C('a'.repeat(30)), C('一二三四五六七八九十甲乙')), MIXED);
    assert.equal(r.skipped, 2);
    assert.equal(r.kbTerms, 2);
    assert.ok(!r.prompt.includes('open an NCR'));
});

test('buildWhisperPrompt: single language sends your terms only, and only when there are any', () => {
    const r = buildWhisperPrompt(KB(C('Zephyr', 2), C('Quanta', 1)), 'en-US');
    assert.equal(r.prompt, 'Zephyr, Quanta');
    assert.deepEqual(r.terms, ['Zephyr', 'Quanta']);
    assert.deepEqual(buildWhisperPrompt(KB(), 'en-US'), { prompt: '', terms: [], tokens: 0, skipped: 0, kbTerms: 0 });
});

test('buildWhisperPrompt: kbOff or auto-correction off gives today\'s default', () => {
    for (const opts of [{ kbOff: true }, { autoCorrectOn: false }]) {
        assert.equal(buildWhisperPrompt(KB(C('Zephyr')), MIXED, opts).prompt, TODAY);
        assert.equal(buildWhisperPrompt(KB(C('Zephyr')), MIXED, opts).kbTerms, 0);
        assert.equal(buildWhisperPrompt(KB(C('Zephyr')), 'en-US', opts).prompt, '');
    }
});

test('bumpUseCounts writes back into the stored corrections by id', () => {
    const list = [{ id: 'a' }, { id: 'b', useCount: 4 }, { id: 'c', useCount: 1 }];
    assert.equal(bumpUseCounts(list, ['a', 'b']), true);
    assert.deepEqual(list.map(c => c.useCount), [1, 5, 1]);
    assert.equal(bumpUseCounts(list, ['gone']), false);
    assert.equal(bumpUseCounts(list, []), false);
});

const sent = buildWhisperPrompt(KB(C('Zephyr Rack')), MIXED).prompt;
const seg = text => ({ start: 0, end: 1, text, no_speech_prob: 0.1, avg_logprob: -0.2 });

test('whisperSegments promptEcho drops an echoed term list but keeps a lone "OQC"', () => {
    const drops = [];
    const out = A.whisperSegments({ segments: [seg(' Zephyr Rack, OQC, IPQC, DPPM.'), seg(' OQC'), seg(' the Zephyr Rack failed')] },
        { promptEcho: sent, onDrop: (t, why) => drops.push(why) });
    assert.deepEqual(out.map(s => s.text), ['OQC', 'the Zephyr Rack failed']);
    assert.deepEqual(drops, ['prompt_echo']);
    assert.deepEqual(A.whisperSegments({ text: 'OQC, IPQC, DPPM, MDI' }, { promptEcho: sent }), []);
    assert.equal(A.whisperSegments({ segments: [seg(' OQC, IPQC, DPPM, MDI')] }).length, 1);   // no prompt, no echo check
});

test('isHallucination: the prompt-echo phrases', () => {
    for (const s of ['Preserve these terms exactly:', 'Transcribe ALL speech.', 'Do not translate.',
        'MiTAC Computing Technology QA/OQC meeting.']) assert.equal(A.isHallucination(s), true, s);
    assert.equal(A.isHallucination('please do not translate the part numbers in the report'), false);
});
