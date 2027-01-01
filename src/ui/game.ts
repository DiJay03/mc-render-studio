import { useEffect, useMemo, useState } from 'react';
import { create } from 'zustand';
import { NO_GAME, originOfCell, type FluidImages, type GameImages, type GameQuad } from '../core/blocks';
import { ModelBook, type Source } from '../core/models';
import { openPack } from '../core/pack';
import { parseOrigin } from '../core/packBlocks';
import type { PixelImage } from '../core/pixels';
import { contentChanged } from '../render/stage';
import { faceOf, OpenPack, packStore, usePack, sharePack } from './packs';

/** Modelle und Texturen aus der eigenen Minecraft-Installation. Sie bleiben auf diesem Rechner und landen in keinem Projekt. */
export interface Installed { id: number; version: string; place: string; at: number }
interface Bridge { list: () => Promise<Installed[]>; read: (id: number) => Promise<ArrayBuffer | Uint8Array | null> }
const bridge = (window as { desktop?: { game?: Bridge } }).desktop?.game;
export const canSearch = !!bridge;
interface GameState { game: OpenPack | null; version: string; ready: boolean; busy: boolean; installed: Installed[] }
export const useGame = create<GameState>()(() => ({ game: null, version: '', ready: false, busy: false, installed: [] }));

const KEY = 'game', MAX_JAR = 300e6;
const wait = <T,>(r: IDBRequest<T>) => new Promise<T>((resolve, reject) => { r.onsuccess = () => resolve(r.result); r.onerror = () => reject(r.error); });

async function open(bytes: Uint8Array, version: string) {
  const pack = await openPack(bytes).catch(() => null);
  if (!pack || !pack.files.has('minecraft/blockstates/stone.json')) throw new Error('Das ist keine Minecraft-Datei der Java Edition ab Version 1.13. Gebraucht wird zum Beispiel „1.21.4.jar“ aus dem Ordner „.minecraft/versions/1.21.4“.');
  const game = new OpenPack(`${KEY}|${version}`, pack);
  sharePack(KEY, game);
  useGame.setState({ game, version });
}
export async function startGame() {
  try {
    const saved = await wait((await packStore('readonly')).get(KEY) as IDBRequest<{ name: string; bytes: Blob } | undefined>);
    if (saved && !useGame.getState().game) await open(new Uint8Array(await saved.bytes.arrayBuffer()), saved.name);
  } catch (e) { console.warn('Minecraft-Dateien nicht lesbar', e); }
  useGame.setState({ ready: true });
}
async function use(bytes: Uint8Array, version: string) {
  await open(bytes, version);
  await packStore('readwrite').then((s) => wait(s.put({ id: KEY, name: version, at: Date.now(), bytes: new Blob([bytes as BlobPart]) })))
    .catch(() => alert('Die Minecraft-Dateien sind geladen, konnten aber nicht dauerhaft gespeichert werden (Speicher voll?). Nach einem Neustart musst du sie noch einmal laden.'));
}
const busy = async (work: () => Promise<void>) => {
  useGame.setState({ busy: true });
  try { await work(); return true; } catch (e) { alert(`Minecraft konnte nicht geladen werden.\n\n${e instanceof Error ? e.message : String(e)}`); return false; } finally { useGame.setState({ busy: false }); }
};
export const isGameFile = (file: File) => /\.jar$/i.test(file.name);
export const importGame = (file: File) => busy(async () => {
  if (file.size > MAX_JAR) throw new Error('Die Datei ist zu groß für Minecraft.');
  await use(new Uint8Array(await file.arrayBuffer()), file.name.replace(/\.jar$/i, '').replace(/\|/g, ' ').slice(0, 40));
});
export function pickGame() {
  const input = Object.assign(document.createElement('input'), { type: 'file', accept: '.jar' });
  input.onchange = () => { if (input.files![0]) void importGame(input.files![0]); };
  input.click();
}
export async function searchGame() {
  const installed = (await bridge?.list().catch(() => [])) ?? [];
  useGame.setState({ installed });
  return installed;
}
export const loadInstalled = (v: Installed) => busy(async () => {
  const bytes = await bridge!.read(v.id);
  if (!bytes) throw new Error('Die Datei wurde nicht gefunden. Bitte noch einmal suchen.');
  await use(new Uint8Array(bytes), v.version);
});
/** Im Windows-Programm genügt es, dass Minecraft installiert ist: Die neueste Version kommt von selbst. */
export async function ensureGame() {
  while (!useGame.getState().ready || useGame.getState().busy) await new Promise((r) => setTimeout(r, 50));
  if (useGame.getState().game || !bridge) return;
  const [newest] = await searchGame();
  if (newest) await loadInstalled(newest);
}

