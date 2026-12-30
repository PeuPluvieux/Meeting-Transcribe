@echo off
rem Meeting Transcribe - see-through captions: one-time setup. Run it again to update.
rem In order: find Python (or offer to install it just for you), download the helper from
rem this app's own site and check every file's fingerprint (SHA-256), install its two
rem packages (also fingerprint-checked), then start it.
rem No admin rights anywhere. Everything goes in the MeetingTranscribeOverlay folder in
rem your local app data.
setlocal EnableExtensions DisableDelayedExpansion
title Meeting Transcribe - see-through captions setup

rem Never pick up a program lying next to this file (for example in Downloads).
set "NoDefaultCurrentDirectoryInExePath=1"
cd /d "%SystemRoot%\System32"
rem Looking for Python must not install one by itself.
set "PYTHON_MANAGER_AUTOMATIC_INSTALL=false"
set "PYLAUNCHER_ALLOW_INSTALL="

set "HOME_DIR=%LOCALAPPDATA%\MeetingTranscribeOverlay"
if defined MTO_HOME set "HOME_DIR=%MTO_HOME%"
set "APP=%HOME_DIR%\app"
set "VENV=%HOME_DIR%\venv"
set "VPY=%VENV%\Scripts\python.exe"
set "CURL=%SystemRoot%\System32\curl.exe"
set "PYCHECK=import sys,struct,sysconfig; sys.exit(0 if (3,10)<=sys.version_info[:2]<(3,16) and struct.calcsize('P')==8 and not sysconfig.get_config_var('Py_GIL_DISABLED') else 1)"
set "NOSTORE=import sys; b=sys._base_executable; sys.exit(1 if 'WindowsApps' in b or 'PythonSoftwareFoundation' in b else 0)"

rem Fingerprints of the helper files. Written by tools/overlay-setup-hashes.js, never by hand.
set "H_caption_overlay.py=6d647d7dd452d6db012928e45263dd114f4982dafae0f4a6c4dc0a4a4e610635"
set "H_overlay_protocol.py=37af13d46734b47ed6890df0825a2b15f1ab9a11e25d3fb1ddb5b4f1d464c1a3"
set "H_startup_link.py=f84b77e8a049f9716e3d90829ce9478c16dd87c1b6e60213084667a4783fafcd"
set "H_requirements.txt=d050b583520eed8da8216dce0ff3b95c4f73b856998eb53447a26c60de6de901"
set "BASE1=https://peupluvieux.github.io/Meeting-Transcribe/beta/overlay/"
set "BASE2=https://peupluvieux.github.io/Meeting-Transcribe/overlay/"
set "PROTO==https"
rem Test only (a local copy of the site). The fingerprints must still match.
if defined MTO_BASE set "BASE1=%MTO_BASE%"
if defined MTO_BASE set "BASE2=%MTO_BASE%"
if defined MTO_BASE set "PROTO==http,https"

echo.
echo Meeting Transcribe - see-through captions setup
echo.
if not exist "%CURL%" goto tooold
if not exist "%APP%" mkdir "%APP%"
if not exist "%APP%" goto nofolder

rem ---- 1. Company proxy: curl only reads HTTPS_PROXY ----
if defined HTTPS_PROXY goto proxydone
set "IK=HKCU\Software\Microsoft\Windows\CurrentVersion\Internet Settings"
reg query "%IK%" /v AutoConfigURL >nul 2>&1 && echo Note: this network uses an automatic proxy script. If a download fails, follow the message.
reg query "%IK%" /v ProxyEnable 2>nul | findstr /c:"0x1" >nul || goto proxydone
for /f "tokens=2,*" %%a in ('reg query "%IK%" /v ProxyServer 2^>nul ^| findstr /i "ProxyServer"') do set "HTTPS_PROXY=http://%%b"
if not defined HTTPS_PROXY goto proxydone
rem A per-protocol list (with ;) cannot be used as it is.
if not "%HTTPS_PROXY:;=%"=="%HTTPS_PROXY%" set "HTTPS_PROXY="
:proxydone

