@echo off
cd /d "%~dp0"
set "PATH=%~dp0;%PATH%"
where ffmpeg.exe >nul || (echo Install FFmpeg or put ffmpeg.exe here. & pause & exit /b 1)
where node.exe >nul || (echo Install Node.js first. & pause & exit /b 1)
start "" "http://127.0.0.1:18444/"
node bridge.cjs
pause
