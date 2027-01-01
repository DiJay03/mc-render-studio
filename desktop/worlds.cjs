// Findet Minecraft-Welten. Die Oberfläche kann nur lesen, und nur Dateien aus Welten, die hier gefunden oder vom Nutzer gewählt wurden.
const { app, BrowserWindow, dialog, ipcMain } = require('electron');
const fs = require('node:fs');
const path = require('node:path');

const MAX_FILE = 1e9, MAX_FILES = 200000;
const WANTED = /^(level\.dat|(.+\/)?(region|entities)\/(r\.-?\d+\.-?\d+\.mca|c\.-?\d+\.-?\d+\.mcc)|(playerdata|players\/data)\/[0-9a-f-]+\.dat|datapacks\/([^/]+\.zip|[^/]+\/data\/[^/]+\/worldgen\/biome\/.+\.json))$/;
const folders = (dir) => { try { return fs.readdirSync(dir, { withFileTypes: true }).filter((d) => d.isDirectory()).map((d) => path.join(dir, d.name)); } catch { return []; } };
const isWorld = (dir) => fs.existsSync(path.join(dir, 'level.dat'));

/** Ordner „saves“ der üblichen Launcher, auch von deren einzelnen Instanzen. */
function saves() {
  if (process.env.MC_RENDER_STUDIO_MINECRAFT) return [path.join(process.env.MC_RENDER_STUDIO_MINECRAFT, 'saves')];
  const home = app.getPath('home'), data = app.getPath('appData');
  const games = [path.join(data, '.minecraft'), path.join(home, '.minecraft'), path.join(data, 'minecraft')];
  for (const dir of [path.join(home, 'curseforge', 'minecraft', 'Instances'), path.join(data, 'ModrinthApp', 'profiles')]) games.push(...folders(dir));
  for (const name of ['PrismLauncher', 'PolyMC', 'MultiMC']) for (const dir of folders(path.join(data, name, 'instances'))) games.push(path.join(dir, '.minecraft'), path.join(dir, 'minecraft'));
  return games.map((g) => path.join(g, 'saves'));
}

const known = [];
function entry(dir) {
  let id = known.findIndex((w) => w.dir === dir);
  if (id < 0) id = known.push({ dir, files: null }) - 1;
  let at = 0;
  try { at = fs.statSync(path.join(dir, 'level.dat')).mtimeMs; } catch { /* Zeit ist nur für die Reihenfolge */ }
  return { id, name: path.basename(dir), place: path.dirname(dir), at };
}
ipcMain.handle('world-list', () => saves().flatMap(folders).filter(isWorld).map(entry).sort((a, b) => b.at - a.at).slice(0, 200));
ipcMain.handle('world-pick', async (e) => {
  const win = BrowserWindow.fromWebContents(e.sender);
  const dir = process.env.MC_RENDER_STUDIO_PICK_WORLD || (await dialog.showOpenDialog(win, { title: 'Weltordner wählen', properties: ['openDirectory'] })).filePaths[0];
  if (!dir) return null;
  // Auch der Ordner „saves“ oder ein Serverordner darf es sein.
  return (isWorld(dir) ? [dir] : folders(dir).filter(isWorld)).map(entry);
});
ipcMain.handle('world-files', async (_, id) => {
  const w = Number.isInteger(id) ? known[id] : null;
  if (!w) return null;
  w.files = new Map();
  const walk = async (dir, rel, depth) => {
    for (const d of await fs.promises.readdir(dir, { withFileTypes: true }).catch(() => [])) {
      const name = rel + d.name;
      if (d.isDirectory() && depth < 9) await walk(path.join(dir, d.name), `${name}/`, depth + 1);
      else if (d.isFile() && WANTED.test(name) && w.files.size < MAX_FILES) { const s = await fs.promises.stat(path.join(dir, d.name)).catch(() => null); if (s) w.files.set(name, s.size); }
    }
  };
  await walk(w.dir, '', 0);
  return [...w.files];
});
ipcMain.handle('world-read', async (_, id, name) => {
  const w = Number.isInteger(id) ? known[id] : null;
  if (!w?.files?.has(name) || w.files.get(name) > MAX_FILE) return null;
  try { return await fs.promises.readFile(path.join(w.dir, name)); } catch { return null; }
});
