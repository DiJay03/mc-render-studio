// Findet installierte Minecraft-Versionen. Die Oberfläche kann nur Dateien lesen, die hier gefunden wurden.
const { app, ipcMain, net } = require('electron');
const fs = require('node:fs');
const path = require('node:path');

const MIN = 8e6, MAX = 300e6;
/** Übliche Ordner der Launcher: dort liegt je Version ein Ordner mit einer JAR-Datei. */
function places() {
  const home = app.getPath('home'), data = app.getPath('appData');
  const launcher = process.env.MC_RENDER_STUDIO_MINECRAFT ? [process.env.MC_RENDER_STUDIO_MINECRAFT] : [
    path.join(data, '.minecraft'), path.join(home, '.minecraft'), path.join(data, 'minecraft'),
    path.join(home, 'curseforge', 'minecraft', 'Install'), path.join(data, 'ModrinthApp', 'meta'),
  ];
  return [...launcher.map((p) => path.join(p, 'versions')), ...['PrismLauncher', 'PolyMC', 'MultiMC'].map((n) => path.join(data, n, 'libraries', 'com', 'mojang', 'minecraft'))];
}
const numbers = (v) => (v.match(/\d+/g) ?? []).map(Number);
/** Fertige Versionen zuerst, darunter die neueste; Vorabversionen und Mod-Pakete danach. */
const release = (v) => /^\d+\.\d+(\.\d+)?$/.test(v);
const newer = (a, b) => {
  if (release(a.version) !== release(b.version)) return release(a.version) ? -1 : 1;
  const [x, y] = [numbers(a.version), numbers(b.version)];
  for (let i = 0; i < 4; i++) if ((x[i] ?? 0) !== (y[i] ?? 0)) return (y[i] ?? 0) - (x[i] ?? 0);
  return b.at - a.at;
};

let found = [];
function search() {
  found = [];
  for (const place of places()) {
    let dirs = [];
    try { dirs = fs.readdirSync(place, { withFileTypes: true }).filter((d) => d.isDirectory()); } catch { continue; }
    for (const d of dirs) for (const name of [`${d.name}.jar`, `minecraft-${d.name}-client.jar`]) {
      const file = path.join(place, d.name, name);
      try { const s = fs.statSync(file); if (s.isFile() && s.size > MIN && s.size < MAX) found.push({ version: d.name.slice(0, 40), place: path.dirname(path.dirname(file)), at: s.mtimeMs, file }); } catch { /* ohne JAR, etwa bei Forge */ }
    }
  }
  const seen = new Set();
  found = found.sort(newer).filter((f) => !seen.has(f.version) && seen.add(f.version)).slice(0, 60);
  return found.map(({ file, ...f }, id) => ({ id, ...f }));
}
ipcMain.handle('game-list', () => search());
ipcMain.handle('game-read', async (_, id) => { const f = Number.isInteger(id) ? found[id] : null; try { return f ? await fs.promises.readFile(f.file) : null; } catch { return null; } });

/** Skin eines Spielerkopfes von Mojang. Übertragen wird nur die Kennung des Bildes. */
ipcMain.handle('game-skin', async (_, id) => {
  if (typeof id !== 'string' || !/^[0-9a-f]{32,80}$/.test(id)) return null;
  try {
    const r = await net.fetch(`https://textures.minecraft.net/texture/${id}`, { signal: AbortSignal.timeout(10000), credentials: 'omit' });
    const bytes = r.ok ? Buffer.from(await r.arrayBuffer()) : null;
    return bytes && bytes.length < 200000 && bytes.readUInt32BE(0) === 0x89504e47 ? bytes : null;
  } catch { return null; }
});
