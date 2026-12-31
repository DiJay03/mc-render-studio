// Aktualisierung aus dem Programm heraus: suchen, laden, installieren. Quelle ist eine GitHub-Seite oder ein eigener Ordner im Netz.
const { app, ipcMain } = require('electron');
const { NsisUpdater } = require('electron-updater');
const fs = require('node:fs');
const path = require('node:path');

const file = () => path.join(app.getPath('userData'), 'updates.json');
const feedOf = (source) => {
  const repo = source.replace(/^https:\/\/github\.com\//i, '').replace(/\.git$|\/$/g, '').match(/^([\w.-]+)\/([\w.-]+)$/);
  if (repo) return { provider: 'github', owner: repo[1], repo: repo[2] };
  try {
    const url = new URL(source), local = ['localhost', '127.0.0.1'].includes(url.hostname);
    // Verschlüsselt, damit unterwegs niemand ein anderes Programm unterschieben kann.
    if (url.protocol === 'https:' || (local && url.protocol === 'http:')) return { provider: 'generic', url: source };
  } catch { /* keine Adresse */ }
  return null;
};
const reason = (e) => {
  const text = String(e?.message ?? e);
  if (/ERR_INTERNET|ENOTFOUND|ERR_NAME|ERR_NETWORK|ERR_CONNECTION|ECONN|ETIMEDOUT|TIMED_OUT/.test(text)) return 'Die Update-Quelle ist gerade nicht erreichbar. Prüfe die Internetverbindung.';
  if (/404|No published versions|latest\.yml|Unable to find latest/.test(text)) return 'Unter dieser Quelle liegt noch keine Version. Stimmt der Name, und ist das Projekt öffentlich?';
  if (/sha512|checksum/i.test(text)) return 'Die geladene Datei ist beschädigt. Bitte noch einmal versuchen.';
  return `Das Update hat nicht geklappt: ${text.split('\n')[0].slice(0, 200)}`;
};

/** `window` liefert das Hauptfenster, `leaving` wird vor dem Neustart gerufen. */
module.exports = function updates(window, leaving) {
  const updater = new NsisUpdater();
  updater.autoDownload = false;
  updater.allowDowngrade = false;
  updater.logger = null;
  if (!app.isPackaged) { updater.forceDevUpdateConfig = true; updater.updateConfigPath = path.join(__dirname, 'dev-app-update.yml'); }
  let state = { version: app.getVersion(), source: require('./package.json').updateSource ?? '', phase: 'idle' };
  try { const s = JSON.parse(fs.readFileSync(file(), 'utf8')).source; if (typeof s === 'string') state.source = s; } catch { /* noch keine eigene Quelle */ }
  const set = (change) => { state = { ...state, ...change }; window()?.webContents.send('update-state', state); };
  const aim = () => { const feed = feedOf(state.source); if (feed) updater.setFeedURL(feed); return !!feed; };
  const check = async () => {
    if (!aim() || ['checking', 'loading', 'ready'].includes(state.phase)) return;
    set({ phase: 'checking', error: undefined });
    await updater.checkForUpdates().catch((e) => set({ phase: 'error', error: reason(e) }));
  };
  const notesOf = (n) => (Array.isArray(n) ? n.map((x) => x.note).join('\n') : n ?? '').replace(/<[^>]*>/g, '').trim().slice(0, 4000);
  updater.on('update-available', (i) => set({ phase: 'available', next: i.version, notes: notesOf(i.releaseNotes) }));
  updater.on('update-not-available', () => set({ phase: 'current', next: undefined, notes: undefined }));
  updater.on('download-progress', (p) => set({ percent: p.percent }));
  updater.on('update-downloaded', () => set({ phase: 'ready' }));
  updater.on('error', (e) => set({ phase: 'error', error: reason(e) }));

  ipcMain.handle('update-get', () => state);
  ipcMain.handle('update-check', check);
  ipcMain.handle('update-load', async () => {
    if (state.phase !== 'available') return;
    set({ phase: 'loading', percent: 0 });
    await updater.downloadUpdate().catch((e) => set({ phase: 'error', error: reason(e) }));
  });
  ipcMain.handle('update-install', () => { if (state.phase === 'ready') { leaving(); updater.quitAndInstall(true, true); } });
  ipcMain.handle('update-source', async (_, text) => {
    const source = String(text).trim();
    if (source && !feedOf(source)) return 'Bitte „name/projekt“ von GitHub oder eine Adresse mit https:// eintragen.';
    if (['loading', 'ready'].includes(state.phase)) return 'Es wird gerade ein Update geladen. Bitte erst abschließen.';
    try { fs.writeFileSync(file(), JSON.stringify({ source })); } catch { return 'Die Quelle ließ sich nicht speichern.'; }
    set({ source, phase: 'idle', next: undefined, notes: undefined, error: undefined });
    void check();
    return null;
  });
  // Beim Start und danach alle vier Stunden, damit auch ein lange offenes Programm davon erfährt.
  setTimeout(check, 4000);
  setInterval(() => { if (state.phase !== 'available') void check(); }, 4 * 3600_000);
};
