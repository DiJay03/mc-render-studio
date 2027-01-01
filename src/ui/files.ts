import { create } from 'zustand';
import type { Doc } from '../core/doc';
import { newId } from '../core/nodes';
import { parseProject, serialize } from '../core/project';
import { activate, activeTab, addFresh, addTab, docOf, dropTab, isDirty, markSaved, useTabs, type FileRef } from '../core/tabs';
import { stage } from '../render/stage';
import { forgetRecent, setThumb, touchRecent, useRecent, type Recent } from './recent';

/** Chrome und Edge können direkt in die gewählte Datei speichern, andere Browser laden sie herunter. */
interface FileHandle { name: string; kind: string; getFile(): Promise<File>; isSameEntry(h: FileHandle): Promise<boolean>; requestPermission?(o: object): Promise<string>; createWritable(): Promise<{ write(s: string): Promise<void>; close(): Promise<void> }> }
const picker = window as unknown as {
  showSaveFilePicker?: (o: object) => Promise<FileHandle>;
  showOpenFilePicker?: (o: object) => Promise<FileHandle[]>;
};
/** Das Windows-Programm arbeitet mit echten Pfaden (desktop/files.cjs). */
interface DiskFile { path: string; name: string; text: string }
interface Bridge {
  pick: () => Promise<DiskFile[]>; read: (path: string) => Promise<DiskFile | { error: string }>; dropped: (f: File) => Promise<DiskFile | { error: string }>;
  save: (path: string | null, name: string, text: string) => Promise<{ path: string; name: string } | { error: string } | null>;
  reveal: (path: string) => Promise<void>; waiting: () => Promise<DiskFile[]>; on: (f: (files: DiskFile[]) => void) => () => void;
}
const disk = (window as { desktop?: { files?: Bridge } }).desktop?.files;
const types = [{ description: 'MC Render Studio Projekt', accept: { 'application/json': ['.mcrs', '.json'] } }];
export const isProjectFile = (name: string) => /\.(mcrs|json)$/i.test(name);
/** Ohne Zugriff auf Dateien kann der Browser sich nicht merken, wo ein Projekt liegt. */
export const canRemember = !!disk || !!picker.showOpenFilePicker;

const aborted = (e: unknown) => e instanceof DOMException && e.name === 'AbortError';
const fail = (what: string, e: unknown) => { if (!aborted(e)) alert(`${what}\n\n${e instanceof Error ? e.message : String(e)}`); };
const NOT_OPENED = 'Das Projekt konnte nicht geöffnet werden.';
const refOf = (f: { path: string; name: string }): FileRef => ({ key: f.path, name: f.name, where: f.path });
/** Dieselbe Datei soll immer denselben Schlüssel haben, auch wenn der Browser ein neues Handle liefert. */
async function refOfHandle(handle: FileHandle): Promise<FileRef> {
  for (const r of [...useTabs.getState().tabs.map((t) => t.ref), ...useRecent.getState().list]) if (r?.handle && (await (r.handle as FileHandle).isSameEntry(handle).catch(() => false))) return { ...r, name: handle.name, handle };
  return { key: newId(), name: handle.name, where: '', handle };
}

export const newProject = () => { if (!stage.exporting) addFresh(); };

/** Öffnet den Inhalt einer Projektdatei in einem eigenen Tab. Ist sie schon offen, kommt dieser nach vorn. */
function openText(text: string, ref: FileRef | null) {
  const open = ref && useTabs.getState().tabs.find((t) => t.ref?.key === ref.key);
  if (open) activate(open.id);
  else addTab(parseProject(text), ref);
  if (!ref) return;
  touchRecent(ref);
  // Nach dem Öffnen ist die Szene erst nach einem Moment vollständig gezeichnet.
  const { active } = useTabs.getState();
  if (!useRecent.getState().list.find((e) => e.key === ref.key)?.thumb) setTimeout(() => { if (useTabs.getState().active === active) void stage.thumbnail().then((t) => { if (t && useTabs.getState().active === active) setThumb(ref.key, t); }, () => {}); }, 3000);
}
const openEach = async <T extends { name: string }>(files: T[], open: (f: T) => unknown) => { for (const f of files) try { await open(f); } catch (e) { fail(`„${f.name}“ konnte nicht geöffnet werden.`, e); } };
const openDisk = (files: DiskFile[]) => openEach(files, (f) => openText(f.text, refOf(f)));
const openHandle = async (h: FileHandle) => openText(await (await h.getFile()).text(), await refOfHandle(h));

