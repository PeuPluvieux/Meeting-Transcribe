"""See-through caption box for Meeting Transcribe (Windows).

- Listens on 127.0.0.1:8767 only.
- Accepts only the app's own page origins, one tab at a time, and never passes messages on.
- Never runs anything it receives: text is drawn as plain text.
- Stores only its window settings, in %APPDATA%\\MeetingTranscribeOverlay\\settings.json.
- Only if you tick "Start with Windows" in the tray menu, puts a shortcut in your Startup folder.
"""
import sys

sys.dont_write_bytecode = True   # this folder is synced and published: write nothing here

import ctypes
import json
import os
import signal
import threading
import time
from ctypes import wintypes

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))   # -I leaves the script folder out
import overlay_protocol as proto  # noqa: E402
import startup_link  # noqa: E402

from PySide6.QtCore import QEvent, QObject, QPointF, QRect, QRectF, Qt, QTimer, Signal  # noqa: E402
from PySide6.QtGui import (QAbstractTextDocumentLayout, QColor, QFont, QGuiApplication, QImage,  # noqa: E402
                           QPainter, QPalette, QTextDocument, QTextOption)
from PySide6.QtWidgets import (QApplication, QHBoxLayout, QMenu, QPushButton, QSlider, QStyle,  # noqa: E402
                               QSystemTrayIcon, QWidget)
from websockets.exceptions import ConnectionClosed  # noqa: E402
from websockets.sync.server import serve  # noqa: E402

KEEP_LINES = 200
STALE_S = 30
EDGE = 8
PAD = 14
HEADER = 30

GWL_EXSTYLE = -20
WS_EX_TRANSPARENT = 0x20
WDA_EXCLUDEFROMCAPTURE = 0x11
user32 = ctypes.windll.user32
user32.GetWindowLongW.argtypes = [wintypes.HWND, ctypes.c_int]
user32.GetWindowLongW.restype = ctypes.c_long
user32.SetWindowLongW.argtypes = [wintypes.HWND, ctypes.c_int, ctypes.c_long]
user32.SetWindowDisplayAffinity.argtypes = [wintypes.HWND, wintypes.DWORD]
user32.SetWindowPos.argtypes = [wintypes.HWND, wintypes.HWND, ctypes.c_int, ctypes.c_int, ctypes.c_int,
                                ctypes.c_int, ctypes.c_uint]

STRINGS = {
    'en': {
        'waiting': 'Waiting for Meeting Transcribe… In the app click Connect overlay.',
        'empty': 'Captions appear here when recording…', 'translating': 'translating…',
        'move': 'Drag to move', 'view': 'Show original, translation or both', 'smaller': 'Smaller text',
        'bigger': 'Bigger text', 'opacity': 'Box darkness', 'lock': 'Lock (clicks go through; unlock from the tray icon)',
        'pause': 'Pause / resume recording', 'bmk': 'Bookmark', 'close': 'Close the overlay',
        'both': 'Both', 'original': 'Orig', 'translation': 'Trans',
        'tLock': 'Lock', 'tUnlock': 'Unlock', 'tShow': 'Show', 'tHide': 'Hide', 'tReset': 'Reset position',
        'tRetry': 'Retry', 'tQuit': 'Quit', 'tStartup': 'Start with Windows',
        'tipOn': 'Meeting Transcribe overlay: connected', 'tipOff': 'Meeting Transcribe overlay: waiting',
    },
    'zh': {
        'waiting': '等待 Meeting Transcribe…請在網頁按「連接透明字幕」。',
        'empty': '錄音時字幕會顯示在這裡…', 'translating': '翻譯中…',
        'move': '拖曳移動', 'view': '顯示原文、翻譯或兩者', 'smaller': '縮小文字', 'bigger': '放大文字',
        'opacity': '底框深淺', 'lock': '鎖定（滑鼠可穿透；從系統匣圖示解鎖）', 'pause': '暫停 / 繼續錄音',
        'bmk': '書籤', 'close': '關閉透明字幕',
        'both': '雙語', 'original': '原文', 'translation': '翻譯',
        'tLock': '鎖定', 'tUnlock': '解鎖', 'tShow': '顯示', 'tHide': '隱藏', 'tReset': '重設位置',
        'tRetry': '重試', 'tQuit': '結束', 'tStartup': '開機登入時啟動',
        'tipOn': 'Meeting Transcribe 透明字幕：已連接', 'tipOff': 'Meeting Transcribe 透明字幕：等待中',
    },
}

