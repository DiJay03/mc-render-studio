import { useEffect, useMemo, useRef, useState } from 'react';
import { create } from 'zustand';
import { cellAt, NO_GAME, originOfCell, type Cells, type FluidImages, type GameImages, type GameQuad } from '../core/blocks';
import { CRACK_STEPS } from '../core/cracks';
import { MobModels } from '../core/mobModels';
import { ModelBook, type Source } from '../core/models';
import { openPack } from '../core/pack';
import { parseOrigin } from '../core/packBlocks';
import { blankImage, type PixelImage } from '../core/pixels';
import { useStore } from '../core/store';
import type { Asset } from '../core/doc';
import { ADDED, place, Pose, type Env, type Panel } from '../core/shapes';
import { blockExtras, drawThing, skinAsset, type BlockThing, type Drawn, type Thing } from '../core/things';
import { loadItem } from './items';
import { contentChanged } from '../render/stage';
import { blendTints, isBiomeTint, type Biomes, type BiomeTint } from '../core/biomes';
import { faceOf, gameTint, loadPackList, OpenPack, packStore, sharePack, usePackList } from './packs';

/** Modelle und Texturen aus der eigenen Minecraft-Installation. Sie bleiben auf diesem Rechner und landen in keinem Projekt. */
export interface Installed { id: number; version: string; place: string; at: number }
interface Bridge { list: () => Promise<Installed[]>; read: (id: number) => Promise<ArrayBuffer | Uint8Array | null>; skin?: (id: string) => Promise<Uint8Array | null> }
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
/** Lädt die Skins von Köpfen bei Mojang. Im Browser erlaubt deren Server das nicht, dort bleibt es bei Steve. */
export async function loadHeads(ids: string[]): Promise<Record<string, Asset>> {
  const out: Record<string, Asset> = {}, wanted = [...ids];
  const one = async (id: string) => {
    const bytes = bridge?.skin ? await bridge.skin(id) : await fetch(`https://textures.minecraft.net/texture/${id}`, { signal: AbortSignal.timeout(10000) }).then(async (r) => (r.ok ? new Uint8Array(await r.arrayBuffer()) : null));
    if (!bytes || bytes.length > 200000) return;
    const data = `data:image/png;base64,${btoa(Array.from(bytes, (b) => String.fromCharCode(b)).join(''))}`;
    await loadItem(data);
    out[skinAsset(id)] = { name: 'Kopf', data, kind: 'head' };
  };
  await Promise.all(Array.from({ length: 8 }, async () => { for (let id = wanted.pop(); id; id = wanted.pop()) await one(id).catch(() => {}); }));
  return out;
}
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

