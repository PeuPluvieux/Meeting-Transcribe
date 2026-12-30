"""Message checks for the see-through caption helper. No Qt needed:
python -I -m unittest discover -s tests -p "test_*.py" """
import json
import os
import sys
import tempfile
import unittest

sys.dont_write_bytecode = True
sys.path.insert(0, os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', 'web-app', 'overlay'))
import overlay_protocol as p  # noqa: E402
import startup_link  # noqa: E402


def line(**over):
    return {'type': 'line', 'id': 1, 'text': 'hi', 'tr': None, 'pending': False, 't': 2, **over}


class Validate(unittest.TestCase):
    def test_valid_shapes_pass(self):
        for m in [line(), line(tr='你好', t=None),
                  {'type': 'hello', 'app': 'mt-app', 'v': 1, 'appVersion': '9', 'lang': 'zh'},
                  {'type': 'translation', 'id': 1, 'tr': None}, {'type': 'remove', 'ids': [1, 2]},
                  {'type': 'reset'}, {'type': 'interim', 'text': ''},
                  {'type': 'status', 'state': 'recording', 'elapsed': 5, 'warn': ''}, {'type': 'unlock'}, {'type': 'show'}]:
            self.assertEqual(p.validate(m), m, m)

    def test_bool_is_not_an_id(self):
        self.assertIsNone(p.validate(line(id=True)))
        self.assertIsNone(p.validate({'type': 'remove', 'ids': [True]}))

    def test_nan_rejected(self):
        self.assertIsNone(p.parse(json.dumps(line(t=float('nan')))))
        self.assertIsNone(p.validate(line(t=float('inf'))))

    def test_long_text_truncated_and_extras_dropped(self):
        out = p.validate(line(text='a' * 3000, tr='b' * 3000, extra=1))
        self.assertEqual((len(out['text']), len(out['tr'])), (2000, 2000))
        self.assertNotIn('extra', out)
        self.assertEqual(len(p.validate({'type': 'interim', 'text': 'x' * 2000})['text']), 1000)

    def test_bad_messages(self):
        for m in [None, [], 'x', {}, {'type': 'exec'}, {'type': ['line']}, line(text=''), line(text=5),
                  line(pending=1), line(id=-1), {'type': 'remove', 'ids': list(range(600))},
                  {'type': 'status', 'state': 'x', 'elapsed': 1, 'warn': ''},
                  {'type': 'status', 'state': 'idle', 'elapsed': 1.5, 'warn': ''},
                  {'type': 'hello', 'app': 'mt-app', 'v': 2, 'appVersion': '9', 'lang': 'en'}]:
            self.assertIsNone(p.validate(m), m)
        for raw in ['not json', '[' * 100000, b'{"type":"reset"}']:
            self.assertIsNone(p.parse(raw))

    def test_markup_is_left_alone(self):
        self.assertEqual(p.validate(line(text='<i>x</i>'))['text'], '<i>x</i>')

    def test_origins(self):
        for ok in ['https://peupluvieux.github.io', 'http://localhost:8099', 'http://127.0.0.1']:
            self.assertTrue(p.origin_allowed(ok), ok)
        for bad in ['https://evil.github.io', 'https://peupluvieux.github.io.evil.com', 'null', None,
                    'http://localhost.evil.com', 'http://127.0.0.1:8099\n']:
            self.assertFalse(p.origin_allowed(bad), bad)

    def test_rate_guard(self):
        g = p.RateGuard()
        self.assertEqual(sum(g.allow(10.0, 'line') for _ in range(150)), 100)
        self.assertTrue(g.allow(11.1, 'line'))
        self.assertTrue(g.allow(20.0, 'reset'))
        self.assertEqual(sum(g.allow(20.5, 'line') for _ in range(202)), 202)

    def test_settings_are_clamped(self):
        self.assertEqual(p.clean_settings('junk'), p.DEFAULTS)
        s = p.clean_settings({'opacity': 0, 'font': 500, 'view': 'x', 'w': 5, 'h': True, 'x': 10, 'y': -20,
                              'locked': True})
        self.assertEqual((s['opacity'], s['font'], s['view'], s['w'], s['h'], s['x'], s['y']),
                         (0.10, 48, 'both', 280, p.DEFAULTS['h'], 10, -20))
        self.assertNotIn('locked', s)
        self.assertIs(s['autostart'], False)
        self.assertIs(p.clean_settings({'autostart': True})['autostart'], True)
        self.assertIs(p.clean_settings({'autostart': 'yes'})['autostart'], False)
        self.assertEqual(p.clean_settings({'opacity': float('nan')})['opacity'], 0.55)


    def test_autostart(self):
        for on in (True, False):
            self.assertEqual(p.validate({'type': 'autostart', 'on': on, 'x': 1}), {'type': 'autostart', 'on': on})
        for m in [{'type': 'autostart', 'on': 1}, {'type': 'autostart', 'on': 'yes'}, {'type': 'autostart', 'on': None},
                  {'type': 'autostart'}]:
            self.assertIsNone(p.validate(m), m)
        self.assertEqual(json.loads(p.autostart_msg(1)), {'type': 'autostart', 'on': True})

    def test_hello_tells_autostart_and_build(self):
        msg = json.loads(p.hello_msg(False, True))
        self.assertIs(msg['autostart'], True)
        self.assertIs(type(msg['build']), int)
        self.assertEqual(msg['build'], p.HELPER_BUILD)
        self.assertIs(json.loads(p.hello_msg(True))['autostart'], False)

    def test_only_the_installed_copy_rewrites_the_startup_shortcut(self):
        with tempfile.TemporaryDirectory() as local:
            app = os.path.join(local, 'MeetingTranscribeOverlay', 'app')
            synced = os.path.join(local, 'OneDrive', 'overlay')
            self.assertTrue(startup_link.may_rewrite(synced, local))        # nothing installed yet
            os.makedirs(app)
            open(os.path.join(app, 'caption_overlay.py'), 'w').close()
            self.assertFalse(startup_link.may_rewrite(synced, local))
            self.assertTrue(startup_link.may_rewrite(app.upper(), local))
            self.assertTrue(startup_link.may_rewrite(synced, None))


if __name__ == '__main__':
    unittest.main()
