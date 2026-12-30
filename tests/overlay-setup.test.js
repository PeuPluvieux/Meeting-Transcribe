// Guided first-time setup for the see-through captions (v9.15.0-dev.8).
const { test } = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const path = require('node:path');
const M = require('../web-app/js/lib/mt-lib.js');
const H = require('../tools/overlay-setup-hashes.js');

const ROOT = path.join(__dirname, '..');
const read = p => fs.readFileSync(path.join(ROOT, p), 'utf8');
const CMD = read('web-app/overlay/setup_overlay.cmd');

const fresh = (over = {}) => ({ helper: 'unknown', permission: 'prompt', connected: false, testSent: false, testSeen: false, autostart: null, ...over });
const steps = over => M.overlaySetupSteps(fresh(over));

test('setup steps: fresh and helper not running', () => {
    for (const helper of ['unknown', 'absent']) {
        assert.deepEqual(steps({ helper }), { helper: 'active', allow: 'todo', test: 'todo', startup: 'todo', active: 'helper', allDone: false });
    }
});

test('setup steps: present, denied, connected, seen', () => {
    let s = steps({ helper: 'present' });
    assert.deepEqual([s.helper, s.allow, s.active], ['done', 'active', 'allow']);
    s = steps({ helper: 'present', permission: 'granted' });
    assert.deepEqual([s.helper, s.allow], ['done', 'done']);
    assert.equal(steps({ helper: 'present', permission: 'denied' }).allow, 'blocked');
    assert.equal(steps({ helper: 'unknown', permission: 'denied' }).allow, 'blocked');
    s = steps({ helper: 'present', connected: true });
    assert.deepEqual([s.helper, s.allow, s.test, s.active, s.allDone], ['done', 'done', 'active', 'test', false]);
    s = steps({ helper: 'present', connected: true, testSent: true, testSeen: true });
    assert.deepEqual([s.test, s.startup, s.active, s.allDone], ['done', 'active', 'startup', true]);
});

test('setup steps: "Start with Windows" is optional; an old helper blocks step 1', () => {
    for (const autostart of [null, false]) assert.equal(steps({ connected: true, testSeen: true, autostart }).allDone, true);
    const done = steps({ connected: true, testSeen: true, autostart: true });
    assert.deepEqual([done.startup, done.active, done.allDone], ['done', null, true]);
    const old = steps({ helper: 'outdated', connected: true, testSeen: true });
    assert.deepEqual([old.helper, old.active, old.allDone], ['blocked', 'helper', false]);
});

test('helper hello carries autostart and build; old or bad values are safe', () => {
    const hello = extra => M.parseOverlayHelperMsg(JSON.stringify({ type: 'hello', app: 'mt-overlay', v: 1, locked: false, ...extra }));
    assert.deepEqual(hello({ autostart: true, build: 1 }), { type: 'hello', locked: false, autostart: true, build: 1 });
    assert.deepEqual(hello({}), { type: 'hello', locked: false, autostart: false, build: 0 });
    for (const build of ['2', 1.5, -1, null]) assert.equal(hello({ build }).build, 0);
    assert.equal(hello({ autostart: 'true' }).autostart, false);
});

test('autostart reply: only a real boolean', () => {
    const p = o => M.parseOverlayHelperMsg(JSON.stringify(o));
    assert.deepEqual(p({ type: 'autostart', on: true }), { type: 'autostart', on: true });
    assert.deepEqual(p({ type: 'autostart', on: false }), { type: 'autostart', on: false });
    for (const o of [{ type: 'autostart', on: 1 }, { type: 'autostart', on: 'true' }, { type: 'autostart' }]) assert.equal(p(o), null);
});

test('helper build check, and the app and helper agree on the number', () => {
    assert.equal(M.overlayHelperOutdated(0), true);
    assert.equal(M.overlayHelperOutdated(1), false);
    assert.equal(M.overlayHelperOutdated(2), false);
    const py = read('web-app/overlay/overlay_protocol.py').match(/^HELPER_BUILD = (\d+)/m);
    assert.equal(Number(py[1]), M.OVERLAY_HELPER_BUILD);
});

