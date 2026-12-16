@echo off
setlocal EnableExtensions
chcp 65001 >nul
cd /d "%~dp0"

echo ==================================================
echo   QC/QA Issue Tracker - Temporary Web Launcher
echo ==================================================
echo.

where node >nul 2>&1
if errorlevel 1 (
  echo [ERROR] Node.js not found. Please install Node.js 22.5+ first.
  pause
  exit /b 1
)

if not exist "node_modules" (
  echo Installing dependencies...
  call npm install || goto :fail
)

if not exist "backend\.env" if exist "backend\.env.example" (
  copy /y "backend\.env.example" "backend\.env" >nul
)

set "PORT=4000"
if exist "backend\.env" (
  for /f "usebackq eol=# tokens=1,* delims==" %%A in ("backend\.env") do (
    if /i "%%~A"=="PORT" for /f "tokens=1" %%P in ("%%~B") do set "PORT=%%P"
  )
)

node -e "const fs=require('fs'),p='frontend/dist/index.html';if(!fs.existsSync(p))process.exit(1);const dt=fs.statSync(p).mtimeMs;const walk=d=>fs.readdirSync(d,{withFileTypes:true}).some(e=>e.isDirectory()?walk(d+'/'+e.name):fs.statSync(d+'/'+e.name).mtimeMs>dt);if(fs.statSync('frontend/index.html').mtimeMs>dt||walk('frontend/src'))process.exit(1);"
if errorlevel 1 (
  echo Building frontend...
  call npm run build || goto :fail
)

node -e "fetch('http://localhost:%PORT%/api/health').then(r=>process.exit(r.ok?0:1)).catch(()=>process.exit(1))" >nul 2>&1
if not errorlevel 1 (
  echo Server is already running at http://localhost:%PORT%
  echo Opening browser...
  start "" "http://localhost:%PORT%"
  echo.
  pause
  exit /b 0
)

echo URL: http://localhost:%PORT%
echo.
echo Demo accounts (Employee ID / Password):
echo   Developer  : DEV001  / Dev@12345
echo   Admin      : ADM001  / Admin@12345
echo   Supervisor : SUP001  / Super@12345
echo   Staff      : EMP001  / Staff@12345
echo.
echo Starting server and opening browser...
echo (Close this window or press Ctrl+C to stop the temporary server)
echo.

start "" /b node -e "const u='http://localhost:%PORT%',{execFile}=require('child_process');(async()=>{for(let i=0;i<60;i++){try{const r=await fetch(u+'/api/health');if(r.ok){execFile('cmd',['/c','start','',u]);return}}catch{}await new Promise(r=>setTimeout(r,500))}})()"

node backend\src\server.js
if errorlevel 1 goto :fail
exit /b 0

:fail
echo.
echo [ERROR] Failed to start the web server.
pause
exit /b 1
