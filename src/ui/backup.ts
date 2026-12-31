import { create } from 'zustand';
import type { Asset, Doc } from '../core/doc';
import { parseProject, serialize } from '../core/project';
import { useStore } from '../core/store';

/** Automatische Sicherung im Browser (IndexedDB). Jeder Tab hat seinen eigenen Eintrag. Er verschwindet,
 *  sobald in eine Datei gespeichert ist. Bleibt einer übrig, bietet der nächste Start ihn an. */
interface Entry { id: string; at: number; name: string; json: string }
const DELAY = 1000, MAX_DELAY = 5000, KEEP = 5;
const own = crypto.randomUUID();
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

/** Bilder ändern sich nie; jedes wird nur einmal geschrieben. */
const written = new Set<string>();

async function write(doc: Doc) {
  const light = { ...doc, assets: Object.fromEntries(Object.entries(doc.assets).map(([id, a]) => [id, { ...a, data: '' }])) };
  const at = Date.now(), fresh = Object.keys(doc.assets).filter((a) => !written.has(a));
  await change((projects, assets) => {
    projects.put({ id: own, at, name: doc.name, json: serialize(light) } satisfies Entry);
    for (const a of fresh) assets.put(doc.assets[a].data, `${own}/${a}`);
  });
  fresh.forEach((a) => written.add(a));
  return at;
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
    const { doc, savedDoc } = useStore.getState();
    try {
      if (doc !== savedDoc) useBackup.setState({ at: await write(doc), failed: false });
      else { await remove(own); written.clear(); useBackup.setState({ at: null, failed: false }); }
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
  // Offene Tabs halten eine Sperre auf ihren Eintrag; was niemand hält, ist liegen geblieben.
  const held = new Set((await navigator.locks.query()).held?.map((l) => l.name));
  const found = entries.filter((e) => e.id !== own && !held.has(lockName(e.id))).sort((a, b) => b.at - a.at);
  for (const e of found.splice(KEEP)) await remove(e.id);
  useBackup.setState({ found });
}

export function startBackup() {
  void navigator.locks.request(lockName(own), () => new Promise(() => {}));
  findLeftovers().catch((e) => { console.warn('Automatische Sicherung nicht verfügbar', e); useBackup.setState({ failed: true }); });
  useStore.subscribe((s, old) => { if (s.doc !== old.doc || s.savedDoc !== old.savedDoc) schedule(); });
  document.addEventListener('visibilitychange', () => { if (document.hidden && since) void flushBackup(); });
}

const forget = (id: string) => useBackup.setState((s) => ({ found: s.found.filter((e) => e.id !== id) }));

/** Lädt die Sicherung als ungespeichertes Projekt. Der alte Eintrag geht erst, wenn der neue geschrieben ist. */
export async function restoreBackup(entry: Entry, load: (doc: Doc) => void) {
  load(await read(entry));
  forget(entry.id);
  await flushBackup();
  if (!useBackup.getState().failed) await remove(entry.id);
}

export async function discardBackup(entry: Entry) {
  forget(entry.id);
  await remove(entry.id);
}