test('the hashes baked into the setup file match the helper files (run: node tools/overlay-setup-hashes.js)', () => {
    assert.equal(H.FILES.length, 4);
    for (const name of H.FILES) {
        const bytes = fs.readFileSync(path.join(ROOT, 'web-app/overlay', name));
        assert.ok(!bytes.includes(13), name + ' must have LF line endings (Pages serves these bytes)');
        const baked = CMD.match(new RegExp('^set "H_' + name.replace('.', '\\.') + '=([0-9a-f]{64})"\\r?$', 'm'));
        assert.ok(baked, 'no baked hash for ' + name);
        assert.equal(baked[1], H.sha256(bytes), 'stale hash for ' + name);
    }
});

test('the hash tool refuses a file with CRLF', () => {
    assert.throws(() => H.bake(CMD, () => Buffer.from('a\r\n')), /LF/);
});

test('setup file: CRLF, only the known sites, nothing that looks like malware', () => {
    assert.ok(!/[^\r]\n/.test(CMD), 'every line must end CRLF');
    // The HTTPS_PROXY lines name the user's own proxy, not a download site.
    const urls = CMD.split('\r\n').filter(l => !l.includes('HTTPS_PROXY')).join('\n').match(/https?:\/\/[^\s"']+/g);
    assert.ok(urls.length >= 4);
    for (const u of urls) {
        assert.match(u, /^https:\/\/(peupluvieux\.github\.io\/Meeting-Transcribe\/|pypi\.org\/|www\.python\.org\/)/);
    }
    assert.doesNotMatch(CMD, /powershell|bitsadmin|-urlcache|-decode|runas|reg add|EnableDelayedExpansion/i);
    for (const line of CMD.split('\r\n')) {
        if (/certutil/i.test(line)) assert.match(line, /certutil -hashfile/);   // only to check the Python installer
    }
});

test('setup file: exact winget and python.org install commands', () => {
    assert.ok(CMD.includes('winget install -e --id Python.Python.3.13 --scope user --source winget --silent --disable-interactivity --accept-package-agreements --accept-source-agreements --custom "Include_launcher=0 InstallLauncherAllUsers=0 Include_test=0"'));
    assert.ok(CMD.includes('"%PYFILE%" /quiet InstallAllUsers=0 Include_launcher=0 InstallLauncherAllUsers=0 PrependPath=1 Include_test=0'));
    assert.ok(CMD.includes('https://www.python.org/ftp/python/3.13.17/python-3.13.17-amd64.exe'));
    assert.ok(CMD.includes('set "PYHASH=5da012101ba2e17113a9a1cd901e9ce1441086f2b7ecb5de06ec94163899a190"'));
    assert.ok(CMD.includes('--require-hashes'));
});

test('setup file and start_overlay.bat reject Store, 32-bit, free-threaded and 3.16+ Python the same way', () => {
    const bat = read('web-app/overlay/start_overlay.bat');
    const check = /set "PYCHECK=([^"]+)"/;
    assert.equal(CMD.match(check)[1], bat.match(check)[1]);
    for (const part of ['(3,10)<=sys.version_info[:2]<(3,16)', "struct.calcsize('P')==8", 'Py_GIL_DISABLED']) assert.ok(CMD.match(check)[1].includes(part));
    for (const file of [CMD, bat]) {
        assert.ok(file.includes('%CAND:\\WindowsApps\\=%'));
        assert.ok(file.includes('%CAND:PythonSoftwareFoundation.Python.=%'));
    }
});

test('requirements are pinned and hashed', () => {
    const text = read('web-app/overlay/requirements.txt').replace(/\\\n/g, ' ');
    const lines = text.split('\n').filter(l => l.trim() && !l.startsWith('--') && !l.startsWith('#'));
    assert.equal(lines.length, 3);
    for (const l of lines) assert.match(l, /^[A-Za-z0-9-]+==[\d.]+\s.*--hash=sha256:[0-9a-f]{64}/);
});

test('.gitattributes fixes the line endings of the published files', () => {
    const lines = read('.gitattributes').split(/\r?\n/);
    for (const rule of ['*.cmd text eol=crlf', '*.bat text eol=crlf', 'web-app/overlay/*.py text eol=lf', 'web-app/overlay/*.txt text eol=lf']) {
        assert.ok(lines.includes(rule), rule);
    }
});
