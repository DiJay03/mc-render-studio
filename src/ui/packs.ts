import { useEffect, useMemo, useState } from 'react';
import { create } from 'zustand';
import { wearsArmor } from '../core/armor';
import type { PackImages } from '../core/blocks';
import { blockDef, materialOf, originOfCell } from '../core/blocks';
import { updateNode } from '../core/doc';
import type { SceneNode } from '../core/nodes';
import { NO_PACK, openPack, packIdOf, packNameOf, packRef, type Pack } from '../core/pack';
import { mainBiome, readLook, shaded, similarBiome, type BiomeLook, type BiomeTint } from '../core/biomes';
import { BIOMES, packLook, type Tex, type Tint } from '../core/packBlocks';
import { blankImage, overlayImage, tintImage, type PixelImage } from '../core/pixels';
import { splitStrip } from '../core/sprites';
import { useStore } from '../core/store';
import { contentChanged } from '../render/stage';

/** Bibliothek der hochgeladenen Texturepacks. Sie bleibt auf diesem Rechner (IndexedDB) und gilt für alle Projekte. */
interface Stored { id: string; name: string; at: number; bytes: Blob }
export interface PackEntry { ref: string; id: string; name: string; description: string; icon: string; textures: number }
interface PackState { list: PackEntry[]; active: string; /** Das Pack, das immer gilt, wenn nichts anderes gewählt ist */ standard: string; ready: boolean; busy: boolean }
const ACTIVE = 'mc-render-studio.pack', STANDARD = 'mc-render-studio.pack.standard', MAX_BYTES = 700e6;
const kept = (key: string) => { try { return localStorage.getItem(key) ?? ''; } catch { return ''; } };
export const usePacks = create<PackState>()(() => ({ list: [], active: '', standard: '', ready: false, busy: false }));
const keep = (key: string, value: string) => { try { localStorage.setItem(key, value); } catch { /* gilt dann nur bis zum Beenden */ } };
/** Welches Pack ein Verweis meint: ohne Angabe das Standard-Pack. '' = keins. */
export const resolvePack = (ref: string, standard = usePacks.getState().standard) => (ref === NO_PACK ? '' : ref || standard);

const wait = <T,>(r: IDBRequest<T>) => new Promise<T>((resolve, reject) => { r.onsuccess = () => resolve(r.result); r.onerror = () => reject(r.error); });
let opened: Promise<IDBDatabase> | null = null;
const db = () => (opened ??= (() => {
  const r = indexedDB.open('mc-render-studio-packs', 1);
  r.onupgradeneeded = () => { r.result.createObjectStore('packs', { keyPath: 'id' }); };
  return wait(r);
})());
export const packStore = async (mode: IDBTransactionMode) => (await db()).transaction('packs', mode).objectStore('packs');

/** Ein geöffnetes Pack mit entpackten Bildern. */
export class OpenPack {
  private readonly images = new Map<string, Promise<PixelImage | null>>();
  private readonly made = new Map<string, Promise<PixelImage | null>>();
  constructor(readonly ref: string, readonly pack: Pack) {}
  has = (texture: string) => this.pack.textures.has(texture);

  /** Bild einer Textur, bei Animationen das erste. */
  image(texture: string): Promise<PixelImage | null> {
    let p = this.images.get(texture);
    if (!p) this.images.set(texture, (p = this.decode(texture).catch(() => null)));
    return p;
  }
  private async decode(texture: string): Promise<PixelImage | null> {
    const bytes = await this.pack.read(texture);
    if (!bytes) return null;
    const bitmap = await createImageBitmap(new Blob([bytes as BlobPart], { type: 'image/png' }), { premultiplyAlpha: 'none', colorSpaceConversion: 'none' });
    const { width } = bitmap, strip = this.pack.animated.has(texture) && bitmap.height > width, height = strip ? width : bitmap.height;
    const ctx = Object.assign(document.createElement('canvas'), { width, height }).getContext('2d', { willReadFrequently: true })!;
    ctx.drawImage(bitmap, 0, 0);
    bitmap.close();
    return { width, height, data: ctx.getImageData(0, 0, width, height).data };
  }
  /** Fertig eingefärbtes Bild einer Blockseite. Gleiche Seiten teilen sich dasselbe Bild. */
  tint = (t: Tint, biome: string) => tintColor([this], t, biome);
  face = (t: Tex, biome: string) => faceOf([this], t, biome, this.made);
}

