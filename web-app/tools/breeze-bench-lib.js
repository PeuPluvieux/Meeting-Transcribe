// Pure helpers for breeze-bench.html (browser: globalThis.BreezeBench; Node: module.exports).
(function (root) {
    'use strict';
    const STOP_FREE_BYTES = 500 * 1024 * 1024;   // same floor as AUDIO_STOP_FREE_BYTES in js/audio-store.js
    const MARGIN_BYTES = 300 * 1024 * 1024;
    const PASS_SPEED = 2;

    // Is there room to download `downloadBytes`? estimate = navigator.storage.estimate() result.
    function spaceCheck(downloadBytes, estimate) {
        const need = downloadBytes + STOP_FREE_BYTES + MARGIN_BYTES;
        if (!estimate || !(estimate.quota > 0)) return { ok: false, need, free: null };
        const free = Math.max(0, estimate.quota - (estimate.usage || 0));
        return { ok: free >= need, need, free };
    }

    // "× real time"; null until there is something to measure.
    function speed(audioSeconds, wallSeconds) {
        return audioSeconds > 0 && wallSeconds > 0 ? audioSeconds / wallSeconds : null;
    }

    const capSeconds = (wanted, cap) => (cap ? Math.min(wanted, cap) : wanted);

    // "90", "1:30" or "1:02:03" -> seconds; null if unreadable.
    function parseClock(text) {
        const parts = String(text ?? '').trim().split(':');
        if (parts.length > 3 || parts.some(p => !/^\d+(\.\d+)?$/.test(p))) return null;
        return parts.reduce((n, p) => n * 60 + Number(p), 0);
    }

    function formatClock(seconds) {
        const s = Math.max(0, Math.floor(seconds));
        const two = n => String(n).padStart(2, '0');
        return s >= 3600 ? `${Math.floor(s / 3600)}:${two(Math.floor(s / 60) % 60)}:${two(s % 60)}` : `${Math.floor(s / 60)}:${two(s % 60)}`;
    }

    // Stored records that fall in [from, to) of meeting time, clipped to it.
    // offset/count are samples inside the record.
    function piecesInRange(records, from, to, sampleRate = 16000, minSeconds = 0.5) {
        const out = [];
        for (const r of records || []) {
            const start = Number(r.startSeconds) || 0;
            const offset = Math.max(0, Math.round((from - start) * sampleRate));
            const end = Math.min(r.samples, Math.round((to - start) * sampleRate));
            const count = end - offset;
            if (count < minSeconds * sampleRate) continue;
            out.push({ seq: r.seq, offset, count, startSeconds: start + offset / sampleRate, endSeconds: start + end / sampleRate });
        }
        return out;
    }

    const cleanSegmentsIn = (segments, from, to) =>
        (segments || []).filter(s => s.startSeconds >= from && s.startSeconds < to);

    // Character diff for matching only: punctuation, spaces and case are ignored and `fold`
    // (Traditional -> Simplified) is applied to the comparison keys, never to the shown text.
    // Returns per-text flags (one per code point, true = not found in the other) and a 0..1 score.
    function diffTexts(a, b, fold = s => s) {
        const tokens = text => {
            const chars = Array.from(String(text || ''));
            const keys = [];
            chars.forEach((ch, i) => { if (!/[\s\p{P}\p{S}]/u.test(ch)) keys.push({ i, k: fold(ch.toLowerCase()) }); });
            return { chars, keys };
        };
        const x = tokens(a), y = tokens(b);
        const n = x.keys.length, m = y.keys.length;
        const lcs = Array.from({ length: n + 1 }, () => new Uint16Array(m + 1));
        for (let i = n - 1; i >= 0; i--) {
            for (let j = m - 1; j >= 0; j--) {
                lcs[i][j] = x.keys[i].k === y.keys[j].k ? lcs[i + 1][j + 1] + 1 : Math.max(lcs[i + 1][j], lcs[i][j + 1]);
            }
        }
        const aDiff = x.chars.map(() => false), bDiff = y.chars.map(() => false);
        x.keys.forEach(t => { aDiff[t.i] = true; });
        y.keys.forEach(t => { bDiff[t.i] = true; });
        for (let i = 0, j = 0; i < n && j < m;) {
            if (x.keys[i].k === y.keys[j].k) { aDiff[x.keys[i].i] = false; bDiff[y.keys[j].i] = false; i++; j++; }
            else if (lcs[i + 1][j] >= lcs[i][j + 1]) i++;
            else j++;
        }
        return { aDiff, bDiff, score: n + m ? (2 * lcs[0][0]) / (n + m) : null };
    }

    const api = { STOP_FREE_BYTES, MARGIN_BYTES, PASS_SPEED, spaceCheck, speed, capSeconds, parseClock, formatClock,
        piecesInRange, cleanSegmentsIn, diffTexts };
    if (typeof module !== 'undefined' && module.exports) module.exports = api;
    else root.BreezeBench = api;
})(typeof globalThis !== 'undefined' ? globalThis : this);