export async function openProject() {
  if (stage.exporting) return;
  try {
    if (disk) await openDisk(await disk.pick());
    else if (picker.showOpenFilePicker) await openEach(await picker.showOpenFilePicker({ types, multiple: true }), openHandle);
    else {
      const input = Object.assign(document.createElement('input'), { type: 'file', accept: '.mcrs,.json,application/json', multiple: true });
      input.onchange = () => void openEach([...input.files!], async (f) => openText(await f.text(), null));
      input.click();
    }
  } catch (e) { fail(NOT_OPENED, e); }
}
/** Aufs Fenster gezogene Projektdatei. `handle` muss schon beim Loslassen angefordert sein. */
export async function openDropped(file: File, handle?: Promise<unknown> | null) {
  try {
    if (disk) { const f = await disk.dropped(file); if ('error' in f) openText(await file.text(), null); else openText(f.text, refOf(f)); return; }
    const h = (await handle?.catch(() => null)) as FileHandle | null | undefined;
    if (h?.kind === 'file') await openHandle(h);
    else openText(await file.text(), null);
  } catch (e) { fail(`„${file.name}“ konnte nicht geöffnet werden.`, e); }
}
export async function openRecent(r: Recent) {
  const open = useTabs.getState().tabs.find((t) => t.ref?.key === r.key);
  if (open) { activate(open.id); return touchRecent(r); }
  const lost = (why: string) => { if (confirm(`„${r.name}“ wurde nicht gefunden.\n\n${why} Vielleicht wurde die Datei verschoben, umbenannt oder gelöscht. Aus der Liste entfernen?`)) forgetRecent(r.key); };
  try {
    if (disk) { const f = await disk.read(r.key); if ('error' in f) lost(`${r.where}\n`); else openText(f.text, refOf(f)); return; }
    const h = r.handle as FileHandle;
    if (h.requestPermission && (await h.requestPermission({ mode: 'readwrite' })) !== 'granted') return;
    const text = await h.getFile().then((f) => f.text()).catch((e) => { if (e instanceof DOMException && e.name === 'NotFoundError') return null; throw e; });
    if (text === null) lost(''); else openText(text, r);
  } catch (e) { fail(NOT_OPENED, e); }
}
export const revealFile = disk && ((path: string) => void disk.reveal(path));

/** Ergibt false, wenn abgebrochen wurde oder es nicht geklappt hat. */
export async function saveProject(as = false, id = useTabs.getState().active): Promise<boolean> {
  const tab = useTabs.getState().tabs.find((t) => t.id === id);
  if (!tab || stage.exporting) return false;
  const doc = docOf(tab), suggestedName = `${doc.name.replace(/[\\/:*?"<>|]/g, '_')}.mcrs`;
  let ref = tab.ref;
  try {
    if (disk) {
      const saved = await disk.save(as ? null : ref?.key ?? null, suggestedName, serialize(doc));
      if (!saved) return false;
      if ('error' in saved) throw new Error(saved.error);
      ref = refOf(saved);
    } else if (picker.showSaveFilePicker) {
      if (as || !ref?.handle) ref = await refOfHandle(await picker.showSaveFilePicker({ suggestedName, types }));
      const out = await (ref.handle as FileHandle).createWritable();
      await out.write(serialize(doc));
      await out.close();
    } else {
      const url = URL.createObjectURL(new Blob([serialize(doc)], { type: 'application/json' }));
      Object.assign(document.createElement('a'), { href: url, download: suggestedName }).click();
      setTimeout(() => URL.revokeObjectURL(url), 10_000);
    }
  } catch (e) { fail('Das Projekt konnte nicht gespeichert werden.', e); return false; }
  // Wer über eine Datei speichert, die in einem anderen Tab offen ist, soll nicht aus beiden hineinschreiben.
  if (ref) useTabs.setState((s) => ({ tabs: s.tabs.map((t) => (t.id !== id && t.ref?.key === ref.key ? { ...t, ref: null } : t)) }));
  markSaved(id, doc, ref);
  if (ref) touchRecent(ref, activeTab().id === id ? await stage.thumbnail().catch(() => null) : null);
  return true;
}
export async function saveAll() {
  for (const t of useTabs.getState().tabs) if (isDirty(t) && !(await saveProject(false, t.id))) return;
}

/** Welcher Tab gerade fragt, ob er gespeichert werden soll. */
export const useClosing = create<{ id: string | null }>()(() => ({ id: null }));
export function closeTab(id = useTabs.getState().active) {
  const tab = useTabs.getState().tabs.find((t) => t.id === id);
  if (!tab || stage.exporting) return;
  if (!isDirty(tab)) return dropTab(id);
  activate(id);
  useClosing.setState({ id });
}

/** Lädt ein Projekt aus der automatischen Sicherung. Ist seine Datei schon offen, bleibt es ohne Datei. */
export function openAsUnsaved(doc: Doc, ref: FileRef | null) {
  addTab(doc, ref && !useTabs.getState().tabs.some((t) => t.ref?.key === ref.key) ? ref : null, false);
}

/** Doppelt angeklickte Projektdateien, im Windows-Programm. */
export function startFiles() {
  if (!disk) return;
  void disk.waiting().then(openDisk);
  disk.on((files) => void openDisk(files));
}
window.addEventListener('beforeunload', (e) => { if (useTabs.getState().tabs.some(isDirty)) e.preventDefault(); });