rem ---- 2. Python ----
echo Looking for Python...
call :findpy
if defined PYEXE goto havepy
echo.
echo Python 3.10 to 3.15 (64-bit) is needed and was not found.
choice /c YN /m "Install Python 3.13 now, just for you (about 30 MB, no admin)?"
if errorlevel 2 goto manualpy
where winget >nul 2>&1 || goto pydirect
echo Installing Python with Windows' installer (winget), one or two minutes...
call :run winget install -e --id Python.Python.3.13 --scope user --source winget --silent --disable-interactivity --accept-package-agreements --accept-source-agreements --custom "Include_launcher=0 InstallLauncherAllUsers=0 Include_test=0"
if "%MTO_DRYRUN%"=="1" winget show -e --id Python.Python.3.13 --source winget --disable-interactivity --accept-source-agreements
call :findpy
if defined PYEXE goto havepy

:pydirect
echo.
echo Downloading Python 3.13 from python.org instead...
set "PYFILE=%HOME_DIR%\python-3.13-setup.exe"
set "PYURL=https://www.python.org/ftp/python/3.13.17/python-3.13.17-amd64.exe"
set "PYHASH=5da012101ba2e17113a9a1cd901e9ce1441086f2b7ecb5de06ec94163899a190"
call :run "%CURL%" --fail --silent --show-error --location --proto =https --proto-redir =https --tlsv1.2 --max-time 600 -o "%PYFILE%" "%PYURL%"
if errorlevel 1 goto manualpy
if "%MTO_DRYRUN%"=="1" echo DRYRUN: certutil -hashfile "%PYFILE%" SHA256, one line must equal %PYHASH%
if "%MTO_DRYRUN%"=="1" goto pyinstall
certutil -hashfile "%PYFILE%" SHA256 | findstr /i /x /c:"%PYHASH%" >nul || goto pybad
:pyinstall
echo Installing Python just for you, one or two minutes...
call :run "%PYFILE%" /quiet InstallAllUsers=0 Include_launcher=0 InstallLauncherAllUsers=0 PrependPath=1 Include_test=0
del "%PYFILE%" >nul 2>&1
call :findpy
if defined PYEXE goto havepy
goto manualpy

:pybad
del "%PYFILE%" >nul 2>&1
echo The Python download did not match its fingerprint, so it was deleted.
goto manualpy

:havepy
echo Using %PYEXE%

rem ---- 3. Download the helper and check every file ----
echo Downloading the helper...
set "NEW=%APP%\.new"
rmdir /s /q "%NEW%" >nul 2>&1
mkdir "%NEW%"
set "DLFAIL="
set "MISMATCH="
set "NETFAIL="
for %%F in (caption_overlay.py overlay_protocol.py startup_link.py requirements.txt) do if not defined DLFAIL call :fetch %%F
if defined DLFAIL goto dlfail
for %%F in (caption_overlay.py overlay_protocol.py startup_link.py requirements.txt) do move /y "%NEW%\%%F" "%APP%\%%F" >nul || set "DLFAIL=1"
rmdir /s /q "%NEW%" >nul 2>&1
if defined DLFAIL goto movefail

rem ---- 4. Its own Python environment and packages ----
"%VPY%" -I -c "%PYCHECK%" >nul 2>&1 && "%VPY%" -I -c "%NOSTORE%" >nul 2>&1 && goto venvok
call :isrunning && goto quitfirst
echo Setting up its own Python folder (one time)...
del "%HOME_DIR%\installed-requirements.txt" >nul 2>&1
"%PYEXE%" -m venv --clear "%VENV%" || goto venvfail
:venvok
fc /b "%APP%\requirements.txt" "%HOME_DIR%\installed-requirements.txt" >nul 2>&1 && goto packagesok
call :isrunning && goto quitfirst
"%CURL%" --fail --silent --show-error --max-time 20 -o NUL https://pypi.org/simple/pyside6-essentials/ || goto netpypi
echo Installing PySide6 and websockets, about 85 MB, 1 to 3 minutes...
"%VPY%" -m pip install --disable-pip-version-check --no-input --only-binary :all: --require-hashes -r "%APP%\requirements.txt" || goto pipfail
copy /y "%APP%\requirements.txt" "%HOME_DIR%\installed-requirements.txt" >nul
:packagesok

rem ---- 5. Check, then start without a console window ----
"%VPY%" -I -B "%APP%\caption_overlay.py" --check || goto checkfail
call :isrunning && goto already
start "" "%VENV%\Scripts\pythonw.exe" -I -B "%APP%\caption_overlay.py"
echo.
echo Done. Go back to Chrome: the setup guide will tick by itself.
goto ok

