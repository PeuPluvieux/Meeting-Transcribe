@echo off
setlocal
title Meeting Transcribe - see-through captions
set "HOME_DIR=%LOCALAPPDATA%\MeetingTranscribeOverlay"
set "VENV=%HOME_DIR%\venv"
set "NoDefaultCurrentDirectoryInExePath=1"
set "PYTHON_MANAGER_AUTOMATIC_INSTALL=false"
set "PYLAUNCHER_ALLOW_INSTALL="
rem Same Python rules as setup_overlay.cmd: 3.10 to 3.15, 64-bit, not the Store or free-threaded build.
set "PYCHECK=import sys,struct,sysconfig; sys.exit(0 if (3,10)<=sys.version_info[:2]<(3,16) and struct.calcsize('P')==8 and not sysconfig.get_config_var('Py_GIL_DISABLED') else 1)"
set "NOSTORE=import sys; b=sys._base_executable; sys.exit(1 if 'WindowsApps' in b or 'PythonSoftwareFoundation' in b else 0)"
call :findpy
if not defined PYEXE goto nopython
"%VENV%\Scripts\python.exe" -I -c "%PYCHECK%" >nul 2>&1 && "%VENV%\Scripts\python.exe" -I -c "%NOSTORE%" >nul 2>&1 || (
  echo First run: setting up, one time only...
  del "%HOME_DIR%\installed-requirements.txt" >nul 2>&1
  "%PYEXE%" -m venv --clear "%VENV%" || goto venvfail
)
fc /b "%~dp0requirements.txt" "%HOME_DIR%\installed-requirements.txt" >nul 2>&1 || (
  echo Installing PySide6 + websockets, about 85 MB, 1-3 minutes...
  "%VENV%\Scripts\python.exe" -m pip install --disable-pip-version-check -r "%~dp0requirements.txt" || goto pipfail
  copy /y "%~dp0requirements.txt" "%HOME_DIR%\installed-requirements.txt" >nul
)
echo Starting the overlay. Keep this window open; close it to stop.
echo Tip: to have it start by itself when you log in, right-click its icon near the clock
echo and tick "Start with Windows".
"%VENV%\Scripts\python.exe" -I -B "%~dp0caption_overlay.py" %*
goto end
:nopython
echo Python 3.10 to 3.15 (64-bit) was not found. Install it from https://www.python.org/downloads/
echo (tick "Add to PATH"), not from the Microsoft Store, then double-click this file again.
goto end
:venvfail
echo Could not create "%VENV%".
goto end
:pipfail
echo.
echo Install failed, see the messages above. If your network needs a proxy, type
echo    set HTTPS_PROXY=http://your-proxy:port
echo in this window, then run start_overlay.bat again from here.
echo The Chrome pop-out still works without the overlay.
:end
pause
exit /b

rem ==== finding Python ====
:findpy
set "PYEXE="
for %%V in (3.13 3.12 3.11 3.10 3) do call :trypy %%V
for /f "tokens=2,*" %%a in ('reg query "HKCU\Software\Python\PythonCore" /s /v ExecutablePath 2^>nul ^| findstr /i /c:"ExecutablePath"') do call :candidate "%%b"
for /f "tokens=2,*" %%a in ('reg query "HKLM\Software\Python\PythonCore" /s /v ExecutablePath 2^>nul ^| findstr /i /c:"ExecutablePath"') do call :candidate "%%b"
for /f "delims=" %%p in ('where python 2^>nul') do call :candidate "%%p"
if defined PYEXE exit /b 0
exit /b 1

:trypy
if defined PYEXE exit /b
for /f "delims=" %%p in ('py -%1 -I -c "import sys; print(sys._base_executable)" 2^>nul') do call :candidate "%%p"
exit /b

rem Microsoft Store Python is skipped: it can redirect the files "Start with Windows" needs.
:candidate
if defined PYEXE exit /b
set "CAND=%~1"
if not defined CAND exit /b
if not exist "%CAND%" exit /b
if not "%CAND:\WindowsApps\=%"=="%CAND%" exit /b
if not "%CAND:PythonSoftwareFoundation.Python.=%"=="%CAND%" exit /b
"%CAND%" -I -c "%PYCHECK%" >nul 2>&1 && set "PYEXE=%CAND%"
exit /b
