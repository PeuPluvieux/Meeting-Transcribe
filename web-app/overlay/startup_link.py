"""The "Start with Windows" shortcut in the user's Startup folder. No registry, no admin, nothing is run."""
import ctypes
import os
import sys
import uuid
from ctypes import wintypes

NAME = 'Meeting Transcribe captions.lnk'


def link_path():
    base = os.environ.get('APPDATA')
    return os.path.join(base, 'Microsoft', 'Windows', 'Start Menu', 'Programs', 'Startup', NAME) if base else None


def is_on():
    path = link_path()
    return bool(path) and os.path.isfile(path)


def may_rewrite(script_dir, local):
    """May this copy move the shortcut to itself on start? Only the installed copy, or any copy when
    nothing is installed: running the synced folder once must not take the shortcut over."""
    if not local:
        return True
    install = os.path.join(local, 'MeetingTranscribeOverlay', 'app')
    same = os.path.normcase(os.path.abspath(script_dir)) == os.path.normcase(os.path.abspath(install))
    return same or not os.path.isfile(os.path.join(install, 'caption_overlay.py'))


def _guid(text):
    return (ctypes.c_byte * 16).from_buffer_copy(uuid.UUID(text).bytes_le)


def _method(obj, index, *argtypes):
    """COM method number `index` of an interface pointer; a failed HRESULT raises OSError."""
    table = ctypes.cast(obj, ctypes.POINTER(ctypes.POINTER(ctypes.c_void_p)))[0]
    func = ctypes.WINFUNCTYPE(ctypes.HRESULT, ctypes.c_void_p, *argtypes)(table[index])
    return lambda *args: func(obj, *args)


def _release(obj):
    table = ctypes.cast(obj, ctypes.POINTER(ctypes.POINTER(ctypes.c_void_p)))[0]
    ctypes.WINFUNCTYPE(ctypes.c_ulong, ctypes.c_void_p)(table[2])(obj)


def _write(path, target, arguments, folder):
    ole32 = ctypes.OleDLL('ole32')
    ole32.CoInitialize(None)
    link, file = ctypes.c_void_p(), ctypes.c_void_p()
    try:
        ole32.CoCreateInstance(_guid('00021401-0000-0000-C000-000000000046'), None, 1,           # ShellLink
                               _guid('000214F9-0000-0000-C000-000000000046'), ctypes.byref(link))  # IShellLinkW
        _method(link, 20, wintypes.LPCWSTR)(target)        # SetPath
        _method(link, 11, wintypes.LPCWSTR)(arguments)     # SetArguments
        _method(link, 9, wintypes.LPCWSTR)(folder)         # SetWorkingDirectory
        _method(link, 0, ctypes.c_void_p, ctypes.c_void_p)(   # QueryInterface -> IPersistFile
            _guid('0000010b-0000-0000-C000-000000000046'), ctypes.byref(file))
        _method(file, 6, wintypes.LPCWSTR, wintypes.BOOL)(path, True)   # Save
    finally:
        for obj in (file, link):
            if obj:
                _release(obj)
        ole32.CoUninitialize()


def set_on(on):
    """Create or delete the shortcut. Raises OSError if Windows refuses."""
    path = link_path()
    if not path:
        raise OSError('no APPDATA folder')
    if not on:
        if os.path.isfile(path):
            os.remove(path)
        return
    pythonw = os.path.join(os.path.dirname(sys.executable), 'pythonw.exe')   # no console window
    script = os.path.join(os.path.dirname(os.path.abspath(__file__)), 'caption_overlay.py')
    os.makedirs(os.path.dirname(path), exist_ok=True)
    _write(path, pythonw, '-I -B "%s" --startup' % script, os.path.dirname(pythonw))