/** Farbe, mit der graue Gras-, Laub- oder Wasserbilder überzogen werden. */
async function tintColor(packs: OpenPack[], t: Tint, biome: string): Promise<string> {
  if (t[0] === '#') return t;
  if (biome.includes(':')) return gameTint(packs, t as BiomeTint, biome);
  const b = BIOMES[biome] ?? BIOMES.plains, [heat, wet] = b.climate;
  if (t === 'water') return b.water;
  const name = { grass: 'colormap/grass', leaves: 'colormap/foliage', dry: 'colormap/dry_foliage' }[t as 'grass' | 'leaves' | 'dry'], map = heat < 0 ? null : await top(packs, name);
  if (!map) return t === 'dry' ? '#a0764e' : b[t as 'grass' | 'leaves'];
  return pick(map, heat, wet);
}
function pick(map: PixelImage, heat: number, wet: number): string {
  const x = Math.round((1 - heat) * (map.width - 1)), y = Math.round((1 - heat * wet) * (map.height - 1)), i = (y * map.width + x) * 4;
  return '#' + [...map.data.subarray(i, i + 3)].map((v) => v.toString(16).padStart(2, '0')).join('');
}
/** Farbe in einem Biom des Spiels oder eines Datenpakets. Ohne dessen Beschreibung gilt das ähnlichste eigene. */
export async function gameTint(packs: OpenPack[], t: BiomeTint, name: string, own?: BiomeLook): Promise<string> {
  const look = own ?? readLook(await packs.find((p) => p.pack.files.has(biomeFile(name)))?.pack.json(biomeFile(name)));
  if (!look) return tintColor(packs, t, similarBiome(name));
  if (t === 'water') return look.water ?? '#3f76e4';
  const fixed = look[t], map = fixed ? null : await top(packs, { grass: 'colormap/grass', leaves: 'colormap/foliage', dry: 'colormap/dry_foliage' }[t]);
  const hex = fixed ?? (map ? pick(map, look.temperature, look.downfall) : t === 'dry' ? '#a0764e' : BIOMES[similarBiome(name)][t]);
  return t === 'grass' ? shaded(hex, look.shade) : hex;
}
const biomeFile = (name: string) => name.replace(':', '/worldgen/biome/') + '.json';
/** Biom für alles, was nur eine Farbe für den ganzen Bau kennt. */
export const biomeOf = (node: SceneNode) => (node.props.biome !== 'map' ? (node.props.biome as string) : node.biomes ? mainBiome(node.biomes) : 'plains');
/** Das oberste Pack, das die Textur hat, liefert sie. */
const top = async (packs: OpenPack[], texture: string) => (await packs.find((p) => p.has(texture))?.image(texture)) ?? null;
export function faceOf(packs: OpenPack[], t: Tex, biome: string, made: Map<string, Promise<PixelImage | null>>): Promise<PixelImage | null> {
  const key = [t.tex, t.tint, t.over?.tex, t.over?.tint, t.tint || t.over?.tint ? biome : ''].join();
  let p = made.get(key);
  if (!p) made.set(key, (p = (async () => {
    const base = await top(packs, t.tex), over = t.over && (await top(packs, t.over.tex));
    if (!base) return null;
    const colored = t.tint ? tintImage(base, await tintColor(packs, t.tint, biome)) : base;
    return over ? overlayImage(colored, t.over!.tint ? tintImage(over, await tintColor(packs, t.over!.tint, biome)) : over) : colored;
  })()));
  return p;
}

