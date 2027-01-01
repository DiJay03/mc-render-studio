// Windows-Programm: zeigt die gebaute Oberfläche in einem eigenen Fenster. Kein Server; ins Internet gehen nur die Suche nach Updates und Skins von Spielerköpfen aus Maps.
const { app, BrowserWindow, dialog, ipcMain, Menu, net, protocol, screen, shell } = require('electron');
const fs = require('node:fs');
const path = require('node:path');
const { pathToFileURL } = require('node:url');

const ROOT = path.join(__dirname, 'app'), START = 'app://studio/index.html', NAME = 'MC Render Studio';
let win = null, leaving = false, files = null;

// Eigene Adresse statt file://, damit Einstellungen und Sicherungen dauerhaft gespeichert werden.
protocol.registerSchemesAsPrivileged([{ scheme: 'app', privileges: { standard: true, secure: true, supportFetchAPI: true } }]);
app.commandLine.appendSwitch('force_high_performance_gpu');

const stateFile = (name) => path.join(app.getPath('userData'), `${name}.json`);
function lastWindow(name) {
  try {
    const s = JSON.parse(fs.readFileSync(stateFile(name), 'utf8'));
    // Nur übernehmen, wenn der Bildschirm noch da ist.
    const seen = [s.x, s.y, s.width, s.height].every(Number.isInteger) && screen.getAllDisplays().some(({ workArea: a }) => s.x < a.x + a.width - 100 && s.x + s.width > a.x + 100 && s.y >= a.y - 10 && s.y < a.y + a.height - 100);
    return seen ? s : null;
  } catch { return null; }
}

const remember = (w, name) => w.on('close', () => { try { fs.writeFileSync(stateFile(name), JSON.stringify({ ...w.getNormalBounds(), maximized: w.isMaximized() })); } catch { /* Nur Komfort */ } });
/** Das Kamerafenster kommt beim ersten Mal auf den zweiten Bildschirm, danach dorthin, wo es zuletzt war. */
function cameraBounds() {
  const last = lastWindow('kamera');
  if (last) return { x: last.x, y: last.y, width: last.width, height: last.height };
  const here = screen.getDisplayMatching(win.getBounds()), a = (screen.getAllDisplays().find((d) => d.id !== here.id) ?? here).workArea, other = a !== here.workArea;
  const width = Math.round(a.width * (other ? 0.8 : 0.4)), height = Math.round(a.height * (other ? 0.8 : 0.45));
  return { width, height, x: a.x + (other ? Math.round((a.width - width) / 2) : 40), y: a.y + (other ? Math.round((a.height - height) / 2) : 60) };
}
function open() {
  const last = lastWindow('fenster');
  win = new BrowserWindow({
    width: 1440, height: 900, ...(last && { x: last.x, y: last.y, width: last.width, height: last.height }), minWidth: 900, minHeight: 600,
    title: `${NAME} ${app.getVersion()}`, backgroundColor: '#21252b', show: false,
    webPreferences: { preload: path.join(__dirname, 'preload.cjs'), contextIsolation: true, sandbox: true, nodeIntegration: false, spellcheck: false, backgroundThrottling: false },
  });
  if (!last || last.maximized) win.maximize();
  win.once('ready-to-show', () => win.show());
  const web = win.webContents;
  // Ohne diese Frage ließe sich das Fenster mit ungespeicherten Änderungen gar nicht schließen.
  web.on('will-prevent-unload', (e) => {
    // Vor dem Neustart für ein Update hat die Oberfläche schon gefragt.
    if (leaving) return e.preventDefault();
    const leave = dialog.showMessageBoxSync(win, { type: 'warning', title: NAME, message: 'Es gibt ungespeicherte Änderungen.', detail: 'Beim Schließen gehen sie verloren.', buttons: ['Zurück zum Projekt', 'Ohne Speichern schließen'], defaultId: 0, cancelId: 0, noLink: true });
    if (leave === 1) e.preventDefault();
  });
  web.on('will-navigate', (e) => { if (!e.url.startsWith('app://studio/')) e.preventDefault(); });
  web.setWindowOpenHandler(({ url, frameName }) => {
    if (url === 'about:blank' && frameName === 'mcrs-kamera') return { action: 'allow', overrideBrowserWindowOptions: { ...cameraBounds(), minWidth: 240, minHeight: 160, title: 'Kamera', backgroundColor: '#17191d', autoHideMenuBar: true, webPreferences: { preload: undefined, backgroundThrottling: false } } };
    if (/^https:\/\//.test(url)) void shell.openExternal(url); return { action: 'deny' }; });
  web.on('did-create-window', (w, { frameName }) => {
    if (frameName !== 'mcrs-kamera') return;
    remember(w, 'kamera');
    w.webContents.setWindowOpenHandler(() => ({ action: 'deny' }));
    w.webContents.on('will-navigate', (e) => e.preventDefault());
    win.once('closed', () => { if (!w.isDestroyed()) w.destroy(); });
  });
  web.on('before-input-event', (e, key) => { if (key.type === 'keyDown' && key.key === 'F11') { win.setFullScreen(!win.isFullScreen()); e.preventDefault(); } });
  remember(win, 'fenster');
  win.on('closed', () => { win = null; });
  void win.loadURL(START);
}

if (!app.requestSingleInstanceLock()) app.quit();
else {
  app.on('second-instance', (_, argv, cwd) => { void files?.opened(argv, cwd); if (win) { if (win.isMinimized()) win.restore(); win.focus(); } });
  app.on('window-all-closed', () => app.quit());
  // Die Meldungen des Browsers nehmen Textfeldern unter Windows den Fokus, die des Systems nicht.
  ipcMain.on('message', (e, text, ask) => {
    const [message, ...rest] = text.split('\n\n');
    const answer = dialog.showMessageBoxSync(win, { type: ask ? 'question' : 'info', title: NAME, message, detail: rest.join('\n\n'), buttons: ask ? ['OK', 'Abbrechen'] : ['OK'], defaultId: 0, cancelId: ask ? 1 : 0, noLink: true });
    e.returnValue = ask ? answer === 0 : undefined;
  });
  void app.whenReady().then(() => {
    Menu.setApplicationMenu(null);
    protocol.handle('app', (request) => {
      const file = path.normalize(path.join(ROOT, decodeURIComponent(new URL(request.url).pathname)));
      if (!file.startsWith(ROOT + path.sep)) return new Response('', { status: 403 });
      return net.fetch(pathToFileURL(file).toString()).catch(() => new Response('', { status: 404 }));
    });
    files = require('./files.cjs')(() => win);
    require('./game.cjs');
    require('./worlds.cjs');
    open();
    require('./updates.cjs')(() => win, () => { leaving = true; });
  });
}