/** Die Körperformen gehören zur Version, nicht zum Texturepack. */
const bodies = new WeakMap<OpenPack, MobModels>();
function mobsOf(game: OpenPack): MobModels | undefined {
  const { code } = game.pack;
  if (!bodies.has(game) && code) bodies.set(game, new MobModels(code));
  return bodies.get(game);
}
/** Packs übereinander, das oberste zuerst, wie im Spiel. */
class Stack {
  readonly book: ModelBook;
  private readonly source: Source;
  constructor(private readonly packs: OpenPack[], game: OpenPack) {
    this.mobs = mobsOf(game);
    const source: Source = { has: (t) => packs.some((p) => p.has(t)), json: async (path) => (await Promise.all(packs.map((p) => (p.pack.files.has(path) ? p.pack.json(path) : null)))).filter((v) => v !== null) };
    this.book = new ModelBook(source);
    this.source = source;
  }
  private readonly mobs: MobModels | undefined;
  private readonly envs = new Map<string, Env>();
  /** Zugang für alles, was Flächen mit eigenem Bild zeichnet. */
  env(biome: string): Env {
    let e = this.envs.get(biome);
    if (!e) this.envs.set(biome, (e = { book: this.book, has: this.source.has, json: this.source.json, mobs: this.mobs, face: (t) => this.face(t, biome), skin: async (id) => { const a = useStore.getState().doc.assets[skinAsset(id)]; return a ? loadItem(a.data).catch(() => null) : null; }, glyph }));
    return e;
  }
  tint = (t: BiomeTint, b: Biomes) => Promise.all(b.names.map((n) => gameTint(this.packs, t, n, b.own?.[n])));
  private readonly faces = new Map<string, Promise<PixelImage | null>>();
  readonly face = (t: Parameters<typeof faceOf>[1], biome: string) => faceOf(this.packs, t, biome, this.faces);
}
const glyphs = new Map<string, PixelImage | null>();
/** Zeichen, die keine Bildschrift des Spiels hat, kommen aus den Schriften des Rechners. */
function glyph(char: string): PixelImage | null {
  let g = glyphs.get(char);
  if (g !== undefined) return g;
  const ctx = Object.assign(document.createElement('canvas'), { width: 32, height: 18 }).getContext('2d', { willReadFrequently: true })!;
  ctx.font = '15px "Segoe UI Symbol", "Segoe UI", "Noto Sans CJK SC", sans-serif';
  const width = Math.min(32, Math.ceil(ctx.measureText(char).width)) || 0;
  ctx.fillStyle = '#ffffff';
  ctx.fillText(char, 0, 14);
  if (width) {
    g = blankImage(width, 18);
    const { data } = ctx.getImageData(0, 0, width, 18);
    for (let i = 3; i < data.length; i += 4) if (data[i] > 110) g.data.set([255, 255, 255, 255], i - 3);
  }
  glyphs.set(char, g ?? null);
  return g ?? null;
}
const stacks = new WeakMap<OpenPack, { packs: OpenPack[]; stack: Stack }[]>();
function stackOf(game: OpenPack, packs: OpenPack[]): Stack {
  const own = stacks.get(game) ?? [];
  stacks.set(game, own);
  let s = own.find((o) => o.packs.length === packs.length && o.packs.every((p, i) => p === packs[i]));
  if (!s) own.push((s = { packs, stack: new Stack([...packs, game], game) }));
  return s.stack;
}
const FLUID = { water: 'water' as const, lava: undefined };
const WATERY = /(^|[[,])waterlogged=true|^(water|kelp|kelp_plant|seagrass|tall_seagrass|bubble_column)(\[|$)/;

async function gameImages(stack: Stack, biome: string, origins: string[], biomes?: Biomes): Promise<GameImages> {
  const out: GameImages = { models: {}, fluids: {}, extras: {} }, env = stack.env(biome);
  if (biomes) { const [grass, leaves, dry, water] = await Promise.all((['grass', 'leaves', 'dry', 'water'] as const).map((t) => stack.tint(t, biomes))); out.tints = blendTints(biomes, { grass, leaves, dry, water }); }
  await Promise.all(origins.map(async (origin) => {
    const [id, props] = parseOrigin(origin), parts = await stack.book.bake(id.replace('/', ':'), props);
    const extras = await blockExtras(env, origin, undefined, !!parts?.length && !ADDED.test(id)).catch((e) => { console.warn(`${origin} ist nicht lesbar`, e); return []; });
    if (extras.length) out.extras[origin] = extras;
    if (!parts?.length) return;
    out.models[origin] = { parts: await Promise.all(parts.map((list) => Promise.all(list.map(async ({ weight, quads }) => ({
      weight, quads: (await Promise.all(quads.map(async (q) => { const shade = biomes && isBiomeTint(q.tex.tint) ? q.tex.tint : undefined; return { ...q, ...(shade && { shade }), image: await stack.face(shade ? { ...q.tex, tint: undefined } : q.tex, biome) }; }))).filter((q): q is GameQuad => !!q.image),
    }))))) };
  }));
  for (const k of ['water', 'lava'] as const) {
    if (!origins.some((o) => (k === 'water' ? WATERY.test(o) : /^lava(\[|$)/.test(o)))) continue;
    const [still, flow] = await Promise.all(['still', 'flow'].map((n) => stack.face({ tex: `block/${k}_${n}`, tint: biomes ? undefined : FLUID[k] }, biome)));
    if (still && flow) out.fluids[k] = [still, half(flow), quarter(flow)] satisfies FluidImages;
  }
  return out;
}

/** Modelle und Bilder für alle Blockarten eines Baus; leer, solange Minecraft nicht geladen ist. */
export function useGameImages(on: boolean, ref: string, biome: string, cells: string[], biomes?: Biomes): GameImages {
  const game = useGame((s) => s.game), packs = usePackList(ref), stack = on && game && packs ? stackOf(game, packs) : null;
  const key = useMemo(() => cells.join('\n'), [cells]), [state, set] = useState<{ stack: Stack | null; images: GameImages }>({ stack: null, images: NO_GAME });
  useEffect(() => {
    if (!stack) return;
    let alive = true;
    void gameImages(stack, biome, [...new Set(cells.map(originOfCell).filter((o) => o !== null))], biomes).then((images) => { if (alive) { set({ stack, images }); contentChanged(); } }, (e) => console.warn('Modelle nicht lesbar', e));
    return () => { alive = false; };
  }, [stack, biome, key, biomes]);
  return stack && state.stack === stack ? state.images : NO_GAME;
}
export interface Decor { blocks: Record<string, Panel[]>; loose: Drawn[] }
const NO_DECOR: Decor = { blocks: {}, loose: [] };
/** Zusatzdaten und Entities eines Baus als Flächen. */
export function useDecor(ref: string, biome: string, cells: Cells, things: Thing[] | undefined, real: GameImages, entities: boolean): Decor {
  const game = useGame((s) => s.game), packs = usePackList(ref), assets = useStore((s) => s.doc.assets), on = real !== NO_GAME && !!things?.length;
  const heads = useMemo(() => Object.keys(assets).filter((k) => k.startsWith('head-')).join(), [assets]);
  // Wer weiterbaut, soll nicht jedes Mal alles neu zeichnen: Es zählt nur, was an den Stellen mit Zusatzdaten steht.
  const placed = useMemo(() => (on ? things! : []).filter((t): t is BlockThing => t.kind === 'block').flatMap((t) => { const origin = originOfCell(cells[t.at.join()] ?? ''); return origin && parseOrigin(origin)[0] === t.id ? [[t, origin] as const] : []; }), [on, things, cells]);
  const key = useMemo(() => placed.map(([t, o]) => `${t.at.join()} ${o}`).join('\n'), [placed]), [state, set] = useState<{ things?: Thing[]; decor: Decor }>({ decor: NO_DECOR }), shown = useRef<Thing[] | undefined>(undefined);
  useEffect(() => {
    if (!on || !game || !packs) return;
    let alive = true;
    void (async () => {
      const stack = stackOf(game, packs), env = stack.env(biome), decor: Decor = { blocks: {}, loose: [] };
      // Beschädigte Daten kosten nur das eine Teil, nicht die ganze Map.
      const safe = async <T,>(what: string, work: () => Promise<T>) => { try { return await work(); } catch (e) { console.warn(`${what} ist nicht lesbar`, e); return null; } };
      // Alles auf einmal anstoßen: Dateien werden dann nebeneinander entpackt statt eine je Bild.
      await Promise.all(placed.map(async ([t, origin]) => {
        const [id, props] = parseOrigin(origin), drawn = !!(await stack.book.bake(id, props))?.length, panels = await safe(id, () => blockExtras(env, origin, t, drawn));
        if (panels) decor.blocks[t.at.join()] = panels;
      }));
      const loose = entities ? things!.filter((t) => t.kind !== 'block') : [], mobs = loose.some((t) => t.kind === 'mob');
      const draw = async (list: typeof loose) => (await Promise.all(list.map((t) => safe(t.kind, () => drawThing(env, t))))).filter((d) => !!d?.panels.length) as Drawn[];
      const show = (d: Decor) => { if (alive) { set({ things, decor: d }); contentChanged(); } };
      // Die Formen der Tiere brauchen beim ersten Mal einen Moment; alles andere soll darauf nicht warten.
      decor.loose = await draw(loose.filter((t) => t.kind !== 'mob'));
      if (mobs && shown.current !== things) show(decor);
      shown.current = things;
      show(mobs ? { ...decor, loose: [...decor.loose, ...await draw(loose.filter((t) => t.kind === 'mob'))] } : decor);
    })();
    return () => { alive = false; };
  }, [on, game, packs, biome, things, entities, key, heads]);
  return on && state.things === things ? state.decor : NO_DECOR;
}
/** Alle Flächen, die zu Blöcken gehören, an ihrem Platz. */
export function blockPanelsAt(cells: Cells, real: GameImages, decor: Decor): Panel[] {
  const out: Panel[] = [];
  if (real === NO_GAME) return out;
  const special = new Map<string, Panel[] | undefined>();
  for (const key in cells) {
    const cell = cells[key];
    let usual = special.get(cell);
    if (usual === undefined && !special.has(cell)) special.set(cell, (usual = real.extras[originOfCell(cell) ?? '']));
    const panels = decor.blocks[key] ?? usual;
    if (panels?.length) out.push(...place(panels, new Pose().move(...cellAt(key))));
  }
  return out;
}
/** Zugang zu Körperformen und Bildern der Tiere; null, solange kein passendes Minecraft geladen ist. */
export async function mobEnv(ref: string): Promise<Env | null> {
  const { game } = useGame.getState();
  return game?.pack.code ? stackOf(game, await loadPackList(ref)).env('plains') : null;
}
/** Eigenschaften eines Blocks mit allen Werten, die sein Aussehen ändern. */
export async function blockOptions(ref: string, id: string): Promise<Record<string, string[]>> {
  const { game } = useGame.getState();
  return game ? stackOf(game, await loadPackList(ref)).book.options(id.replace('/', ':')) : {};
}
const NO_CRACKS: (PixelImage | null)[] = [];
/** Rissbilder aller Stufen; ohne Pack und ohne Minecraft gelten eigene. */
export function useCrackImages(on: boolean, ref: string): (PixelImage | null)[] {
  const game = useGame((s) => s.game), packs = usePackList(ref), [state, set] = useState(NO_CRACKS);
  useEffect(() => {
    if (!on || !packs) return;
    let alive = true;
    void Promise.all(Array.from({ length: CRACK_STEPS }, async (_, i) => (await [...packs, ...(game ? [game] : [])].find((p) => p.has(`block/destroy_stage_${i}`))?.image(`block/destroy_stage_${i}`)) ?? null)).then((list) => { if (alive) { set(list); contentChanged(); } });
    return () => { alive = false; };
  }, [on, packs, game]);
  return state;
}
/** Welche dieser Blöcke auch das Spiel nicht kennt. */
export async function unknownToGame(names: string[]): Promise<string[]> {
  const { game } = useGame.getState();
  if (!game) return names;
  const { book } = stackOf(game, []), known = await Promise.all(names.map((n) => book.knows(n.replace('/', ':'))));
  return names.filter((_, i) => !known[i]);
}