PORT_BUSY = ('Port %d is already in use. Is another overlay already running? '
             'Close it (tray icon > Quit) and start again.' % proto.PORT)

BAR_CSS = """
QPushButton { background: rgba(45,45,45,230); color: white; border: none; border-radius: 5px;
    padding: 2px 4px; font-size: 12px; min-width: 16px; min-height: 18px; }
QPushButton:hover { background: rgba(85,85,85,240); }
QPushButton:disabled { color: rgba(255,255,255,90); }
QSlider::groove:horizontal { height: 4px; background: rgba(255,255,255,110); border-radius: 2px; }
QSlider::handle:horizontal { width: 10px; margin: -4px 0; border-radius: 5px; background: white; }
QToolTip { color: white; background: #222; border: 1px solid #555; }
"""


def settings_path():
    base = os.environ.get('APPDATA')
    return os.path.join(base, 'MeetingTranscribeOverlay', 'settings.json') if base else None


def load_settings():
    try:
        with open(settings_path(), encoding='utf-8') as f:
            return proto.clean_settings(json.load(f))
    except Exception:   # missing or broken file must never stop the start
        return proto.clean_settings(None)


def save_settings(data):
    path = settings_path()
    if not path:
        return
    try:
        os.makedirs(os.path.dirname(path), exist_ok=True)
        with open(path + '.tmp', 'w', encoding='utf-8') as f:
            json.dump(data, f)
        os.replace(path + '.tmp', path)
    except OSError as e:
        print('Could not save the window settings:', e, flush=True)


class Bridge(QObject):
    """Socket threads -> GUI thread (a cross-thread emit is queued by Qt)."""
    connected = Signal(str)
    disconnected = Signal()
    message = Signal(object)


class Server:
    def __init__(self, bridge):
        self.bridge = bridge
        self.locked = False
        self.conn = None
        self.lock = threading.Lock()
        self.ws_server = None

    def start(self):
        """Raises OSError if the port is taken."""
        self.ws_server = serve(self.handle, proto.HOST, proto.PORT, origins=proto.ORIGINS, max_size=proto.MAX_FRAME,
                               compression=None, open_timeout=10, ping_interval=20, ping_timeout=20,
                               close_timeout=2)
        threading.Thread(target=self.ws_server.serve_forever, daemon=True).start()

    def handle(self, ws):
        with self.lock:
            busy = self.conn is not None
            if not busy:
                self.conn = ws
        joined = False
        try:
            if busy:
                ws.send(proto.busy_msg())
                ws.close(4002)
                return
            ws.send(proto.hello_msg(self.locked, startup_link.is_on()))
            deadline = time.monotonic() + 5
            while True:
                left = deadline - time.monotonic()
                if left <= 0:
                    ws.close(4000)
                    return
                try:
                    hello = proto.parse(ws.recv(timeout=left))
                except TimeoutError:
                    ws.close(4000)
                    return
                if hello and hello['type'] == 'hello':
                    break
            joined = True
            self.bridge.connected.emit(hello['lang'])
            guard = proto.RateGuard()
            for raw in ws:
                msg = proto.parse(raw)
                if msg and msg['type'] != 'hello' and guard.allow(time.monotonic(), msg['type']):
                    self.bridge.message.emit(msg)
        except ConnectionClosed:
            pass
        finally:
            if not busy:
                if joined:
                    self.bridge.disconnected.emit()
                with self.lock:
                    self.conn = None

    def send(self, text):
        conn = self.conn
        if conn is None:
            return
        try:
            conn.send(text)
        except Exception:   # closed in the meantime
            pass

    def stop(self):
        conn = self.conn
        if conn is not None:
            try:
                conn.send(proto.bye_msg())
                conn.close(4001)
            except Exception:
                pass
        if self.ws_server:
            self.ws_server.shutdown()


