// Projektdateien mit echten Pfaden. Die Oberfläche darf nur Dateien lesen und schreiben, die hier jemand ausgewählt hat.
const { app, dialog, ipcMain, shell } = require('electron');
const fs = require('node:fs');
const path = require('node:path');

const PROJECT = /\.(mcrs|json)$/i, MAX_KNOWN = 300;
const filters = [{ name: 'MC Render Studio Projekt', extensions: ['mcrs', 'json'] }];

module.exports = (win) => {
  const list = path.join(app.getPath('userData'), 'projekte.json');
  let known = [];
  try { const v = JSON.parse(fs.readFileSync(list, 'utf8')); if (Array.isArray(v)) known = v.filter((p) => typeof p === 'string'); } catch { /* beim ersten Start gibt es keine */ }
  const allow = (file) => {
    known = [file, ...known.filter((p) => p !== file)].slice(0, MAX_KNOWN);
    try { fs.writeFileSync(list, JSON.stringify(known)); } catch { /* gilt dann nur bis zum Beenden */ }
  };
  const read = async (file) => ({ path: file, name: path.basename(file), text: await fs.promises.readFile(file, 'utf8') });
  const readAll = async (files) => {
    const out = [];
    for (const f of files) try { out.push(await read(f)); allow(f); } catch (e) { dialog.showMessageBoxSync(win(), { type: 'error', title: app.getName(), message: `„${path.basename(f)}“ konnte nicht gelesen werden.`, detail: String(e.message), buttons: ['OK'], noLink: true }); }
    return out;
  };
  /** Erst daneben schreiben, dann ersetzen: Ein Absturz mittendrin lässt das alte Projekt heil. */
  const write = async (file, text) => {
    const part = `${file}.${process.pid}.tmp`;
    try { await fs.promises.writeFile(part, text, 'utf8'); await fs.promises.rename(part, file); }
    catch (e) { await fs.promises.rm(part, { force: true }).catch(() => {}); throw e; }
  };

  ipcMain.handle('files-pick', async () => {
    const r = await dialog.showOpenDialog(win(), { title: 'Projekt öffnen', filters, properties: ['openFile', 'multiSelections'] });
    return r.canceled ? [] : readAll(r.filePaths);
  });
  ipcMain.handle('files-read', async (_, file) => {
    if (!known.includes(file)) return { error: 'Diese Datei bitte einmal über „Projekt öffnen“ wählen.' };
    try { const f = await read(file); allow(file); return f; } catch (e) { return { error: String(e.message) }; }
  });
  ipcMain.handle('files-dropped', async (_, file) => {
    if (typeof file !== 'string' || !path.isAbsolute(file) || !PROJECT.test(file)) return { error: 'Keine Projektdatei.' };
    try { const f = await read(file); allow(file); return f; } catch (e) { return { error: String(e.message) }; }
  });
  ipcMain.handle('files-save', async (_, file, name, text) => {
    try {
      let to = known.includes(file) ? file : null;
      if (!to) {
        const r = await dialog.showSaveDialog(win(), { title: 'Projekt speichern', defaultPath: known.length ? path.join(path.dirname(known[0]), path.basename(String(name))) : path.join(app.getPath('documents'), path.basename(String(name))), filters });
        if (r.canceled || !r.filePath) return null;
        to = PROJECT.test(r.filePath) ? r.filePath : `${r.filePath}.mcrs`;
      }
      await write(to, String(text));
      allow(to);
      return { path: to, name: path.basename(to) };
    } catch (e) { return { error: String(e.message) }; }
  });
  ipcMain.handle('files-reveal', (_, file) => { if (known.includes(file)) shell.showItemInFolder(file); });

  // Doppelklick auf eine Projektdatei: Windows übergibt den Pfad beim Start oder der schon laufenden Kopie.
  const named = (argv, cwd) => argv.filter((a) => !a.startsWith('-') && PROJECT.test(a)).map((a) => path.resolve(cwd, a)).filter((f) => fs.existsSync(f));
  let first = named(process.argv.slice(app.isPackaged ? 1 : 2), process.cwd());
  ipcMain.handle('files-waiting', () => { const files = first; first = []; return readAll(files); });
  return { opened: async (argv, cwd) => { const files = await readAll(named(argv.slice(1), cwd)); if (files.length) win()?.webContents.send('files-opened', files); } };
};