const openPacks = new Map<string, Promise<OpenPack | null>>();
export const sharePack = (id: string, pack: OpenPack) => void openPacks.set(id, Promise.resolve(pack));
/** Öffnet ein Pack aus der Bibliothek; null, wenn es auf diesem Rechner fehlt. */
export function loadPack(ref: string): Promise<OpenPack | null> {
  const id = packIdOf(ref);
  let p = openPacks.get(id);
  if (!p) {
    p = packStore('readonly').then((s) => wait<Stored | undefined>(s.get(id))).then(async (e) => (e ? new OpenPack(packRef(e.id, e.name), await openPack(new Uint8Array(await e.bytes.arrayBuffer()))) : null));
    openPacks.set(id, p);
    p.then((o) => { if (!o) openPacks.delete(id); }, () => openPacks.delete(id));
  }
  return p;
}
/** Geöffnetes Pack; undefined, solange es lädt, null, wenn es fehlt. */
export function usePack(given: string): OpenPack | null | undefined {
  const ref = resolvePack(given, usePacks((s) => s.standard));
  const [state, set] = useState<{ ref: string; pack: OpenPack | null }>();
  // Wird ein fehlendes Pack nachgeladen, soll es sofort erscheinen.
  const known = usePacks((s) => s.ready && s.list.some((e) => e.id === packIdOf(ref)));
  useEffect(() => {
    if (!ref) return;
    let alive = true;
    loadPack(ref).then((pack) => { if (alive) set({ ref, pack }); }, () => { if (alive) set({ ref, pack: null }); });
    return () => { alive = false; };
  }, [ref, known]);
  return !ref ? null : state?.ref === ref ? state.pack : undefined;
}

const NO_PACKS: OpenPack[] = [];
/** Alle Packs, die für einen Verweis gelten, das oberste zuerst. Was ihm fehlt, kommt aus dem Standard-Pack. undefined = lädt noch. */
export function usePackList(ref: string): OpenPack[] | undefined {
  const top = usePack(ref), base = usePack(ref === NO_PACK ? NO_PACK : '');
  return useMemo(() => (top === undefined || base === undefined ? undefined : top || base ? [...new Set([top, base])].filter((p) => p !== null) : NO_PACKS), [top, base]);
}
export const loadPackList = async (ref: string): Promise<OpenPack[]> =>
  (await Promise.all([...new Set([resolvePack(ref), ref === NO_PACK ? '' : resolvePack('')])].filter(Boolean).map((r) => loadPack(r).catch(() => null)))).filter((p) => p !== null);

export function toDataUrl(image: PixelImage): string {
  const canvas = Object.assign(document.createElement('canvas'), { width: image.width, height: image.height });
  canvas.getContext('2d')!.putImageData(new ImageData(new Uint8ClampedArray(image.data), image.width, image.height), 0, 0);
  return canvas.toDataURL();
}

async function describe(e: Stored): Promise<PackEntry> {
  const open = (await loadPack(packRef(e.id, e.name)))!;
  const icon = (await open.image('block/grass_block_side')) ?? (await open.image('block/stone'));
  return { ref: open.ref, id: e.id, name: e.name, description: open.pack.description, textures: open.pack.textures.size, icon: icon ? toDataUrl(icon) : '' };
}
export async function startPacks() {
  try {
    const all = await wait<Stored[]>((await packStore('readonly')).getAll()), list: PackEntry[] = [];
    for (const e of all.filter((x) => x.id !== 'game').sort((a, b) => a.at - b.at)) await describe(e).then((d) => list.push(d), (error) => console.warn(`Texturepack „${e.name}“ ist nicht lesbar`, error));
    const standard = list.find((e) => e.ref === kept(STANDARD))?.ref ?? '', active = standard || kept(ACTIVE);
    usePacks.setState((s) => ({ ready: true, standard: s.standard || standard, list: [...list.filter((e) => !s.list.some((x) => x.id === e.id)), ...s.list], active: s.active || (list.some((e) => e.ref === active) ? active : '') }));
  } catch (e) {
    console.warn('Texturepacks nicht verfügbar', e);
    usePacks.setState({ ready: true });
  }
}
/** Das aktive Pack gilt für alles, was neu dazukommt. */
export function activatePack(ref: string) {
  // Ist ein Standard festgelegt, gilt er, sobald kein anderes Pack mehr gewählt ist.
  const active = ref || usePacks.getState().standard;
  keep(ACTIVE, active);
  usePacks.setState({ active });
}
/** Legt das Pack fest, das nach jedem Start aktiv ist und überall gilt, wo kein anderes gewählt wurde. '' = keins. */
export function setStandardPack(ref: string) {
  keep(STANDARD, ref);
  usePacks.setState({ standard: ref });
  if (ref) activatePack(ref);
}

