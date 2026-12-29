// Speech model for breeze-bench.html. Module worker: the model is only ever loaded here, and the
// page terminates the worker after each run, which frees its WASM / GPU memory.
import { pipeline, env } from 'https://cdn.jsdelivr.net/npm/@huggingface/transformers@3.8.1/dist/transformers.min.js';

env.allowLocalModels = false;

let asr = null;

async function load({ model, revision, device, dtype }) {
    const options = {
        device, dtype,
        progress_callback: p => {
            if (p && p.status === 'progress') self.postMessage({ type: 'progress', file: p.file, loaded: p.loaded, total: p.total });
        },
    };
    if (revision) options.revision = revision;
    asr = await pipeline('automatic-speech-recognition', model, options);
    self.postMessage({ type: 'ready' });
}

async function transcribe({ id, audio, language }) {
    const opts = { task: 'transcribe', return_timestamps: false };
    if (language) opts.language = language;
    if (audio.length > 30 * 16000) opts.chunk_length_s = 30;
    const t0 = performance.now();
    const out = await asr(audio, opts);
    self.postMessage({ type: 'result', id, text: String((out && out.text) || '').trim(), wallSeconds: (performance.now() - t0) / 1000 });
}

self.onmessage = ({ data }) => {
    (data.type === 'load' ? load(data) : transcribe(data))
        .catch(e => self.postMessage({ type: 'error', message: String((e && e.message) || e) }));
};
