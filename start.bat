@echo off
cd /d "%~dp0"
where npm >nul 2>nul || (echo Node.js fehlt. Bitte die LTS-Version von https://nodejs.org installieren. & pause & exit /b 1)
node -e "const v=process.versions.node.split('.');process.exit(v[0]*100+ +v[1]<2212?1:0)" || (echo Node.js ist zu alt, benoetigt wird 22.12 oder neuer. Bitte von https://nodejs.org aktualisieren. & pause & exit /b 1)
if not exist node_modules\.package-lock.json (call npm ci || (pause & exit /b 1))
call npm start || echo Falls das Programm schon laeuft: im Browser http://localhost:5173 oeffnen.
pause
