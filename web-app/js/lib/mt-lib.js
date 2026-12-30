// ============================================================
// mt-lib — pure helpers shared by the js/ scripts (browser: window.MTLib)
// and the Node test suite (module.exports). No DOM access here.
// ============================================================
(function (root) {
    'use strict';

    // Traditional -> Simplified fold, for echo matching only (never displayed text).
    const _foldZh = (typeof module !== 'undefined' && module.exports)
        ? require('./zh-fold.js').foldToSimplified
        : ((root.MTZhFold && root.MTZhFold.foldToSimplified) || (s => s));

    // ==================== STORAGE NAMESPACING ====================
    function namespacedStorage(storage, prefix) {
        const k = key => prefix + key;
        return {
            getItem: key => storage.getItem(k(key)),
            setItem: (key, value) => storage.setItem(k(key), value),
            removeItem: key => storage.removeItem(k(key)),
        };
    }

    // Copy the main app's settings into the prefixed (beta) namespace.
    // Allowlist only: the Pages origin is shared with other repos.
    function copyMainSettings(storage, prefix, keys) {
        if (!prefix) return 0;
        let copied = 0;
        for (const key of keys) {
            const value = storage.getItem(key);
            if (value === null) continue;
            storage.setItem(prefix + key, value);
            copied++;
        }
        return copied;
    }

    // ==================== RATE-LIMIT TIMING ====================
    // Bare number = seconds (HTTP retry-after). Groq reset headers look like "2m59.56s", "7.66s", "350ms".
    function parseDurationMs(s) {
        if (s === null || s === undefined) return null;
        const str = String(s).trim();
        if (!str) return null;
        if (/^\d+(\.\d+)?$/.test(str)) return Math.round(parseFloat(str) * 1000);
        const re = /(\d+(?:\.\d+)?)(ms|h|m|s)/g;
        let total = 0, matched = false, m;
        while ((m = re.exec(str))) {
            matched = true;
            const v = parseFloat(m[1]);
            total += m[2] === 'h' ? v * 3600000 : m[2] === 'm' ? v * 60000 : m[2] === 's' ? v * 1000 : v;
        }
        return matched ? Math.round(total) : null;
    }

    function retryDelayMs(getHeader, attempt, { capMs = 60000, baseMs = 1000 } = {}) {
        const fromHeader = parseDurationMs(getHeader('retry-after'))
            ?? parseDurationMs(getHeader('x-ratelimit-reset-requests'))
            ?? parseDurationMs(getHeader('x-ratelimit-reset-tokens'));
        const ms = fromHeader !== null ? fromHeader + 250 : baseMs * Math.pow(2, attempt);
        return Math.min(Math.max(ms, 0), capMs);
    }

    // Groq's CORS policy hides retry-after/x-ratelimit-* from browsers, but the 429 body says
    // "... Please try again in 3m2.5s." — recover the wait from that message. null = no hint.
    function retryHintFromMessage(msg) {
        const m = /try again in\s+([0-9hms.]+)/i.exec(String(msg ?? ''));
        return m ? parseDurationMs(m[1]) : null;
    }

    // ==================== LLM OUTPUT ====================
    function parseJsonLoose(raw) {
        const text = String(raw ?? '');
        try { return JSON.parse(text); } catch (_) { /* fall through */ }
        const m = text.match(/\{[\s\S]*\}/);
        if (m) {
            try { return JSON.parse(m[0]); } catch (e) { throw new Error('Invalid JSON from model: ' + e.message); }
        }
        throw new Error('Invalid JSON from model: no object found');
    }

    function groupForMerge(items, size) {
        const groups = [];
        for (let i = 0; i < items.length; i += size) groups.push(items.slice(i, i + size));
        return groups;
    }

    // Groq JSON-mode generation failures come back as HTTP 400 json_validate_failed; they are transient.
    function isRetryableGroq400(status, body) {
        if (status !== 400) return false;
        const e = (body && body.error) || {};
        return e.code === 'json_validate_failed' || /json_validate_failed|failed to generate json/i.test(String(e.message || ''));
    }

    // ==================== RECORDING DRAFTS ====================
    const DRAFT_VERSION = 1;

    function buildDraft(s, now) {
        const md = s.meetingData || {};
        return {
            v: DRAFT_VERSION, id: s.id, startedAt: s.startedAt, updatedAt: now, tabId: s.tabId,
            title: s.title || '', elapsedSeconds: s.elapsedSeconds || 0,
            currentSegmentId: s.currentSegmentId || 0,
            speakers: s.speakers || {}, nextSpeakerNum: s.nextSpeakerNum || 1,
            meetingData: { transcript: md.transcript || [], bookmarks: md.bookmarks || [], fullTranscript: md.fullTranscript || '',
                notes: md.notes || '', notesLines: md.notesLines || [] }
        };
    }

    // Own tab -> the page was reloaded or crashed: recover now.
    // Other tab -> only when stale; a live recording keeps refreshing updatedAt (hidden tabs may throttle to ~1/min).
    function isRecoverableDraft(d, now, { tabId, staleMs = 90000 } = {}) {
        if (!d || d.v !== DRAFT_VERSION || typeof d.updatedAt !== 'number') return false;
        if (!Array.isArray(d.meetingData?.transcript)) return false;
        if (d.meetingData.transcript.length === 0 && !String(d.meetingData.notes || '').trim()) return false;
        if (tabId && d.tabId === tabId) return true;
        return now - d.updatedAt > staleMs;
    }

    // ==================== TRANSCRIPT EDITS ====================
    // Insert a late (recovered) segment in time order; equal times go after existing ones.
    function insertSegmentSorted(transcript, seg) {
        const i = transcript.findIndex(s => Number.isFinite(s && s.startSeconds) && s.startSeconds > seg.startSeconds);
        if (i === -1) transcript.push(seg); else transcript.splice(i, 0, seg);
        return transcript;
    }

    // Same text addTranscriptSegment appends to fullTranscript (corrected wins over original).
    function rebuildFullTranscript(transcript) {
        const parts = transcript.map(s => (s && (s.corrected || s.original)) || '').filter(Boolean);
        return parts.length ? parts.join(' ') + ' ' : '';
    }

    // Non-reversible 8-hex tag (FNV-1a 32-bit) used to tie cached state to a key without storing the key.
    function keyFingerprint(key) {
        const str = key ? String(key) : '';
        if (!str) return '';
        let h = 0x811c9dc5;
        for (let i = 0; i < str.length; i++) { h ^= str.charCodeAt(i); h = Math.imul(h, 0x01000193) >>> 0; }
        return h.toString(16).padStart(8, '0');
    }

    // The live transcript, whichever view (Live/Clean) is active in meetingData.transcript.
    function liveTranscriptOf(md) {
        return Array.isArray(md && md.liveTranscript) ? md.liveTranscript : (md ? md.transcript : []);
    }

    function hasUserEdits(transcript) {
        return Array.isArray(transcript) && transcript.some(s => s && (s.speaker != null || s.editedAt));
    }

    // Speaker labels move to the clean transcript by time: each clean segment takes the label of the
    // live segment in effect at its start (1 s tolerance for the two transcripts' timing difference).
    function mapSpeakersByTime(live, clean) {
        const sorted = (live || []).filter(s => Number.isFinite(s.startSeconds)).sort((a, b) => a.startSeconds - b.startSeconds);
        return (clean || []).map(c => {
            let hit = null;
            for (const l of sorted) { if (l.startSeconds <= c.startSeconds + 1) hit = l; else break; }
            return hit ? (hit.speaker ?? null) : null;
        });
    }

    const DAY_MS = 86400000;
    function audioRetention({ meetingExists, cleanDoneAt, newestAt, now, isRecording }) {
        if (isRecording) return 'keep';
        if (!Number.isFinite(newestAt)) return 'keep';
        const age = now - newestAt;
        if (!meetingExists) return age > DAY_MS ? 'delete' : 'keep';
        if (cleanDoneAt && now - cleanDoneAt > 7 * DAY_MS) return 'delete';
        return age > 14 * DAY_MS ? 'delete' : 'keep';
    }

    // How much of the meeting the clean transcript covers, measured against the live transcript's end
    // (last live segment start + 10 s). full: safe to show instead of Live (mic kept and >= 90 % covered).
    function cleanCoverage({ cleanSeconds, liveEndSeconds, hasMic }) {
        const clean = Number.isFinite(cleanSeconds) ? cleanSeconds : 0;
        const ratio = liveEndSeconds > 0 ? Math.min(1, clean / liveEndSeconds) : 1;
        return { ratio, full: !!hasMic && ratio >= 0.9 };
    }

    function liveEndSeconds(live) {
        let last = -Infinity;
        for (const s of live || []) if (s && Number.isFinite(s.startSeconds) && s.startSeconds > last) last = s.startSeconds;
        return last === -Infinity ? 0 : last + 10;
    }

    // ==================== ECHO DEDUPE ====================
    // Without headphones the mic hears the meeting from the speakers, so the same words arrive
    // twice: from Web Speech (mic) and from Whisper (meeting audio). Tokens: each CJK character
    // is one token, Latin words are lowercased tokens, punctuation and symbols are dropped.
    function echoTokens(text) {
        const s = _foldZh(String(text ?? '').normalize('NFKC')).toLowerCase().replace(/[\p{P}\p{S}]+/gu, ' ');
        const out = [];
        for (const run of s.split(/\s+/)) {
            let word = '';
            for (const ch of run) {
                if (/\p{Script=Han}/u.test(ch)) { if (word) { out.push(word); word = ''; } out.push(ch); }
                else word += ch;
            }
            if (word) out.push(word);
        }
        return out;
    }

    // Share of the mic tokens that appear, in order, inside one compact stretch of the meeting text
    // (at most 1.5× the mic length + 2 tokens). A compact window stops short replies made of
    // common words ("yes I think so") from matching words scattered across 25 s of meeting text.
    function _lcs(a, b, from, to) {
        let prev = new Array(to - from + 1).fill(0);
        for (let i = 1; i <= a.length; i++) {
            const cur = new Array(to - from + 1).fill(0);
            for (let j = 1; j <= to - from; j++) cur[j] = a[i - 1] === b[from + j - 1] ? prev[j - 1] + 1 : Math.max(prev[j], cur[j - 1]);
            prev = cur;
        }
        return prev[to - from];
    }
    function echoCoverage(micText, meetingText) {
        const a = echoTokens(micText), b = echoTokens(meetingText);
        if (!a.length || !b.length) return 0;
        const span = Math.ceil(a.length * 1.5) + 2;
        if (b.length <= span) return _lcs(a, b, 0, b.length) / a.length;
        let best = 0;
        for (let from = 0; from + span <= b.length && best < a.length; from++) best = Math.max(best, _lcs(a, b, from, from + span));
        return best / a.length;
    }

    // back/ahead: meeting lines starting up to `back` s before or `ahead` s after the mic line.
    const ECHO_DEFAULTS = Object.freeze({ back: 20, ahead: 5, threshold: 0.8, minTokens: 3 });
    const _segText = s => (s.corrected || s.original || '');

    function isEcho(micSeg, transcript, opts = {}) {
        const o = { ...ECHO_DEFAULTS, ...opts };
        if (!micSeg || micSeg.source !== 'mic' || micSeg.speaker != null || micSeg.editedAt) return false;
        const t = micSeg.startSeconds;
        if (!Number.isFinite(t)) return false;
        const micText = _segText(micSeg);
        if (echoTokens(micText).length < o.minTokens) return false;
        const near = (transcript || [])
            .filter(s => s && s.source === 'meeting' && Number.isFinite(s.startSeconds)
                && s.startSeconds >= t - o.back && s.startSeconds <= t + o.ahead)
            .sort((x, y) => x.startSeconds - y.startSeconds);
        if (!near.length) return false;
        return echoCoverage(micText, near.map(_segText).join(' ')) >= o.threshold;
    }

    // Mic lines (already in the transcript) that a newly added meeting line shows were echoes.
    function findEchoes(transcript, meetingSeg, opts = {}) {
        const o = { ...ECHO_DEFAULTS, ...opts };
        if (!meetingSeg || !Number.isFinite(meetingSeg.startSeconds)) return [];
        const m = meetingSeg.startSeconds;
        return (transcript || [])
            .filter(s => s && s.source === 'mic' && Number.isFinite(s.startSeconds)
                && s.startSeconds >= m - o.ahead && s.startSeconds <= m + o.back
                && isEcho(s, transcript, o))
            .map(s => s.id);
    }

    // ==================== MEETING MARKDOWN (exports, Ask AI, AI Library) ====================
    function _validDate(ts) {
        const d = new Date(typeof ts === 'number' ? ts : NaN);
        return isNaN(d.getTime()) ? new Date() : d;
    }
    const _p2 = n => String(n).padStart(2, '0');
    // Local calendar date (toISOString() is UTC: a 07:30 Taipei meeting came out as the day before).
    function localDateStr(ts) {
        const d = _validDate(ts);
        return d.getFullYear() + '-' + _p2(d.getMonth() + 1) + '-' + _p2(d.getDate());
    }
    function localDateTimeStr(ts) {
        const d = _validDate(ts);
        return localDateStr(d.getTime()) + ' ' + _p2(d.getHours()) + ':' + _p2(d.getMinutes());
    }

    function parseActionItem(item) {
        if (typeof item !== 'string') item = (item && typeof item === 'object') ? Object.entries(item).map(([k, v]) => `${k}: ${v}`).join(' — ') : String(item);
        const taskMatch = item.match(/Task:\s*([^—\-]+?)(?:\s*[—\-]|$)/);
        const ownerMatch = item.match(/Owner:\s*([^—\-]+?)(?:\s*[—\-]|$)/);
        const deadlineMatch = item.match(/Deadline:\s*([^—\-\n]+)/);
        return {
            task: taskMatch ? taskMatch[1].trim() : item,
            owner: ownerMatch ? ownerMatch[1].trim() : '',
            deadline: deadlineMatch ? deadlineMatch[1].trim() : ''
        };
    }

    function _shownTranscript(r) {
        if (r.transcriptView === 'clean' && Array.isArray(r.cleanTranscript) && r.cleanTranscript.length) return r.cleanTranscript;
        return Array.isArray(r.transcript) ? r.transcript : [];
    }
    function _segLine(seg, speakers) {
        const time = seg.timestamp || (Number.isFinite(seg.startSeconds)
            ? _p2(Math.floor(seg.startSeconds / 60)) + ':' + _p2(Math.floor(seg.startSeconds % 60)) : '');
        const name = seg.speaker && speakers && speakers[seg.speaker] && speakers[seg.speaker].name;
        const text = String(seg.corrected || seg.original || '').replace(/\s*\n\s*/g, ' ');
        return `[${time}] ${name ? name + ': ' : ''}${text}`;
    }
    function _list(title, items) {
        return Array.isArray(items) && items.length ? `### ${title}\n\n${items.map(x => '- ' + x).join('\n')}\n\n` : '';
    }
    // Head = everything but the transcript; lines = transcript lines. Split so the Ask AI pack can trim.
    function _meetingParts(r, { speakers } = {}) {
        let head = `## ${r.title || 'Meeting'} · ${localDateTimeStr(r.timestamp)}${r.duration ? ' · ' + r.duration : ''}\n\n`;
        if (r.summary && r.summaryStatus !== 'failed') head += `### Summary\n\n${String(r.summary).trim()}\n\n`;
        head += _list('Key points', r.keyPoints);
        head += _list('Key decisions', r.keyDecisions);
        if (Array.isArray(r.actionItems) && r.actionItems.length) {
            head += '### Action items\n\n' + r.actionItems.map((it, i) => {
                const a = parseActionItem(it);
                const done = Array.isArray(r.actionItemsChecked) && r.actionItemsChecked.includes(i) ? ' (done)' : '';
                return `- ${a.task}${a.owner ? ' · Owner: ' + a.owner : ''}${a.deadline ? ' · Deadline: ' + a.deadline : ''}${done}`;
            }).join('\n') + '\n\n';
        }
        head += _list('Next steps', r.nextSteps);
        const notes = notesMarkdown(r);
        if (notes) head += `### My notes\n\n${notes}\n\n`;
        if (Array.isArray(r.bookmarks) && r.bookmarks.length) {
            head += '### Bookmarks\n\n' + r.bookmarks.map(b => `- 📌 [${b.ts || ''}]${b.label ? ' ' + b.label : ''}`).join('\n') + '\n\n';
        }
        const lines = _shownTranscript(r).filter(Boolean).map(s => _segLine(s, speakers));
        return { head, lines };
    }
    function buildMeetingMarkdown(r, opts = {}) {
        const { head, lines } = _meetingParts(r, opts);
        return head + (lines.length ? '### Transcript\n\n' + lines.join('\n') + '\n' : '');
    }

    const ASK_AI_INSTRUCTION = 'Below is a meeting record. Answer my questions using only this record; quote the [mm:ss] time for each answer. If it isn\'t in the record, say so. Reply in the language I ask in.';
    // { text, shortened }. With maxChars (Copilot's paste limit) the transcript is cut from the end.
    function buildAskAiPack(r, { speakers, maxChars } = {}) {
        const { head, lines } = _meetingParts(r, { speakers });
        const top = ASK_AI_INSTRUCTION + '\n\n---\n\n' + head;
        const full = top + (lines.length ? '### Transcript\n\n' + lines.join('\n') + '\n' : '');
        if (!maxChars || full.length <= maxChars) return { text: full, shortened: false };
        const note = `\n(Transcript shortened to fit: ${'{kept}'} of ${lines.length} lines. Use Ask Claude or Ask MiTAC GPT for the whole meeting.)\n`;
        let budget = maxChars - top.length - '### Transcript\n\n'.length - note.length - 10;
        const kept = [];
        for (const l of lines) { if (l.length + 1 > budget) break; kept.push(l); budget -= l.length + 1; }
        let text = top + (kept.length ? '### Transcript\n\n' + kept.join('\n') + '\n' : '') + note.replace('{kept}', String(kept.length));
        if (text.length > maxChars) text = text.slice(0, maxChars);   // head alone too long: hard cut
        return { text, shortened: true };
    }

    function meetingHasContent(r) {
        return !!(r && ((Array.isArray(r.transcript) && r.transcript.length) || (r.summary && String(r.summary).trim()) || (r.notes && String(r.notes).trim())));
    }

    function safeHttpsUrl(s) {
        const v = String(s || '').trim();
        try { return new URL(v).protocol === 'https:' ? v : null; } catch (e) { return null; }
    }

    // ==================== AI LIBRARY (one Markdown file per month) ====================
    function monthKey(ts) { return localDateStr(ts).slice(0, 7); }
    function libraryFileName(month, isBeta) { return `Meetings ${month}${isBeta ? ' (beta)' : ''}.md`; }

    const _MARKER_RE = /^<!-- mt:([A-Za-z0-9_-]+) ts:(\d+) -->$/;
    // id -> { ts, text }. Text outside markers (a header, notes typed into the file) is ignored.
    function parseMonthBlocks(text) {
        const blocks = new Map();
        let cur = null;
        for (const line of String(text || '').split(/\r?\n/)) {
            const m = line.match(_MARKER_RE);
            if (m) { cur = { id: m[1], ts: Number(m[2]), lines: [line] }; blocks.set(cur.id, cur); continue; }
            if (cur) cur.lines.push(line);
        }
        const out = new Map();
        for (const [id, b] of blocks) out.set(id, { ts: b.ts, text: b.lines.join('\n').replace(/\s+$/, '') + '\n' });
        return out;
    }

    function _meetingBlock(r) {
        // Meeting text must never look like a marker line (that would split the file wrongly).
        const body = buildMeetingMarkdown(r, { speakers: r.speakers }).replace(/<!--\s*mt:/gi, '(mt:');
        const ts = Number.isFinite(r.timestamp) ? r.timestamp : 0;
        return { ts, text: `<!-- mt:${r.id} ts:${ts} -->\n${body.replace(/\s+$/, '')}\n` };
    }

    // { text, count }. text '' = nothing left for this month (delete the file).
    // existingText: the file as it is now; blocks for meetings no longer in the app (allIds) are kept
    // as an archive, unless their id is in removedIds (deleted by hand).
    function buildMonthMarkdown(records, month, { existingText = '', allIds = null, removedIds = null } = {}) {
        const blocks = new Map();
        for (const [id, b] of parseMonthBlocks(existingText)) {
            if (allIds && allIds.has(id)) continue;          // in the app: rebuilt below, or moved to another month
            if (removedIds && removedIds.has(id)) continue;  // deleted by hand
            if (!allIds) continue;                           // no list given: rebuild from records only
            blocks.set(id, b);
        }
        for (const r of records || []) {
            if (!r || !r.id || !/^[A-Za-z0-9_-]+$/.test(r.id)) continue;
            if (monthKey(r.timestamp) !== month || !meetingHasContent(r)) continue;
            if (removedIds && removedIds.has(r.id)) continue;
            blocks.set(r.id, _meetingBlock(r));
        }
        const list = [...blocks.values()].sort((a, b) => a.ts - b.ts);
        if (!list.length) return { text: '', count: 0 };
        const head = `# Meetings ${month}\n\nWritten by Meeting Notes AI. One section per meeting, oldest first. Edits to this file are replaced on the next save.\n\n`;
        return { text: head + list.map(b => b.text).join('\n'), count: list.length };
    }

    // ==================== MY NOTES + ENHANCE ====================
    const _clock = sec => _p2(Math.floor(sec / 60)) + ':' + _p2(Math.floor(sec % 60));

    // How much two versions of a line have in common at both ends (0..1); 1 when one starts with the other.
    function _likeness(a, b) {
        if (a.startsWith(b) || b.startsWith(a)) return 1;
        const max = Math.min(a.length, b.length);
        let p = 0, q = 0;
        while (p < max && a[p] === b[p]) p++;
        while (q < max - p && a[a.length - 1 - q] === b[b.length - 1 - q]) q++;
        return (p + q) / Math.max(a.length, b.length);
    }

    // One entry per non-blank line. A line keeps the time it was first seen: unchanged lines are matched
    // in order (longest common subsequence), then edited lines between them by likeness. nowSec null =
    // edited after the meeting: new lines have no time.
    function parseNotesLines(text, prevLines, nowSec) {
        const now = Number.isFinite(nowSec) ? nowSec : null;
        const next = String(text ?? '').split(/\r?\n/).map(x => x.trim()).filter(Boolean);
        const prev = Array.isArray(prevLines) ? prevLines : [];
        const n = prev.length, m = next.length;
        const lcs = Array.from({ length: n + 1 }, () => new Array(m + 1).fill(0));
        for (let i = n - 1; i >= 0; i--) {
            for (let j = m - 1; j >= 0; j--) {
                lcs[i][j] = prev[i].text === next[j] ? lcs[i + 1][j + 1] + 1 : Math.max(lcs[i + 1][j], lcs[i][j + 1]);
            }
        }
        const out = next.map(x => ({ t: now, text: x }));
        let gapPrev = [], gapNext = [];
        const closeGap = () => {
            // One line changed in place (typo, rewrite): same note. Otherwise pair only look-alikes.
            const single = gapPrev.length === 1 && gapNext.length === 1;
            let from = 0;
            for (const i of gapPrev) {
                let best = -1, score = single ? -1 : 0.5;
                for (let k = from; k < gapNext.length; k++) {
                    const s = _likeness(prev[i].text, next[gapNext[k]]);
                    if (s > score) { score = s; best = k; }
                }
                if (best !== -1) { out[gapNext[best]].t = prev[i].t; from = best + 1; }
            }
            gapPrev = []; gapNext = [];
        };
        let i = 0, j = 0;
        while (i < n || j < m) {
            if (i < n && j < m && prev[i].text === next[j]) { closeGap(); out[j].t = prev[i].t; i++; j++; }
            else if (j >= m || (i < n && lcs[i + 1][j] >= lcs[i][j + 1])) gapPrev.push(i++);
            else gapNext.push(j++);
        }
        closeGap();
        return out;
    }

    const _normNote = s => String(s).normalize('NFKC').toLowerCase().replace(/[\p{P}\p{S}\s]+/gu, '');
    // "mm:ss" -> seconds; anything else -> null.
    function _parseClock(t) {
        const m = typeof t === 'string' && /^(\d{1,3}):(\d{2})$/.exec(t.trim());
        return m && Number(m[2]) < 60 ? Number(m[1]) * 60 + Number(m[2]) : null;
    }

    // Local merge of the per-chunk model answers ({additions:[{note, text, t}]}, note is 1-based; null = chunk
    // not done). The user's lines always come from notesLines, never from the model.
    function mergeEnhancements(notesLines, chunkResults) {
        const lines = (notesLines || []).map(l => ({ t: l.t ?? null, text: l.text, additions: [] }));
        const also = [];
        const seen = new Set(lines.map(l => _normNote(l.text)));
        for (const res of chunkResults || []) {
            for (const a of (res && Array.isArray(res.additions)) ? res.additions : []) {
                if (!a || typeof a.text !== 'string') continue;
                const text = a.text.replace(/\s+/g, ' ').trim();
                const key = _normNote(text);
                if (!key || seen.has(key)) continue;
                seen.add(key);
                const target = Number.isInteger(a.note) && lines[a.note - 1] ? lines[a.note - 1].additions : also;
                target.push({ t: _parseClock(a.t), text });
            }
        }
        const byTime = (x, y) => (x.t ?? Infinity) === (y.t ?? Infinity) ? 0 : (x.t ?? Infinity) - (y.t ?? Infinity);
        lines.forEach(l => l.additions.sort(byTime));
        also.sort(byTime);
        return { lines, also };
    }

    function notesHash(notesLines) { return keyFingerprint(JSON.stringify((notesLines || []).map(l => l.text))); }

    // The AI result, only while it still belongs to the notes as they are now.
    function _validEnhanced(r) {
        const e = r && r.enhancedNotes;
        return e && Array.isArray(e.lines) && e.hash === notesHash(r.notesLines) ? e : null;
    }

    function enhanceState(r, { running = false } = {}) {
        if (!String((r && r.notes) || '').trim()) return 'empty';
        if (running) return 'running';
        const status = r.enhanceStatus;
        if (status === 'failed' || status === 'pending') return 'failed';   // 'pending' with nothing running: interrupted
        if (r.enhancedNotes && !_validEnhanced(r)) return 'stale';
        if (!r.enhancedNotes) return 'none';
        return status === 'partial' ? 'partial' : 'done';
    }

    function notesMarkdown(r) {
        const e = _validEnhanced(r);
        if (!e) return String((r && r.notes) || '').trim();
        const item = a => `- ${Number.isFinite(a.t) ? '[' + _clock(a.t) + '] ' : ''}${a.text}`;
        let md = e.lines.map(l => ['- ' + l.text, ...l.additions.map(a => '  ' + item(a))].join('\n')).join('\n');
        if (e.also && e.also.length) md += '\n\n**Also discussed**\n' + e.also.map(item).join('\n');
        return md;
    }

    // Notes view. Meeting and model text goes in through textContent only.
    function renderNotes(doc, container, r, onJump, { alsoTitle = 'Also discussed' } = {}) {
        const el = (tag, className, text) => {
            const node = doc.createElement(tag);
            node.className = className;
            if (text !== undefined) node.textContent = text;
            return node;
        };
        const addition = a => {
            const row = el('div', 'note-add');
            if (Number.isFinite(a.t)) {
                const btn = el('button', 'note-time', '[' + _clock(a.t) + ']');
                btn.dataset.sec = String(a.t);
                btn.addEventListener('click', () => onJump(a.t));
                row.appendChild(btn);
            }
            row.appendChild(el('span', 'note-add-text', a.text));
            return row;
        };
        container.textContent = '';
        const e = _validEnhanced(r);
        const lines = e ? e.lines
            : String((r && r.notes) || '').split(/\r?\n/).map(x => x.trim()).filter(Boolean).map(text => ({ text, additions: [] }));
        for (const l of lines) {
            const block = el('div', 'note-block');
            block.appendChild(el('div', 'note-line', l.text));
            for (const a of l.additions) block.appendChild(addition(a));
            container.appendChild(block);
        }
        if (e && e.also && e.also.length) {
            const block = el('div', 'note-block');
            block.appendChild(el('h4', 'note-also', alsoTitle));
            for (const a of e.also) block.appendChild(addition(a));
            container.appendChild(block);
        }
    }

    // Live and Clean number their segments differently, so jumps go by time.
    function nearestSegmentId(transcript, sec) {
        let best = null, dist = Infinity;
        for (const s of transcript || []) {
            if (!s || !Number.isFinite(s.startSeconds)) continue;
            const d = Math.abs(s.startSeconds - sec);
            if (d < dist) { dist = d; best = s.id; }
        }
        return best;
    }

    // Like splitIntoChunks, but never separates a line from its [mm:ss].
    function chunkByLines(lines, maxChars) {
        const chunks = [];
        let cur = '';
        for (const line of lines || []) {
            if (cur && cur.length + 1 + line.length > maxChars) { chunks.push(cur); cur = ''; }
            cur = cur ? cur + '\n' + line : line;
            while (cur.length > maxChars) { chunks.push(cur.slice(0, maxChars)); cur = cur.slice(maxChars); }
        }
        if (cur) chunks.push(cur);
        return chunks;
    }

    // Right after Stop: the live transcript. Redo: the clean one, once it covers the whole meeting.
    function enhanceTranscript(r, { preferClean = false } = {}) {
        const clean = r && r.cleanTranscript;
        if (preferClean && Array.isArray(clean) && clean.length && r.cleanPass?.status === 'done' && r.cleanPass.coverage?.full !== false) return clean;
        return liveTranscriptOf(r) || [];
    }

    // ==================== WHISPER HINT ====================
    // Whisper reads about 224 tokens of prompt. The estimate runs low on acronym lists, so fill to 200.
    const WHISPER_TOKEN_BUDGET = 200;
    const WHISPER_HEAD = 'MiTAC Computing Technology QA/OQC meeting. Conducted in Taiwanese Mandarin (台灣中文) and English. Speakers frequently switch languages mid-sentence. Transcribe ALL speech — use Traditional Chinese characters (繁體中文) for Mandarin, keep English as-is. Preserve these terms exactly: ';
    const WHISPER_TAIL = '. Do not translate. Common patterns: "OQC 這邊發現", "DPPM 超標", "NCR 要開", "這個 PN 的 issue".';
    const WHISPER_BUILTIN_TERMS = ['OQC', 'IPQC', 'DPPM', 'MDI', 'NCR', 'CAPA', 'FAI', 'BMC', 'iDRAC', 'PTU', 'PN', 'SN', 'ZOU', 'HOU'];
    const CJK_CHARS = /[\u3000-\u9fff\uac00-\ud7a3\uf900-\ufaff\uff00-\uffef\u{20000}-\u{3ffff}]/gu;
    const cjkCount = s => (s.match(CJK_CHARS) || []).length;

    // CJK is about 2 tokens a character, everything else about 4 characters a token.
    function estimateTokens(str) {
        const s = String(str || '');
        const cjk = cjkCount(s);
        return Math.ceil(cjk * 2 + ([...s].length - cjk) / 4);
    }

    // Returns { prompt ('' = send none), terms, tokens, skipped (too long), kbTerms (how many are yours) }.
    function buildWhisperPrompt(kb, sourceLang, { kbOff = false, autoCorrectOn = true } = {}) {
        const mixed = String(sourceLang || '').includes('+');
        const wrap = list => mixed ? WHISPER_HEAD + list.join(', ') + WHISPER_TAIL : list.join(', ');
        const terms = [];
        const seen = new Set();
        let skipped = 0;
        const add = term => {
            if (estimateTokens(wrap([...terms, term])) > WHISPER_TOKEN_BUDGET) return false;
            terms.push(term);
            return true;
        };
        const mine = (!kbOff && autoCorrectOn && Array.isArray(kb?.corrections)) ? [...kb.corrections] : [];
        mine.sort((a, b) => (b?.useCount || 0) - (a?.useCount || 0) || String(b?.created || '').localeCompare(String(a?.created || '')));
        for (const c of mine) {
            const term = String(c?.correct || '').replace(/\s+/g, ' ').trim();
            const key = term.toLowerCase();
            if (!term || seen.has(key)) continue;
            seen.add(key);
            if (term.length > 30 || cjkCount(term) > 12) { skipped++; continue; }
            add(term);
        }
        const kbTerms = terms.length;
        // Single-language mode never had a built-in hint: it gets a prompt only for your own terms.
        if (mixed) {
            const have = new Set(terms.map(x => x.toLowerCase()));
            // With none of yours, this is exactly the default prompt.
            for (const term of WHISPER_BUILTIN_TERMS) if (!have.has(term.toLowerCase())) add(term);
        }
        const prompt = (mixed || terms.length) ? wrap(terms) : '';
        return { prompt, terms, tokens: estimateTokens(prompt), skipped, kbTerms };
    }

    // A correction was applied: count it on the stored entries themselves, so it is saved.
    function bumpUseCounts(corrections, ids) {
        const hit = new Set(ids);
        let changed = false;
        for (const c of corrections || []) {
            if (hit.has(c.id)) { c.useCount = (c.useCount || 0) + 1; changed = true; }
        }
        return changed;
    }

    // ---------- Pop-out captions (Document PiP) ----------
    const PIP_SIZES = [16, 20, 24, 28];
    const PIP_VIEWS = ['original', 'translation', 'both'];
    const PIP_DEFAULTS = { view: 'both', size: 20, theme: 'dark', showTime: false, w: 480, h: 320 };

    function cleanPipSettings(s) {
        const o = (s && typeof s === 'object') ? s : {};
        const dim = (v, lo, hi, def) => Number.isFinite(v) ? Math.min(hi, Math.max(lo, Math.round(v))) : def;
        return {
            view: PIP_VIEWS.includes(o.view) ? o.view : PIP_DEFAULTS.view,
            size: PIP_SIZES.includes(o.size) ? o.size : PIP_DEFAULTS.size,
            theme: (o.theme === 'dark' || o.theme === 'light') ? o.theme : PIP_DEFAULTS.theme,
            showTime: typeof o.showTime === 'boolean' ? o.showTime : PIP_DEFAULTS.showTime,
            w: dim(o.w, 240, 1600, PIP_DEFAULTS.w),
            h: dim(o.h, 160, 1200, PIP_DEFAULTS.h),
        };
    }

    function loadPipSettings(storage) {
        try { return cleanPipSettings(JSON.parse(storage.getItem('pip_settings'))); }
        catch { return { ...PIP_DEFAULTS }; }
    }

    function savePipSettings(storage, s) {
        try { storage.setItem('pip_settings', JSON.stringify(cleanPipSettings(s))); return true; }
        catch { return false; }
    }

    function stepPipSize(size, dir) {
        let i = PIP_SIZES.indexOf(size);
        if (i < 0) i = PIP_SIZES.indexOf(PIP_DEFAULTS.size);
        return PIP_SIZES[Math.min(PIP_SIZES.length - 1, Math.max(0, i + Math.sign(dir)))];
    }

    // Same skip rules as translateText (translate.js), so "translating…" only shows when one is coming.
    function expectsTranslation(text, segLang, globalSrc, tgt) {
        if (tgt === 'none' || String(text || '').trim().length < 2) return false;
        return String(segLang || globalSrc || '').split('-')[0] !== tgt;
    }

    function pipClock(seconds) {
        if (!Number.isFinite(seconds) || seconds < 0) return '';
        const n = Math.floor(seconds);
        const h = Math.floor(n / 3600), m = Math.floor((n % 3600) / 60), s = String(n % 60).padStart(2, '0');
        return h ? h + ':' + String(m).padStart(2, '0') + ':' + s : m + ':' + s;
    }

    // Plain strings only: the caller renders them with textContent.
    function formatPipLine(item, view, { showTime = false, translatingLabel = '', now = Date.now(), staleMs = 30000 } = {}) {
        const original = String(item?.original ?? '');
        const translated = item?.translated ? String(item.translated) : '';
        const pending = !translated && !!item?.pending && now - item.pendingSince < staleMs;
        const time = showTime ? pipClock(item?.startSeconds) : '';
        if (view === 'original') return { time, main: original, sub: '', state: 'orig' };
        const state = translated ? 'done' : pending ? 'pending' : 'orig';
        const main = translated || original;
        const sub = pending ? String(translatingLabel) : (translated && view === 'both') ? original : '';
        return { time, main, sub, state };
    }

    function isNearBottom(scrollTop, clientHeight, scrollHeight, slack = 24) {
        return scrollHeight - scrollTop - clientHeight <= slack;
    }

    function pickPipWarning({ mic, micSince, groqUntil } = {}, now, { reconnectDelayMs = 5000 } = {}) {
        if (mic === 'lost') return 'mic';
        if (now < groqUntil) return 'groq';
        // Web Speech restarts itself about every minute; only a lasting reconnect is worth showing.
        if (mic === 'reconnecting' && now - micSince >= reconnectDelayMs) return 'reconnect';
        return null;
    }

    // ---- See-through caption overlay (helper on ws://127.0.0.1:8767) ----
    const OVERLAY_TEXT_MAX = 2000, OVERLAY_WARN_MAX = 200, OVERLAY_BACKLOG = 200, OVERLAY_INTERIM_MS = 200;
    const OVERLAY_STATES = ['idle', 'recording', 'paused', 'stopping', 'processing', 'done'];
    const OVERLAY_BACKOFF = [30000, 60000, 120000, 300000];

    // Truncate without leaving half of a surrogate pair.
    function clipText(s, max) {
        s = String(s ?? '');
        if (s.length <= max) return s;
        return s.slice(0, max).replace(/[\uD800-\uDBFF]$/, '');
    }

    function overlayLineMsg(item, now = Date.now(), staleMs = 30000) {
        const { segId, original, translated, pending, pendingSince, startSeconds } = item || {};
        if (!Number.isSafeInteger(segId) || segId < 0 || !original) return null;
        return {
            type: 'line', id: segId, text: clipText(original, OVERLAY_TEXT_MAX),
            tr: translated ? clipText(translated, OVERLAY_TEXT_MAX) : null,
            pending: !!pending && !translated && now - pendingSince < staleMs,
            t: Number.isFinite(startSeconds) && startSeconds >= 0 ? startSeconds : null,
        };
    }

    function overlayStatusMsg(state, elapsed, warnText) {
        return {
            type: 'status', state: OVERLAY_STATES.includes(state) ? state : 'idle',
            elapsed: Number.isFinite(elapsed) && elapsed > 0 ? Math.floor(elapsed) : 0,
            warn: clipText(warnText, OVERLAY_WARN_MAX),
        };
    }

    // Anything the helper did not promise to send gives null.
    function parseOverlayHelperMsg(raw) {
        if (typeof raw !== 'string' || raw.length > 1000) return null;
        let m;
        try { m = JSON.parse(raw); } catch { return null; }
        if (!m || typeof m !== 'object' || Array.isArray(m)) return null;
        if (m.type === 'hello' && m.app === 'mt-overlay' && m.v === 1) {
            return { type: 'hello', locked: m.locked === true, autostart: m.autostart === true,
                build: Number.isSafeInteger(m.build) && m.build >= 0 ? m.build : 0 };
        }
        if (m.type === 'autostart' && typeof m.on === 'boolean') return { type: 'autostart', on: m.on };
        if (m.type === 'cmd' && (m.cmd === 'pause' || m.cmd === 'bookmark')) return { type: 'cmd', cmd: m.cmd };
        if (m.type === 'locked' && typeof m.locked === 'boolean') return { type: 'locked', locked: m.locked };
        if (m.type === 'bye') return { type: 'bye' };
        if (m.type === 'error' && m.reason === 'busy') return { type: 'error', reason: 'busy' };
        return null;
    }

    // The helper build this app expects (HELPER_BUILD in overlay_protocol.py).
    const OVERLAY_HELPER_BUILD = 1;
    function overlayHelperOutdated(build) { return !(build >= OVERLAY_HELPER_BUILD); }

    // The setup guide's ticks: 'todo' | 'active' | 'done' | 'blocked'. Step 4 is optional.
    function overlaySetupSteps({ helper, permission, connected, testSeen, autostart } = {}) {
        const s = {};
        s.helper = helper === 'outdated' ? 'blocked' : helper === 'present' || connected ? 'done' : 'active';
        s.allow = connected || (permission === 'granted' && helper === 'present') ? 'done'
            : permission === 'denied' ? 'blocked' : s.helper === 'done' ? 'active' : 'todo';
        s.test = testSeen ? 'done' : connected ? 'active' : 'todo';
        s.startup = autostart === true ? 'done' : s.test === 'done' ? 'active' : 'todo';
        const active = ['helper', 'allow', 'test', 'startup'].find(k => s[k] !== 'done') || null;
        const allDone = s.helper === 'done' && s.allow === 'done' && s.test === 'done';
        return { ...s, active, allDone };
    }

    // On page load: connect by itself only if Chrome already allows it (no prompt possible).
    function overlayLoadPlan(permission, isWindows, hadConnected) {
        const connect = permission === 'granted' && !!isWindows;
        return { connect, retry: connect && !!hadConnected };
    }

    function overlayBackoffMs(attempt) {
        return OVERLAY_BACKOFF[Math.min(Math.max(attempt | 0, 0), OVERLAY_BACKOFF.length - 1)];
    }

    function interimDue(lastSentAt, now) { return now - lastSentAt >= OVERLAY_INTERIM_MS; }

    function overlayBacklog(items, now = Date.now()) {
        return items.slice(-OVERLAY_BACKLOG).map(i => overlayLineMsg(i, now)).filter(Boolean);
    }

    // A caption error must never stop a transcript segment or mark its audio chunk failed.
    function safeCall(fn, ...args) {
        try { return fn(...args); }
        catch (e) { console.warn('[caption]', e); }
    }

    const api = { PIP_SIZES, PIP_DEFAULTS, loadPipSettings, savePipSettings, stepPipSize, expectsTranslation, formatPipLine, isNearBottom, pickPipWarning, safeCall,
        overlayLineMsg, overlayStatusMsg, parseOverlayHelperMsg, overlayLoadPlan, overlayBackoffMs, interimDue, overlayBacklog,
        OVERLAY_HELPER_BUILD, overlayHelperOutdated, overlaySetupSteps,
        estimateTokens, buildWhisperPrompt, bumpUseCounts, parseNotesLines, mergeEnhancements, notesHash, enhanceState, notesMarkdown, renderNotes, nearestSegmentId, chunkByLines, enhanceTranscript,
        monthKey, libraryFileName, parseMonthBlocks, buildMonthMarkdown,
        localDateStr, localDateTimeStr, parseActionItem, buildMeetingMarkdown, buildAskAiPack, meetingHasContent, safeHttpsUrl, ASK_AI_INSTRUCTION,
        keyFingerprint, namespacedStorage, copyMainSettings, parseDurationMs, retryDelayMs, retryHintFromMessage, parseJsonLoose, groupForMerge, isRetryableGroq400, DRAFT_VERSION, buildDraft, isRecoverableDraft, insertSegmentSorted, rebuildFullTranscript,
        liveTranscriptOf, hasUserEdits, mapSpeakersByTime, audioRetention, cleanCoverage, liveEndSeconds,
        echoTokens, echoCoverage, ECHO_DEFAULTS, isEcho, findEchoes };
    if (typeof module !== 'undefined' && module.exports) module.exports = api;
    else root.MTLib = api;
})(typeof globalThis !== 'undefined' ? globalThis : this);
