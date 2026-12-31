#!/bin/sh
cd "$(dirname "$0")" || exit 1
command -v npm >/dev/null || { echo "Node.js fehlt. Bitte die LTS-Version von https://nodejs.org installieren."; exit 1; }
node -e "const v=process.versions.node.split('.');process.exit(v[0]*100+ +v[1]<2212?1:0)" || { echo "Node.js ist zu alt, benötigt wird 22.12 oder neuer. Bitte von https://nodejs.org aktualisieren."; exit 1; }
[ -f node_modules/.package-lock.json ] || npm ci || exit 1
npm start || echo "Falls das Programm schon läuft: im Browser http://localhost:5173 öffnen."
