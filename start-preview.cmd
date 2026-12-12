@echo off
cd /d "%~dp0"
start "EduRecruitment preview server" /min "C:\Program Files\nodejs\node.exe" preview-server.cjs
timeout /t 2 /nobreak >nul
start "" "http://localhost:8899/index.html"
