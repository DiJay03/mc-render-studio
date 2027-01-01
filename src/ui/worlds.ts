import { create } from 'zustand';
import { Level, WORLD_FILE, type WorldFiles } from '../core/anvil';
import { readZip, unzip } from '../core/zip';

/** Eine Welt, die sich öffnen lässt. */
export interface WorldEntry { name: string; place: string; at: number; open: () => Promise<WorldFiles> }
interface Found { id: number; name: string; place: string; at: number }
interface Bridge { list: () => Promise<Found[]>; pick: () => Promise<Found[] | null>; files: (id: number) => Promise<[string, number][] | null>; read: (id: number, path: string) => Promise<Uint8Array | null> }
const bridge = (window as { desktop?: { worlds?: Bridge } }).desktop?.worlds;
export type WorldInfo = Awaited<ReturnType<Level['info']>>;
interface State { open: boolean; busy: boolean; worlds: WorldEntry[]; level: Level | null; info: WorldInfo | null }
export const useWorlds = create<State>()(() => ({ open: false, busy: false, worlds: [], level: null, info: null }));

const MAX_ZIP = 4e9;
const fail = (e: unknown) => alert(`Die Welt konnte nicht geöffnet werden.\n\n${e instanceof Error ? e.message : String(e)}`);
const NO_WORLD = 'Darin ist keine Welt der Java Edition (die Datei „level.dat“ fehlt). Wähle den Ordner der Welt, zum Beispiel „.minecraft/saves/Meine Welt“.';

const fromDesktop = (w: Found): WorldEntry => ({ ...w, open: async () => {
  const files = await bridge!.files(w.id);
  if (!files) throw new Error('Der Ordner ist nicht mehr da.');
  return { name: w.name, files: new Map(files), read: async (path) => { const b = await bridge!.read(w.id, path); return b && new Uint8Array(b); } };
} });
/** Sucht in einer Dateiliste alle Ordner mit einer „level.dat“. */
function worldsIn(paths: Map<string, number>, read: (path: string) => Promise<Uint8Array | null>, name: string): WorldEntry[] {
  const roots = [...paths.keys()].filter((p) => /(^|\/)level\.dat$/.test(p)).map((p) => p.slice(0, -9));
  return roots.map((root) => ({
    name: root.split('/').at(-2) ?? name, place: name, at: 0,
    open: async () => ({ name: root.split('/').at(-2) ?? name, files: new Map([...paths].flatMap(([p, n]) => (p.startsWith(root) && WORLD_FILE.test(p.slice(root.length)) ? [[p.slice(root.length), n] as const] : []))), read: (p) => read(root + p) }),
  }));
}
function fromFiles(list: [string, File][]): WorldEntry[] {
  const files = new Map(list);
  if ([...files.keys()].some((p) => /(^|\/)db\/CURRENT$/.test(p))) throw new Error('Das ist eine Welt der Bedrock Edition. Lesen kann das Programm nur Welten der Java Edition.');
  return worldsIn(new Map(list.map(([p, f]) => [p, f.size])), async (p) => { const f = files.get(p); return f ? new Uint8Array(await f.arrayBuffer()) : null; }, list[0]?.[0].split('/')[0] ?? 'Welt');
}
/** Liest Stücke eines großen ZIPs erst, wenn sie gebraucht werden. */
async function fromZip(file: File): Promise<WorldEntry[]> {
  if (file.size > MAX_ZIP) throw new Error('Die ZIP-Datei ist zu groß. Bitte entpacken und den Ordner wählen.');
  const bytes = new Uint8Array(await file.arrayBuffer()), entries = readZip(bytes);
  return worldsIn(new Map([...entries].map(([p, e]) => [p, e.size])), async (p) => { const e = entries.get(p); return e ? unzip(bytes, e, MAX_ZIP) : null; }, file.name.replace(/\.zip$/i, ''));
}
/** Ist die ZIP-Datei eine Welt und kein Texturepack? */
export async function isWorldZip(file: File): Promise<boolean> {
  if (!/\.zip$/i.test(file.name) || file.size > MAX_ZIP) return false;
  try { return [...readZip(new Uint8Array(await file.arrayBuffer())).keys()].some((p) => /(^|\/)level\.dat$/.test(p)); } catch { return false; }
}

export const closeWorlds = () => useWorlds.setState({ open: false, level: null, info: null });
export async function showWorlds() {
  useWorlds.setState({ open: true, level: null, info: null });
  if (!bridge) return;
  useWorlds.setState({ busy: true });
  const worlds = (await bridge.list().catch(() => [])).map(fromDesktop);
  useWorlds.setState({ worlds, busy: false });
}
export async function openWorld(w: WorldEntry) {
  useWorlds.setState({ open: true, busy: true });
  try {
    const level = new Level(await w.open());
    if (!level.dimensions.length) throw new Error('In dieser Welt ist noch kein Gelände gespeichert.');
    useWorlds.setState({ level, info: await level.info().catch(() => ({ name: w.name, spawn: null, player: null })) });
  } catch (e) { fail(e); }
  useWorlds.setState({ busy: false });
}
/** Eine gefundene Welt öffnet sich gleich, mehrere stehen zur Auswahl. */
async function offer(find: () => Promise<WorldEntry[] | null>) {
  useWorlds.setState({ open: true, busy: true });
  try {
    const worlds = await find();
    if (worlds && !worlds.length) throw new Error(NO_WORLD);
    if (worlds?.length === 1) return await openWorld(worlds[0]);
    if (worlds) useWorlds.setState({ worlds, level: null, info: null });
  } catch (e) { fail(e); } finally { useWorlds.setState({ busy: false }); }
}
const choose = (props: object) => new Promise<File[]>((resolve) => {
  const input = Object.assign(document.createElement('input'), { type: 'file', ...props });
  input.onchange = () => resolve([...input.files!]);
  input.oncancel = () => resolve([]);
  input.click();
});
export async function pickWorldFolder() {
  if (bridge) return offer(async () => (await bridge.pick())?.map(fromDesktop) ?? null);
  const files = await choose({ webkitdirectory: true });
  if (files.length) await offer(async () => fromFiles(files.map((f) => [f.webkitRelativePath, f])));
}
export async function pickWorldZip() {
  const [file] = await choose({ accept: '.zip' });
  if (file) await importWorldZip(file);
}
export const importWorldZip = (file: File) => offer(() => fromZip(file));

/** Ordner, die aufs Fenster gezogen wurden. */
export async function importDroppedFolder(dir: FileSystemDirectoryEntry) {
  await offer(async () => {
    const out: [string, File][] = [];
    const walk = async (d: FileSystemDirectoryEntry, path: string): Promise<void> => {
      const reader = d.createReader();
      for (;;) {
        const part = await new Promise<FileSystemEntry[]>((ok, no) => reader.readEntries(ok, no));
        if (!part.length) return;
        await Promise.all(part.map(async (e) => {
          const name = `${path}${e.name}`;
          if (e.isDirectory) await walk(e as FileSystemDirectoryEntry, `${name}/`);
          else if (/(\.(dat|mca|mcc|zip|json)|CURRENT)$/.test(e.name)) out.push([name, await new Promise<File>((ok, no) => (e as FileSystemFileEntry).file(ok, no))]);
        }));
      }
    };
    await walk(dir, `${dir.name}/`);
    return fromFiles(out);
  });
}
