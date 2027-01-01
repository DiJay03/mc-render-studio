import { create } from 'zustand';
import { useTabs, type FileRef } from '../core/tabs';

/** Zuletzt geöffnete Projekte für die Startseite. Gemerkt wird nur, wo die Datei liegt, dazu ein kleines Bild. */
export interface Recent extends FileRef { at: number; thumb: string }
const KEEP = 40;
export const useRecent = create<{ list: Recent[]; ready: boolean }>()(() => ({ list: [], ready: false }));

const wait = <T,>(r: IDBRequest<T>) => new Promise<T>((resolve, reject) => { r.onsuccess = () => resolve(r.result); r.onerror = () => reject(r.error); });
let opened: Promise<IDBDatabase> | null = null;
const store = async (mode: IDBTransactionMode) => (await (opened ??= (() => {
  const r = indexedDB.open('mc-render-studio-recent', 1);
  r.onupgradeneeded = () => { r.result.createObjectStore('files', { keyPath: 'key' }); };
  return wait(r);
})())).transaction('files', mode).objectStore('files');
const quiet = (p: Promise<unknown>) => void p.catch((e) => console.warn('Zuletzt geöffnete Projekte nicht verfügbar', e));

export function startRecent() {
  useTabs.setState({ home: true });
  quiet(store('readonly').then((s) => wait<Recent[]>(s.getAll())).then((all) => useRecent.setState((s) => ({ ready: true, list: [...s.list, ...all.filter((e) => !s.list.some((x) => x.key === e.key))].sort((a, b) => b.at - a.at) }))).catch((e) => { useRecent.setState({ ready: true }); throw e; }));
}
/** Rückt ein Projekt nach vorn. Ohne neues Bild bleibt das alte. */
export function touchRecent(ref: FileRef, thumb?: string | null) {
  const old = useRecent.getState().list, entry: Recent = { ...ref, at: Date.now(), thumb: thumb || old.find((e) => e.key === ref.key)?.thumb || '' };
  const list = [entry, ...old.filter((e) => e.key !== ref.key)];
  useRecent.setState({ list: list.slice(0, KEEP) });
  quiet(store('readwrite').then((s) => { s.put(entry); for (const e of list.slice(KEEP)) s.delete(e.key); }));
}
export function setThumb(key: string, thumb: string) {
  const entry = useRecent.getState().list.find((e) => e.key === key);
  if (!entry) return;
  useRecent.setState((s) => ({ list: s.list.map((e) => (e.key === key ? { ...e, thumb } : e)) }));
  quiet(store('readwrite').then((s) => s.put({ ...entry, thumb })));
}
export function forgetRecent(key: string) {
  useRecent.setState((s) => ({ list: s.list.filter((e) => e.key !== key) }));
  quiet(store('readwrite').then((s) => s.delete(key)));
}
