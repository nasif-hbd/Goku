@echo off
rem Puts holy-glow-up.apk on the phone that is plugged into this PC. It uses adb, Google's own tool for that, and fetches
rem it from Google the first time. Android asks no registration of an app that comes this way.
setlocal
title Holy Glow Up
cd /d "%~dp0"
set "APK=%~dp0holy-glow-up.apk"
set "TOOLS=%LOCALAPPDATA%\holy-glow-up-tools"
set "ADB=%TOOLS%\platform-tools\adb.exe"

if not exist "%APK%" (
  echo The app isn't beside this file. Right-click the zip, choose "Extract All",
  echo and start install-on-phone in the folder that opens.
  goto end
)

if exist "%ADB%" goto ready
echo Getting Google's tool for this. It is about 8 MB...
if not exist "%TOOLS%" mkdir "%TOOLS%"
curl.exe -fsSL -o "%TOOLS%\tools.zip" https://dl.google.com/android/repository/platform-tools-latest-windows.zip
if errorlevel 1 goto nointernet
tar.exe -xf "%TOOLS%\tools.zip" -C "%TOOLS%"
if not exist "%ADB%" goto nointernet
del "%TOOLS%\tools.zip"

:ready
echo.
echo 1. On the phone: Settings, About phone. Tap "Build number" 7 times.
echo 2. Settings, System, Developer options: switch on "USB debugging".
echo    If there is "Install via USB" as well, switch that on too.
echo 3. Plug the phone into this PC and unlock it.
echo 4. The phone asks "Allow USB debugging?". Tap Allow.
echo.
echo Waiting for the phone. This goes on by itself...
"%ADB%" start-server >nul 2>&1
"%ADB%" wait-for-usb-device
echo.
echo The phone is there. Putting the app on it. If the phone asks, tap Install.
"%ADB%" install -r "%APK%"
if errorlevel 1 goto failed
echo.
echo Done. Holy Glow Up is on the phone.
echo You can switch "USB debugging" off again.
goto stop

:failed
echo.
echo It didn't work. The line above that says "Failure" or "failed" gives the reason.
echo Take a picture of this window.

:stop
"%ADB%" kill-server >nul 2>&1
goto end

:nointernet
echo Google's tool couldn't be fetched. Check the internet connection and start this again.

:end
echo.
pause