const quarter = (i: PixelImage): PixelImage => {
  const s = Math.max(1, i.width >> 1), data = new Uint8ClampedArray(s * s * 4);
  for (let y = 0; y < s; y++) data.set(i.data.subarray(y * i.width * 4, (y * i.width + s) * 4), y * s * 4);
  return { width: s, height: s, data };
};
/** Die Strömung ist doppelt so groß gezeichnet. Halbiert braucht sie nicht für alle Blöcke doppelt so große Felder. */
const half = (i: PixelImage): PixelImage => {
  const s = Math.max(1, i.width >> 1), data = new Uint8ClampedArray(s * s * 4);
  for (let y = 0; y < s; y++) for (let x = 0; x < s; x++) data.set(i.data.subarray((y * 2 * i.width + x * 2) * 4, (y * 2 * i.width + x * 2) * 4 + 4), (y * s + x) * 4);
  return { width: s, height: s, data };
};

/** Packs übereinander, das oberste zuerst, wie im Spiel. */
class Stack {
  readonly book: ModelBook;
  constructor(private readonly packs: OpenPack[]) {
    const source: Source = { has: (t) => packs.some((p) => p.has(t)), json: async (path) => (await Promise.all(packs.map((p) => (p.pack.files.has(path) ? p.pack.json(path) : null)))).filter((v) => v !== null) };
    this.book = new ModelBook(source);
  }
  private readonly faces = new Map<string, Promise<PixelImage | null>>();
  readonly face = (t: Parameters<typeof faceOf>[1], biome: string) => faceOf(this.packs, t, biome, this.faces);
}
const stacks = new WeakMap<OpenPack, Map<OpenPack | null, Stack>>();
function stackOf(game: OpenPack, pack: OpenPack | null): Stack {
  const own = stacks.get(game) ?? new Map<OpenPack | null, Stack>();
  stacks.set(game, own);
  let s = own.get(pack);
  if (!s) own.set(pack, (s = new Stack(pack ? [pack, game] : [game])));
  return s;
}
const FLUID = { water: 'water' as const, lava: undefined };
const WATERY = /(^|[[,])waterlogged=true|^(water|kelp|kelp_plant|seagrass|tall_seagrass|bubble_column)(\[|$)/;

async function gameImages(stack: Stack, biome: string, origins: string[]): Promise<GameImages> {
  const out: GameImages = { models: {}, fluids: {} };
  await Promise.all(origins.map(async (origin) => {
    const [id, props] = parseOrigin(origin), parts = await stack.book.bake(id.replace('/', ':'), props);
    if (!parts?.length) return;
    out.models[origin] = { parts: await Promise.all(parts.map((list) => Promise.all(list.map(async ({ weight, quads }) => ({
      weight, quads: (await Promise.all(quads.map(async (q) => ({ ...q, image: await stack.face(q.tex, biome) })))).filter((q): q is GameQuad => !!q.image),
    }))))) };
  }));
  for (const k of ['water', 'lava'] as const) {
    if (!origins.some((o) => (k === 'water' ? WATERY.test(o) : /^lava(\[|$)/.test(o)))) continue;
    const [still, flow] = await Promise.all(['still', 'flow'].map((n) => stack.face({ tex: `block/${k}_${n}`, tint: FLUID[k] }, biome)));
    if (still && flow) out.fluids[k] = [still, half(flow), quarter(flow)] satisfies FluidImages;
  }
  return out;
}

/** Modelle und Bilder für alle Blockarten eines Baus; leer, solange Minecraft nicht geladen ist. */
export function useGameImages(on: boolean, ref: string, biome: string, cells: string[]): GameImages {
  const game = useGame((s) => s.game), pack = usePack(ref), stack = on && game && (!ref || pack !== undefined) ? stackOf(game, pack ?? null) : null;
  const key = useMemo(() => cells.join('\n'), [cells]), [state, set] = useState<{ stack: Stack | null; images: GameImages }>({ stack: null, images: NO_GAME });
  useEffect(() => {
    if (!stack) return;
    let alive = true;
    void gameImages(stack, biome, [...new Set(cells.map(originOfCell).filter((o) => o !== null))]).then((images) => { if (alive) { set({ stack, images }); contentChanged(); } }, (e) => console.warn('Modelle nicht lesbar', e));
    return () => { alive = false; };
  }, [stack, biome, key]);
  return stack && state.stack === stack ? state.images : NO_GAME;
}
/** Welche dieser Blöcke auch das Spiel nicht kennt. */
export async function unknownToGame(names: string[]): Promise<string[]> {
  const { game } = useGame.getState();
  if (!game) return names;
  const { book } = stackOf(game, null), known = await Promise.all(names.map((n) => book.knows(n.replace('/', ':'))));
  return names.filter((_, i) => !known[i]);
}