:already
echo.
echo The files are updated, but an overlay is already running.
echo To load this version: right-click its icon near the clock, choose Quit,
echo then run this setup again.
:ok
timeout /t 15 2>nul
exit /b 0

rem ---- What went wrong ----
:tooold
echo This Windows is too old for the setup. Use the Chrome pop-out captions instead.
goto fail
:nofolder
echo Could not create "%APP%".
goto fail
:manualpy
call :run start "" https://www.python.org/downloads/windows/
echo.
echo Please install Python yourself:
echo   1. On the page that opened, download "Windows installer (64-bit)" for 3.13.
echo   2. On the first screen tick "Add python.exe to PATH", then click "Install Now".
echo      No admin is needed. If it asks for admin, click "Customize", untick
echo      "py launcher for all users", and install.
echo   3. Double-click this setup file again.
goto fail
:dlfail
rmdir /s /q "%NEW%" >nul 2>&1
echo.
if defined MISMATCH goto mismatch
if defined NETFAIL goto netsite
:mismatch
echo The download didn't match. The site may be mid-update: wait 10 minutes and run this again.
echo Nothing that was already installed has been changed.
goto fail
:netsite
echo Couldn't reach peupluvieux.github.io.
goto proxyhelp
:netpypi
echo.
echo Couldn't reach pypi.org.
goto proxyhelp
:pipfail
echo.
echo The package install failed. pip's own messages are above.
:proxyhelp
echo If your company network needs a proxy, type this in a Command Prompt window:
echo    set HTTPS_PROXY=http://your-proxy:port
echo then drag this setup file into that window and press Enter.
echo The Chrome pop-out captions still work without this.
goto fail
:movefail
echo Could not save the helper files in "%APP%". Close the overlay and run this again.
goto fail
:venvfail
echo Could not create "%VENV%".
goto fail
:quitfirst
echo.
echo An overlay is running and this update needs to change its files.
echo Right-click its icon near the clock, choose Quit, then run this setup again.
goto fail
:checkfail
del "%HOME_DIR%\installed-requirements.txt" >nul 2>&1
echo.
echo The helper could not start (see above). Run this setup again to reinstall its packages.
goto fail
:fail
echo.
pause
exit /b 1

rem ==== helpers ====
rem Sets PYEXE to the first usable Python: the py launcher, the registry, then PATH.
:findpy
set "PYEXE="
if /i "%MTO_PY_SEARCH%"=="none" exit /b 1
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

rem Downloads one file from the first base whose bytes match the baked fingerprint.
:fetch
set "WANT="
call set "WANT=%%H_%~1%%"
set "SHORT=%WANT:~0,12%"
call :get "%BASE1%%~1?h=%SHORT%" "%NEW%\%~1" && exit /b 0
call :get "%BASE2%%~1?h=%SHORT%" "%NEW%\%~1" && exit /b 0
set "DLFAIL=1"
exit /b 1

:get
"%CURL%" --fail --silent --show-error --location --proto %PROTO% --proto-redir %PROTO% --tlsv1.2 --max-time 60 -o "%~2" "%~1"
set "CE=%errorlevel%"
if not "%CE%"=="0" goto getfailed
"%PYEXE%" -I -c "import hashlib,sys;sys.exit(hashlib.sha256(open(sys.argv[1],'rb').read()).hexdigest()!=sys.argv[2])" "%~2" %WANT%
if not errorlevel 1 exit /b 0
set "MISMATCH=1"
exit /b 1
:getfailed
for %%c in (5 6 7 28 35 56 60) do if "%CE%"=="%%c" set "NETFAIL=1"
if not "%CE%"=="5" if not "%CE%"=="6" if not "%CE%"=="7" if not "%CE%"=="28" if not "%CE%"=="35" if not "%CE%"=="56" if not "%CE%"=="60" set "MISMATCH=1"
exit /b 1

:isrunning
netstat -ano -p tcp | findstr /r /c:"127\.0\.0\.1:8767  *0\.0\.0\.0:0 " >nul
exit /b

rem Runs a command; with the test switch MTO_DRYRUN=1 it is only printed.
:run
if "%MTO_DRYRUN%"=="1" goto runecho
%*
exit /b
:runecho
echo DRYRUN: %*
exit /b 0