class Overlay(QWidget):
    def __init__(self, server, bridge, shot_path=None, at_login=False):
        super().__init__(None, Qt.FramelessWindowHint | Qt.WindowStaysOnTopHint | Qt.Tool
                         | Qt.WindowDoesNotAcceptFocus)
        self.server = server
        self.settings = load_settings()
        self.shot_path = shot_path
        self.at_login = at_login   # started with Windows: stay out of sight until the app connects
        self.lang = 'en'
        self.lines = {}          # id -> {text, tr, pending, since}; dict order = caption order
        self.interim = ''
        self.warn = ''
        self.state = 'idle'
        self.elapsed = 0
        self.elapsed_at = 0.0
        self.connected = False
        self.port_error = ''
        self.locked = False      # never saved: always starts unlocked
        self.hovering = False
        self.opening = True
        self.raised_at = 0.0

        self.setWindowTitle('Meeting Transcribe captions')
        self.setAttribute(Qt.WA_TranslucentBackground)
        self.setAttribute(Qt.WA_ShowWithoutActivating)
        self.setAttribute(Qt.WA_AlwaysShowToolTips)
        self.setMinimumSize(proto.MIN_W, proto.MIN_H)
        self.setMouseTracking(True)

        self.save_timer = QTimer(self, singleShot=True, interval=500, timeout=self.save)
        self.shot_timer = QTimer(self, singleShot=True, interval=700, timeout=self.take_shot)
        self.build_bar()
        self.build_tray()
        self.sync_startup()
        self.restore_geometry()
        self.apply_language()

        bridge.connected.connect(self.on_connected)
        bridge.disconnected.connect(self.on_disconnected)
        bridge.message.connect(self.on_message)
        QTimer(self, interval=1000, timeout=self.tick).start()
        QTimer.singleShot(3000, self.end_opening)

    def s(self, key):
        return STRINGS[self.lang][key]

    # ---------- bar and tray ----------
    def build_bar(self):
        self.bar = QWidget(self)
        self.bar.setStyleSheet(BAR_CSS)
        row = QHBoxLayout(self.bar)
        row.setContentsMargins(0, 0, 0, 0)
        row.setSpacing(2)

        def button(text, on_click):
            b = QPushButton(text, self.bar)
            b.setFocusPolicy(Qt.NoFocus)
            b.clicked.connect(lambda _=False: on_click())
            row.addWidget(b)
            return b

        self.move_btn = button('⠿', lambda: None)
        self.move_btn.pressed.connect(lambda: self.windowHandle().startSystemMove())
        self.view_btn = button('', self.cycle_view)
        self.smaller_btn = button('A−', lambda: self.step_font(-4))
        self.bigger_btn = button('A+', lambda: self.step_font(4))
        self.slider = QSlider(Qt.Horizontal, self.bar)
        self.slider.setRange(10, 100)   # never 0: a fully clear box cannot be grabbed
        self.slider.setFixedWidth(52)
        self.slider.setFocusPolicy(Qt.NoFocus)
        self.slider.setValue(round(self.settings['opacity'] * 100))
        self.slider.valueChanged.connect(self.set_opacity)
        row.addWidget(self.slider)
        self.lock_btn = button('🔒', lambda: self.set_locked(True))
        self.pause_btn = button('⏸', lambda: self.server.send(proto.cmd_msg('pause')))
        self.bmk_btn = button('📌', lambda: self.server.send(proto.cmd_msg('bookmark')))
        self.close_btn = button('✕', self.quit)
        self.bar.hide()

    def build_tray(self):
        self.tray = QSystemTrayIcon(self.style().standardIcon(QStyle.SP_ComputerIcon), self)
        menu = QMenu()
        self.act_lock = menu.addAction('', lambda: self.set_locked(not self.locked))
        self.act_show = menu.addAction('', self.toggle_visible)
        self.act_reset = menu.addAction('', self.reset_position)
        self.act_retry = menu.addAction('', self.start_server)
        self.act_startup = menu.addAction('')
        self.act_startup.setCheckable(True)
        self.act_startup.setChecked(startup_link.is_on())
        self.act_startup.toggled.connect(self.set_startup)
        self.act_quit = menu.addAction('', self.quit)
        self.act_retry.setVisible(False)
        self.menu = menu
        self.tray.setContextMenu(menu)
        self.tray.activated.connect(
            lambda reason: reason == QSystemTrayIcon.Trigger and self.set_locked(not self.locked))
        self.tray.show()

    def apply_language(self):
        for widget, key in ((self.move_btn, 'move'), (self.view_btn, 'view'), (self.smaller_btn, 'smaller'),
                            (self.bigger_btn, 'bigger'), (self.slider, 'opacity'), (self.lock_btn, 'lock'),
                            (self.pause_btn, 'pause'), (self.bmk_btn, 'bmk'), (self.close_btn, 'close')):
            widget.setToolTip(self.s(key))
        self.refresh_controls()

    def refresh_controls(self):
        self.view_btn.setText(self.s(self.settings['view']))
        live = self.connected and self.state in ('recording', 'paused')
        self.pause_btn.setEnabled(live)
        self.bmk_btn.setEnabled(live)
        self.pause_btn.setText('▶' if self.state == 'paused' else '⏸')
        self.act_lock.setText(self.s('tUnlock' if self.locked else 'tLock'))
        self.act_show.setText(self.s('tHide' if self.isVisible() else 'tShow'))
        self.act_reset.setText(self.s('tReset'))
        self.act_retry.setText(self.s('tRetry'))
        self.act_quit.setText(self.s('tQuit'))
        self.act_startup.setText(self.s('tStartup'))
        self.tray.setToolTip(self.s('tipOn' if self.connected else 'tipOff'))
        self.place_bar()

    def place_bar(self):
        show = (self.hovering or self.opening) and not self.locked
        self.bar.setVisible(show)
        self.bar.adjustSize()
        self.bar.move(max(0, self.width() - self.bar.width() - 6), 5)
        self.update()

    def end_opening(self):
        self.opening = False
        self.place_bar()

    def cycle_view(self):
        self.settings['view'] = proto.VIEWS[(proto.VIEWS.index(self.settings['view']) + 1) % len(proto.VIEWS)]
        self.save_timer.start()
        self.refresh_controls()

    def step_font(self, delta):
        self.settings['font'] = max(16, min(48, self.settings['font'] + delta))
        self.save_timer.start()
        self.update()

    def set_opacity(self, percent):
        self.settings['opacity'] = percent / 100
        self.save_timer.start()
        self.update()

    def toggle_visible(self):
        self.setVisible(not self.isVisible())
        self.refresh_controls()

    # ---------- start with Windows ----------
    def set_startup(self, on):
        try:
            startup_link.set_on(on)
        except OSError as e:
            print('Could not change "Start with Windows":', e, flush=True)
            self.tray.showMessage('Meeting Transcribe', 'Could not change "Start with Windows".')
        self.settings['autostart'] = startup_link.is_on()
        self.act_startup.blockSignals(True)
        self.act_startup.setChecked(self.settings['autostart'])
        self.act_startup.blockSignals(False)
        self.save_timer.start()
        self.server.send(proto.autostart_msg(self.settings['autostart']))   # the app's tick follows

    def sync_startup(self):
        """The shortcut is the truth; rewrite it in case this folder has moved."""
        here = os.path.dirname(os.path.abspath(__file__))
        if startup_link.is_on() and startup_link.may_rewrite(here, os.environ.get('LOCALAPPDATA')):
            self.set_startup(True)
        else:
            self.settings['autostart'] = startup_link.is_on()

    # ---------- Windows bits ----------
    def set_locked(self, locked):
        hwnd = int(self.winId())
        style = user32.GetWindowLongW(hwnd, GWL_EXSTYLE)
        style = style | WS_EX_TRANSPARENT if locked else style & ~WS_EX_TRANSPARENT
        user32.SetWindowLongW(hwnd, GWL_EXSTYLE, style)
        self.locked = self.server.locked = locked
        if locked:
            self.hovering = self.opening = False
        self.refresh_controls()
        self.server.send(proto.locked_msg(locked))

    def hide_from_capture(self):
        if not user32.SetWindowDisplayAffinity(int(self.winId()), WDA_EXCLUDEFROMCAPTURE):
            print('Warning: this Windows cannot hide the captions from screen sharing.', flush=True)

    def showEvent(self, event):
        super().showEvent(event)
        self.hide_from_capture()

    def event(self, event):
        # A re-created native window loses the lock and the capture setting.
        if event.type() == QEvent.WinIdChange and self.isVisible():
            QTimer.singleShot(0, lambda: (self.hide_from_capture(), self.set_locked(self.locked)))
        return super().event(event)

    def keep_on_top(self):
        now = time.monotonic()
        if self.isVisible() and now - self.raised_at >= 5:
            self.raised_at = now
            user32.SetWindowPos(int(self.winId()), -1, 0, 0, 0, 0, 0x0001 | 0x0002 | 0x0010)

    # ---------- geometry and settings ----------
    def restore_geometry(self):
        st = self.settings
        if st['x'] is not None and st['y'] is not None:
            rect = QRect(st['x'], st['y'], st['w'], st['h'])
            for screen in QGuiApplication.screens():
                seen = screen.availableGeometry().intersected(rect)
                if seen.width() >= 80 and seen.height() >= 40:
                    # Put the window on that screen first, so its DPI scaling applies to the saved size.
                    self.setScreen(screen)
                    self.setGeometry(rect)
                    return
        self.reset_position()

    def reset_position(self):
        area = QGuiApplication.primaryScreen().availableGeometry()
        w, h = min(self.settings['w'], area.width()), min(self.settings['h'], area.height())
        self.setGeometry(area.x() + (area.width() - w) // 2, area.y() + max(0, area.height() * 5 // 6 - h // 2 - 20), w, h)

    def save(self):
        rect = self.geometry()
        screen = self.screen()
        self.settings.update(x=rect.x(), y=rect.y(), w=rect.width(), h=rect.height(),
                             screen=screen.name() if screen else '')
        save_settings(self.settings)

    def moveEvent(self, event):
        super().moveEvent(event)
        if self.isVisible():
            self.save_timer.start()

    def resizeEvent(self, event):
        super().resizeEvent(event)
        self.place_bar()
        if self.isVisible():
            self.save_timer.start()

    # ---------- mouse ----------
    def edges_at(self, pos):
        edges = Qt.Edges()
        if pos.x() <= EDGE:
            edges |= Qt.LeftEdge
        if pos.x() >= self.width() - EDGE:
            edges |= Qt.RightEdge
        if pos.y() <= EDGE:
            edges |= Qt.TopEdge
        if pos.y() >= self.height() - EDGE:
            edges |= Qt.BottomEdge
        return edges

    def mousePressEvent(self, event):
        if event.button() != Qt.LeftButton:
            return
        edges = self.edges_at(event.position().toPoint())
        if edges:
            self.windowHandle().startSystemResize(edges)
        else:
            self.windowHandle().startSystemMove()

    def mouseMoveEvent(self, event):
        edges = self.edges_at(event.position().toPoint())
        left, right = bool(edges & Qt.LeftEdge), bool(edges & Qt.RightEdge)
        top, bottom = bool(edges & Qt.TopEdge), bool(edges & Qt.BottomEdge)
        if (left and top) or (right and bottom):
            self.setCursor(Qt.SizeFDiagCursor)
        elif (right and top) or (left and bottom):
            self.setCursor(Qt.SizeBDiagCursor)
        elif left or right:
            self.setCursor(Qt.SizeHorCursor)
        elif top or bottom:
            self.setCursor(Qt.SizeVerCursor)
        else:
            self.unsetCursor()

    def enterEvent(self, event):
        self.hovering = True
        self.place_bar()

    def leaveEvent(self, event):
        self.hovering = False
        self.opening = False
        self.place_bar()

    # ---------- messages ----------
    def on_connected(self, lang):
        self.lang = lang
        self.connected = True
        if self.at_login:
            self.show()
        self.apply_language()

    def on_disconnected(self):
        self.connected = False
        self.state = 'idle'
        self.interim = self.warn = ''
        if self.at_login:
            self.hide()
        self.refresh_controls()

    def on_message(self, m):
        kind = m['type']
        if kind == 'line':
            self.lines[m['id']] = {'text': m['text'], 'tr': m['tr'], 'pending': m['pending'], 'since': time.monotonic()}
            while len(self.lines) > KEEP_LINES:
                del self.lines[next(iter(self.lines))]
            self.keep_on_top()
        elif kind == 'translation':
            line = self.lines.get(m['id'])
            if line:
                line.update(tr=m['tr'], pending=False)
        elif kind == 'remove':
            for i in m['ids']:
                self.lines.pop(i, None)
        elif kind == 'reset':
            self.lines.clear()
            self.interim = self.warn = ''
        elif kind == 'interim':
            self.interim = m['text']
        elif kind == 'status':
            self.state, self.elapsed, self.warn = m['state'], m['elapsed'], m['warn']
            self.elapsed_at = time.monotonic()
            self.refresh_controls()
        elif kind == 'unlock':
            self.set_locked(False)
        elif kind == 'autostart':
            self.set_startup(m['on'])
        elif kind == 'show':      # the app's pop-out button: bring the captions to the front
            self.show()
            self.raised_at = 0.0
            self.keep_on_top()
            self.refresh_controls()
        self.update()
        if self.shot_path:
            self.shot_timer.start()

    def tick(self):
        self.update()   # clock, and "translating…" going stale

    # ---------- painting ----------
    def clock(self):
        secs = self.elapsed
        if self.state == 'recording':
            secs += int(time.monotonic() - self.elapsed_at)
        return '%02d:%02d:%02d' % (secs // 3600, secs % 3600 // 60, secs % 60)

    def make_doc(self, text, size, width, italic=False, medium=False):
        """Plain text only: speech and model output is never read as markup."""
        doc = QTextDocument()
        font = QFont('Segoe UI')
        font.setFamilies(['Segoe UI', 'Microsoft JhengHei UI'])
        font.setPixelSize(max(11, round(size)))
        font.setItalic(italic)
        if medium:
            font.setWeight(QFont.DemiBold)
        doc.setDefaultFont(font)
        doc.setDocumentMargin(0)
        option = QTextOption()
        option.setWrapMode(QTextOption.WrapAtWordBoundaryOrAnywhere)
        doc.setDefaultTextOption(option)
        doc.setPlainText(text)
        doc.setTextWidth(width)
        return doc

    def draw_doc(self, p, doc, x, y, colour):
        context = QAbstractTextDocumentLayout.PaintContext()
        context.palette.setColor(QPalette.Text, QColor(colour))
        p.save()
        p.translate(QPointF(x, y))
        doc.documentLayout().draw(p, context)
        p.restore()

    def block(self, line, width):
        """The (document, colour) pairs for one caption."""
        size, view = self.settings['font'], self.settings['view']
        tr = line['tr']
        pending = not tr and line['pending'] and time.monotonic() - line['since'] < STALE_S
        if view == 'translation' and tr:
            return [(self.make_doc(tr, size, width, medium=True), '#ffffff')]
        parts = [(self.make_doc(line['text'], size, width, medium=True), '#ffffff')]
        if view != 'original':
            if pending:
                parts.append((self.make_doc(self.s('translating'), size * .7, width, italic=True), '#b4c4d8'))
            elif tr and view == 'both':
                parts.append((self.make_doc(tr, size * .8, width), '#cfe3ff'))
        return parts

    def paintEvent(self, event):
        p = QPainter(self)
        p.setRenderHint(QPainter.Antialiasing)
        p.setPen(Qt.NoPen)
        p.setBrush(QColor(0, 0, 0, round(255 * self.settings['opacity'])))
        p.drawRoundedRect(QRectF(self.rect()), 12, 12)
        width = self.width() - 2 * PAD

        # header: state dot and clock (the hover bar covers it in a narrow window)
        if not (self.bar.isVisible() and self.bar.x() < 100):
            colour = {'recording': '#ff4444', 'paused': '#f59e0b'}.get(
                self.state, '#ffffff' if self.connected else '#888888')
            p.setBrush(QColor(colour))
            p.drawEllipse(QRectF(PAD, 11, 9, 9))
            if self.connected:
                p.setPen(QColor(255, 255, 255, 190))
                font = QFont('Segoe UI')
                font.setPixelSize(12)
                p.setFont(font)
                p.drawText(QRect(PAD + 15, 6, 90, 19), Qt.AlignVCenter, self.clock())
                p.setPen(Qt.NoPen)

        top = HEADER
        if self.warn:
            doc = self.make_doc(self.warn, 13, width - 12, medium=True)
            height = doc.size().height() + 6
            p.setBrush(QColor('#f59e0b'))
            p.drawRoundedRect(QRectF(PAD - 4, top, width + 8, height), 5, 5)
            self.draw_doc(p, doc, PAD + 2, top + 3, '#111111')
            top += height + 4

        bottom = self.height() - 10
        p.setClipRect(QRectF(0, top, self.width(), max(0, bottom - top)))
        placeholder = self.port_error or ('' if self.lines or self.interim
                                          else self.s('empty' if self.connected else 'waiting'))
        if placeholder:
            doc = self.make_doc(placeholder, 14, width, italic=True)
            self.draw_doc(p, doc, PAD, max(top, bottom - doc.size().height()), '#d0d0d0')
            return

        # bottom-up: interim first, then lines from the newest
        y, first = bottom, True
        if self.interim:
            doc = self.make_doc(self.interim, self.settings['font'] * .85, width, italic=True)
            y -= doc.size().height()
            self.draw_doc(p, doc, PAD, y, '#c4c4c4')
            y -= 6
        for line in reversed(list(self.lines.values())):
            parts = self.block(line, width)
            height = sum(doc.size().height() for doc, _ in parts)
            y -= height
            if y < top and not first:
                break
            at = y
            for doc, colour in parts:
                self.draw_doc(p, doc, PAD, at, colour)
                at += doc.size().height()
            y -= 6
            first = False

    def take_shot(self):
        """--selftest-shot: the window's own pixels over a striped background (no screen capture)."""
        shot = self.grab().toImage()
        out = QImage(shot.size(), QImage.Format_ARGB32)
        out.setDevicePixelRatio(shot.devicePixelRatio())
        out.fill(QColor(40, 110, 200))
        p = QPainter(out)
        for x in range(0, self.width(), 40):
            p.fillRect(x, 0, 20, self.height(), QColor(240, 240, 240))
        p.drawImage(0, 0, shot)
        p.end()
        out.save(self.shot_path)

    # ---------- start and stop ----------
    def start_server(self):
        try:
            self.server.start()
        except OSError:
            self.port_error = PORT_BUSY
            self.act_retry.setVisible(True)
            print(PORT_BUSY, flush=True)
            self.show()
        else:
            self.port_error = ''
            self.act_retry.setVisible(False)
            print('Overlay ready on ws://%s:%d. In Meeting Transcribe click "Connect overlay".'
                  % (proto.HOST, proto.PORT), flush=True)
        self.update()

    def quit(self):
        self.save()
        self.server.stop()
        self.tray.hide()
        QApplication.quit()


def main():
    if '--check' in sys.argv[1:]:   # for the setup file: the imports above worked; open no window
        import PySide6
        print('OK %d.%d.%d PySide6 %s' % (tuple(sys.version_info[:3]) + (PySide6.__version__,)), flush=True)
        return 0
    shot = None
    if '--selftest-shot' in sys.argv[1:-1]:
        shot = os.path.abspath(sys.argv[sys.argv.index('--selftest-shot') + 1])
    signal.signal(signal.SIGINT, signal.SIG_DFL)   # Ctrl+C in the console closes it
    app = QApplication(sys.argv[:1])
    app.setQuitOnLastWindowClosed(False)
    bridge = Bridge()
    at_login = '--startup' in sys.argv[1:]
    window = Overlay(Server(bridge), bridge, shot, at_login)
    if not at_login:
        window.show()
    window.refresh_controls()
    window.start_server()
    return app.exec()


if __name__ == '__main__':
    sys.exit(main())
