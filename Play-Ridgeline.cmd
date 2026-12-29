@echo off
setlocal
rem A separate Chrome process can request the faster GPU even when Chrome is open.
for %%C in (
  "%ProgramFiles%\Google\Chrome\Application\chrome.exe"
  "%ProgramFiles(x86)%\Google\Chrome\Application\chrome.exe"
  "%LocalAppData%\Google\Chrome\Application\chrome.exe"
) do (
  if exist "%%~C" (
    start "" "%%~C" --force-high-performance-gpu --user-data-dir="%LocalAppData%\Ridgeline\Chrome" --no-first-run --no-default-browser-check --app="http://127.0.0.1:3080/"
    exit /b 0
  )
)
echo Google Chrome sa nenasiel. Otvaram hru v predvolenom prehliadaci.
start "" "http://127.0.0.1:3080/"
