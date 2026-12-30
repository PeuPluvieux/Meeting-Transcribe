// Writes the SHA-256 of the helper files into web-app/overlay/setup_overlay.cmd.
// Run after editing any of them: node tools/overlay-setup-hashes.js  (a node test fails if forgotten)
const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');

const DIR = path.join(__dirname, '..', 'web-app', 'overlay');
const FILES = ['caption_overlay.py', 'overlay_protocol.py', 'startup_link.py', 'requirements.txt'];

const sha256 = bytes => crypto.createHash('sha256').update(bytes).digest('hex');

// cmd is the setup file's text; readFile(name) gives the bytes Pages will serve.
function bake(cmd, readFile) {
    for (const name of FILES) {
        const bytes = readFile(name);
        if (bytes.includes(13)) throw new Error(name + ' has CR characters; save it with LF line endings');
        const line = new RegExp('^(set "H_' + name.replace('.', '\\.') + '=)[^"\\r\\n]*"', 'm');
        if (!line.test(cmd)) throw new Error('setup_overlay.cmd has no hash line for ' + name);
        cmd = cmd.replace(line, '$1' + sha256(bytes) + '"');
    }
    return cmd;
}

module.exports = { FILES, sha256, bake };

if (require.main === module) {
    const target = path.join(DIR, 'setup_overlay.cmd');
    const before = fs.readFileSync(target, 'utf8');
    const after = bake(before, name => fs.readFileSync(path.join(DIR, name)));
    if (after !== before) fs.writeFileSync(target, after);
    console.log(after === before ? 'Hashes already up to date.' : 'Hashes written to setup_overlay.cmd.');
}
