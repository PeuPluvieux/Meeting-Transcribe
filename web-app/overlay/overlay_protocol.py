"""Message shapes for the see-through caption helper (protocol v1). Standard library only.

Everything that arrives on the socket goes through parse(); anything doubtful becomes None.
"""
import json
import math
import re

PROTOCOL_V = 1
HOST, PORT = '127.0.0.1', 8767
MAX_FRAME = 32768
HELPER_BUILD = 1   # bump only when a helper file changes (the app's OVERLAY_HELPER_BUILD must match)
ORIGINS = ['https://peupluvieux.github.io', re.compile(r'^http://(localhost|127\.0\.0\.1)(:\d{1,5})?$')]

TEXT_MAX = 2000
INTERIM_MAX = 1000
WARN_MAX = 200
IDS_MAX = 500
SAFE_INT = 2 ** 53 - 1
STATES = ('idle', 'recording', 'paused', 'stopping', 'processing', 'done')
VIEWS = ('both', 'original', 'translation')

DEFAULTS = {'v': 1, 'x': None, 'y': None, 'w': 720, 'h': 200, 'screen': '', 'opacity': 0.55, 'view': 'both', 'font': 28,
            'autostart': False}
MIN_W, MIN_H = 280, 80


def origin_allowed(origin):
    if origin is None:
        return False
    return any(o.fullmatch(origin) if isinstance(o, re.Pattern) else o == origin for o in ORIGINS)


def _int(x, top=SAFE_INT):
    return type(x) is int and 0 <= x <= top


def _text(x, cap):
    return x[:cap] if type(x) is str else None


def validate(obj):
    """Return a clean copy of an app message, or None."""
    if type(obj) is not dict or type(obj.get('type')) is not str:
        return None
    kind = obj['type']
    if kind in ('reset', 'unlock', 'show'):
        return {'type': kind}
    if kind == 'autostart':
        return {'type': kind, 'on': obj['on']} if type(obj.get('on')) is bool else None
    if kind == 'hello':
        if obj.get('app') != 'mt-app' or type(obj.get('v')) is not int or obj['v'] != PROTOCOL_V:
            return None
        version, lang = _text(obj.get('appVersion'), 40), obj.get('lang')
        if version is None or lang not in ('en', 'zh'):
            return None
        return {'type': kind, 'app': 'mt-app', 'v': PROTOCOL_V, 'appVersion': version, 'lang': lang}
    if kind in ('line', 'translation'):
        if not _int(obj.get('id')) or 'tr' not in obj:
            return None
        tr = obj['tr']
        if tr is not None:
            tr = _text(tr, TEXT_MAX)
            if tr is None:
                return None
        if kind == 'translation':
            return {'type': kind, 'id': obj['id'], 'tr': tr}
        text, pending = _text(obj.get('text'), TEXT_MAX), obj.get('pending')
        if not text or type(pending) is not bool or 't' not in obj:
            return None
        t = obj['t']
        if t is not None and (type(t) not in (int, float) or not 0 <= t <= SAFE_INT or not math.isfinite(t)):
            return None
        return {'type': kind, 'id': obj['id'], 'text': text, 'tr': tr, 'pending': pending, 't': t}
    if kind == 'remove':
        ids = obj.get('ids')
        if type(ids) is not list or len(ids) > IDS_MAX or not all(_int(i) for i in ids):
            return None
        return {'type': kind, 'ids': list(ids)}
    if kind == 'interim':
        text = _text(obj.get('text'), INTERIM_MAX)
        return None if text is None else {'type': kind, 'text': text}
    if kind == 'status':
        state, warn = obj.get('state'), _text(obj.get('warn'), WARN_MAX)
        if state not in STATES or warn is None or not _int(obj.get('elapsed'), 10 ** 7):
            return None
        return {'type': kind, 'state': state, 'elapsed': obj['elapsed'], 'warn': warn}
    return None


def parse(raw):
    if type(raw) is not str:
        return None
    try:
        return validate(json.loads(raw))
    except Exception:   # bad JSON, absurd numbers, very deep nesting: all ignored
        return None


class RateGuard:
    """At most 100 messages a second; `reset` opens 2 s without a limit for the backlog."""

    def __init__(self):
        self.start = -10.0
        self.count = 0
        self.free_until = 0.0

    def allow(self, now, kind):
        if kind == 'reset':
            self.free_until = now + 2
        if now < self.free_until:
            return True
        if now - self.start >= 1:
            self.start, self.count = now, 0
        self.count += 1
        return self.count <= 100


def hello_msg(locked, autostart=False):
    return json.dumps({'type': 'hello', 'app': 'mt-overlay', 'v': PROTOCOL_V, 'locked': bool(locked),
                       'autostart': bool(autostart), 'build': HELPER_BUILD})


def autostart_msg(on):
    return json.dumps({'type': 'autostart', 'on': bool(on)})


def cmd_msg(name):
    return json.dumps({'type': 'cmd', 'cmd': name})


def locked_msg(locked):
    return json.dumps({'type': 'locked', 'locked': bool(locked)})


def bye_msg():
    return json.dumps({'type': 'bye', 'reason': 'user-closed'})


def busy_msg():
    return json.dumps({'type': 'error', 'reason': 'busy'})


def clean_settings(data):
    """Saved window settings with every bad or missing field replaced by its default. `locked` is never kept."""
    out = dict(DEFAULTS)
    if type(data) is not dict:
        return out

    def number(key, low, high):
        v = data.get(key)
        if type(v) in (int, float) and -10 ** 6 < v < 10 ** 6 and math.isfinite(v):
            out[key] = max(low, min(high, v))

    number('x', -100000, 100000)
    number('y', -100000, 100000)
    number('w', MIN_W, 6000)
    number('h', MIN_H, 4000)
    number('opacity', 0.10, 1.0)
    number('font', 16, 48)
    for key in ('x', 'y', 'w', 'h', 'font'):
        if out[key] is not None:
            out[key] = int(out[key])
    out['autostart'] = data.get('autostart') is True
    if data.get('view') in VIEWS:
        out['view'] = data['view']
    if type(data.get('screen')) is str:
        out['screen'] = data['screen'][:200]
    return out