export const isPackFile = (file: File) => /\.zip$/i.test(file.name);
export async function importPack(file: File) {
  usePacks.setState({ busy: true });
  try {
    if (file.size > MAX_BYTES) throw new Error('Die Datei ist größer als 700 MB. Bitte eine kleinere Auflösung des Packs verwenden.');
    const bytes = await file.arrayBuffer(), pack = await openPack(new Uint8Array(bytes));
    const id = [...new Uint8Array(await crypto.subtle.digest('SHA-256', bytes))].slice(0, 8).map((b) => b.toString(16).padStart(2, '0')).join('');
    const name = file.name.replace(/\.zip$/i, '').replace(/[_]+/g, ' ').replace(/\|/g, ' ').trim().slice(0, 60) || 'Texturepack', entry: Stored = { id, name, at: Date.now(), bytes: new Blob([bytes]) };
    let saved = true;
    await packStore('readwrite').then((s) => wait(s.put(entry))).catch((e) => { console.warn(e); saved = false; });
    openPacks.set(id, Promise.resolve(new OpenPack(packRef(id, name), pack)));
    const info = await describe(entry);
    usePacks.setState((s) => ({ list: [...s.list.filter((e) => e.id !== id), info] }));
    activatePack(info.ref);
    if (!saved) alert(`„${name}“ ist geladen, konnte aber nicht dauerhaft gespeichert werden (Speicher voll?). Nach einem Neustart musst du es noch einmal laden.`);
    return info;
  } catch (e) {
    alert(`„${file.name}“ konnte nicht als Texturepack geladen werden.\n\n${e instanceof Error ? e.message : String(e)}`);
    return null;
  } finally { usePacks.setState({ busy: false }); }
}
export function pickPack() {
  const input = Object.assign(document.createElement('input'), { type: 'file', accept: '.zip', multiple: true });
  input.onchange = async () => { for (const f of [...input.files!]) await importPack(f); };
  input.click();
}
export async function removePack(entry: PackEntry) {
  await packStore('readwrite').then((s) => wait(s.delete(entry.id)));
  openPacks.delete(entry.id);
  usePacks.setState((s) => ({ list: s.list.filter((e) => e.id !== entry.id) }));
  if (usePacks.getState().standard === entry.ref) setStandardPack('');
  if (usePacks.getState().active === entry.ref) activatePack('');
}
/** Alle Bauten des Projekts bekommen dieses Pack. */
export const applyPackToAll = (ref: string) => useStore.getState().apply((d) => Object.values(d.nodes).filter((n) => n.type === 'blocks').reduce((doc, n) => updateNode(doc, n.id, { props: { ...n.props, pack: ref } }), d));

/** Packs, die das Projekt benutzt, die aber auf diesem Rechner fehlen. */
export function useMissingPacks(): string[] {
  const nodes = useStore((s) => s.doc.nodes), { list, ready } = usePacks();
  return useMemo(() => {
    const used = new Set(Object.values(nodes).flatMap((n) => (n.type === 'blocks' && n.props.pack ? [n.props.pack as string] : n.type === 'character' && n.props.armorPack && wearsArmor(n.props) ? [n.props.armorPack as string] : [])));
    return ready ? [...used].filter((r) => r !== NO_PACK && !list.some((e) => e.id === packIdOf(r))).map(packNameOf) : [];
  }, [nodes, list, ready]);
}

