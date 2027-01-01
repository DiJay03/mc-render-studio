import { create } from 'zustand';
import type { Asset, Doc } from '../core/doc';
import { parseProject, serialize } from '../core/project';
import { useStore } from '../core/store';
import { docOf, isDirty, useTabs, type FileRef, type Tab } from '../core/tabs';

/** Automatische Sicherung im Browser (IndexedDB). Jedes offene Projekt hat seinen eigenen Eintrag. Er verschwindet,
 *  sobald in eine Datei gespeichert ist. Bleibt einer übrig, bietet der nächste Start ihn an. */
interface Entry { id: string; at: number; name: string; json: string; ref?: FileRef | null }
const DELAY = 1000, MAX_DELAY = 5000, KEEP = 20;
const lockName = (id: string) => `mc-render-studio.${id}`;

interface BackupState { found: Entry[]; at: number | null; failed: boolean }
export const useBackup = create<BackupState>()(() => ({ found: [], at: null, failed: false }));

const wait = <T,>(r: IDBRequest<T>) => new Promise<T>((resolve, reject) => { r.onsuccess = () => resolve(r.result); r.onerror = () => reject(r.error); });
let opened: Promise<IDBDatabase> | null = null;
const db = () => (opened ??= (() => {
  const r = indexedDB.open('mc-render-studio', 1);
  r.onupgradeneeded = () => { r.result.createObjectStore('projects', { keyPath: 'id' }); r.result.createObjectStore('assets'); };
  return wait(r);
})());

async function change(fn: (projects: IDBObjectStore, assets: IDBObjectStore) => void) {
  const t = (await db()).transaction(['projects', 'assets'], 'readwrite');
  const done = new Promise<void>((resolve, reject) => { t.oncomplete = () => resolve(); t.onerror = t.onabort = () => reject(t.error); });
  fn(t.objectStore('projects'), t.objectStore('assets'));
  return done;
}
const assetsOf = (id: string) => IDBKeyRange.bound(`${id}/`, `${id}/\uffff`);
const remove = (id: string) => change((projects, assets) => { projects.delete(id); assets.delete(assetsOf(id)); });

/** Was von jedem Tab schon gesichert ist. Bilder ändern sich nie; jedes wird nur einmal geschrieben. */
interface Written { doc: Doc | null; ref: FileRef | null; assets: Set<string>; release: () => void }
const written = new Map<string, Written>();

async function write(tab: Tab, doc: Doc) {
  let w = written.get(tab.id);
  // Die Sperre zeigt anderen Fenstern, dass dieses Projekt noch offen ist.
  if (!w) { let release = () => {}; void navigator.locks.request(lockName(tab.id), () => new Promise<void>((r) => { release = r; })); written.set(tab.id, (w = { doc: null, ref: null, assets: new Set(), release: () => release() })); }
  if (w.doc === doc && w.ref === tab.ref) return;
  const light = { ...doc, assets: Object.fromEntries(Object.entries(doc.assets).map(([id, a]) => [id, { ...a, data: '' }])) };
  const fresh = Object.keys(doc.assets).filter((a) => !w.assets.has(a));
  await change((projects, assets) => {
    projects.put({ id: tab.id, at: Date.now(), name: doc.name, json: serialize(light), ref: tab.ref } satisfies Entry);
    for (const a of fresh) assets.put(doc.assets[a].data, `${tab.id}/${a}`);
  });
  fresh.forEach((a) => w.assets.add(a));
  Object.assign(w, { doc, ref: tab.ref });
}

async function read({ id, json }: Entry): Promise<Doc> {
  const raw = JSON.parse(json) as { assets: Record<string, Asset> };
  const store = (await db()).transaction('assets').objectStore('assets');
  await Promise.all(Object.keys(raw.assets).map(async (a) => { raw.assets[a].data = (await wait(store.get(`${id}/${a}`))) ?? ''; }));
  return parseProject(JSON.stringify(raw));
}

let timer = 0, since = 0;
/** Schreibvorgänge laufen nacheinander, sonst könnte ein alter Stand den neuen überholen. */
let queue: Promise<unknown> = Promise.resolve();

export function flushBackup(): Promise<unknown> {
  clearTimeout(timer);
  since = 0;
  return (queue = queue.then(async () => {
    const { tabs } = useTabs.getState(), dirty = tabs.filter(isDirty);
    try {
      for (const t of dirty) await write(t, docOf(t));
      for (const [id, w] of written) if (!dirty.some((t) => t.id === id)) { await remove(id); w.release(); written.delete(id); }
      useBackup.setState({ at: dirty.length ? Date.now() : null, failed: false });
    } catch (e) {
      console.warn('Automatische Sicherung fehlgeschlagen', e);
      useBackup.setState({ failed: true });
    }
  }));
}

function schedule() {
  const now = Date.now();
  since ||= now;
  clearTimeout(timer);
  timer = window.setTimeout(() => void flushBackup(), Math.max(0, Math.min(DELAY, since + MAX_DELAY - now)));
}

async function findLeftovers() {
  const entries = (await wait((await db()).transaction('projects').objectStore('projects').getAll())) as Entry[];
  // Offene Projekte halten eine Sperre auf ihren Eintrag; was niemand hält, ist liegen geblieben.
  const held = new Set((await navigator.locks.query()).held?.map((l) => l.name));
  const found = entries.filter((e) => !written.has(e.id) && !held.has(lockName(e.id))).sort((a, b) => b.at - a.at);
  for (const e of found.splice(KEEP)) await remove(e.id);
  useBackup.setState({ found });
}

export function startBackup() {
  findLeftovers().catch((e) => { console.warn('Automatische Sicherung nicht verfügbar', e); useBackup.setState({ failed: true }); });
  useStore.subscribe((s, old) => { if (s.doc !== old.doc || s.savedDoc !== old.savedDoc) schedule(); });
  useTabs.subscribe((s, old) => { if (s.tabs !== old.tabs) schedule(); });
  document.addEventListener('visibilitychange', () => { if (document.hidden && since) void flushBackup(); });
}

const forget = (id: string) => useBackup.setState((s) => ({ found: s.found.filter((e) => e.id !== id) }));

/** Lädt die Sicherung als ungespeichertes Projekt. Der alte Eintrag geht erst, wenn der neue geschrieben ist. */
export async function restoreBackup(entry: Entry, load: (doc: Doc, ref: FileRef | null) => void) {
  load(await read(entry), entry.ref ?? null);
  forget(entry.id);
  await flushBackup();
  if (!useBackup.getState().failed) await remove(entry.id);
}

export async function discardBackup(entry: Entry) {
  forget(entry.id);
  await remove(entry.id);
}
