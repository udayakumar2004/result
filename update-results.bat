@echo off
setlocal
cd /d "%~dp0"

where node >nul 2>nul
if errorlevel 1 (
  echo Node.js is required to refresh results\index.json on this computer.
  echo The website itself does not need Node.js when it is hosted.
  echo.
  pause
  exit /b 1
)

node tools\update-results.mjs
if errorlevel 1 (
  echo.
  echo Could not refresh results\index.json. See the message above.
  echo.
  pause
  exit /b 1
)

echo.
echo Done. Upload the project folder, including results\index.json.
echo.
pause