const NONE: Record<string, PackImages> = {};
/** Bilder für alle Blockarten eines Baus, nach Namen im Spiel. */
export function useBlockImages(ref: string, biome: string, cells: string[]): Record<string, PackImages> {
  const packs = usePackList(ref), key = cells.join();
  const [state, set] = useState<{ packs: OpenPack[]; images: Record<string, PackImages> }>({ packs: NO_PACKS, images: NONE });
  useEffect(() => {
    if (!packs?.length) return;
    let alive = true;
    void (async () => {
      const images: Record<string, PackImages> = {};
      await Promise.all(cells.map(async (cell) => {
        const origin = originOfCell(cell);
        if (!origin || images[origin]) return;
        for (const pack of packs) {
          const look = packLook(origin, pack.has, blockDef(materialOf(cell))?.kind === 'glow'), faces = look && (await Promise.all(look.faces.map((f) => pack.face(f, biome))));
          if (faces?.every(Boolean)) { images[origin] = { look: look!, images: faces.map((f) => [f!]) }; break; }
        }
      }));
      if (alive) { set({ packs, images }); contentChanged(); }
    })();
    return () => { alive = false; };
  }, [packs, biome, key]);
  return packs?.length && state.packs === packs ? state.images : NONE;
}

/** Seitenbilder für die Blockauswahl; ohne Pack bleibt die Liste leer. */
export function useBlockIcons(ref: string, biome: string, cells: string[]): Record<string, string> {
  const images = useBlockImages(ref, biome, cells);
  return useMemo(() => Object.fromEntries(cells.flatMap((c) => { const p = images[originOfCell(c) ?? '']; return p ? [[c, toDataUrl(p.images[4][0])]] : []; })), [images]);
}

const strips = new Map<string, Promise<PixelImage[]>>(), ready = new Map<string, PixelImage[]>();
export function loadFrames(data: string): Promise<PixelImage[]> {
  let p = strips.get(data);
  if (!p) {
    p = (async () => {
      const img = new Image();
      img.src = data;
      await img.decode();
      const { naturalWidth: width, naturalHeight: height } = img;
      if (Math.max(width, height) > 8192 || width * height > 4e6) throw new Error(`Das Bild ist ${width} × ${height} Pixel groß. Partikelbilder sind klein, zum Beispiel 8 × 8 oder 16 × 16.`);
      const ctx = Object.assign(document.createElement('canvas'), { width, height }).getContext('2d', { willReadFrequently: true })!;
      ctx.drawImage(img, 0, 0);
      return splitStrip({ width, height, data: ctx.getImageData(0, 0, width, height).data });
    })();
    strips.set(data, p);
    p.then((f) => ready.set(data, f), () => strips.delete(data));
  }
  return p;
}
/** Eigene Partikelbilder eines Objekts; null = eingebaute. */
export function useFrames(node: SceneNode): PixelImage[] | null {
  const data = useStore((s) => s.doc.assets[node.props.image as string]?.data), [, refresh] = useState(0);
  useEffect(() => {
    if (!data || ready.has(data)) return;
    let alive = true;
    loadFrames(data).then(() => { if (alive) { refresh((n) => n + 1); contentChanged(); } }, () => {});
    return () => { alive = false; };
  }, [data]);
  return (data && ready.get(data)) || null;
}

/** Stellt Bilder über- oder nebeneinander, kleinere werden auf die Größe des größten gebracht. */
export function joinImages(list: PixelImage[], down: boolean): PixelImage {
  const s = Math.max(...list.map((i) => (down ? i.width : Math.max(i.width, i.height)))), heights = list.map((i) => (down ? Math.round((i.height * s) / i.width) : s));
  const out = blankImage(down ? s : s * list.length, down ? heights.reduce((a, b) => a + b, 0) : s);
  let at = 0;
  list.forEach((image, n) => {
    for (let y = 0; y < heights[n]; y++) for (let x = 0; x < s; x++) {
      const from = (Math.floor((y * image.height) / heights[n]) * image.width + Math.floor((x * image.width) / s)) * 4;
      out.data.set(image.data.subarray(from, from + 4), (down ? (at + y) * s + x : y * out.width + at + x) * 4);
    }
    at += down ? heights[n] : s;
  });
  return out;
}
