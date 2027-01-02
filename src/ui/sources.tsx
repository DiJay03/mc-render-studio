import { useEffect, useMemo, useState } from 'react';
import { updateNode, withImage, type Doc, type ImageSource } from '../core/doc';
import { germanName, type GalleryEntry } from '../core/gallery';
import { holdFor } from '../core/items';
import { stageOf, statesOf, type ItemState } from '../core/itemStates';
import type { PropValue, SceneNode } from '../core/nodes';
import { NO_PACK, packIdOf, packNameOf } from '../core/pack';
import { overlayImage, type PixelImage } from '../core/pixels';
import { useStore } from '../core/store';
import { NumberRow, Row } from './FieldRow';
import { entriesOf, entryImage } from './Gallery';
import { useGame } from './game';
import { packForMobs } from './mobs';
import { loadPackList, toDataUrl, usePacks, type OpenPack } from './packs';

/** Bilder aus Packs liegen fertig im Projekt. Weil ihre Herkunft dabeisteht, lassen sie sich gegen die eines anderen Packs oder Zustands tauschen. */
const BAKED = new Set(['item', 'plant', 'effect', 'particles']);
/** Alle Packs, aus denen ein Bild kommen kann, das oberste zuerst, ganz unten das Spiel selbst. */
export async function packsFor(ref: string): Promise<OpenPack[]> {
  const { game } = useGame.getState();
  return [...(await loadPackList(ref || NO_PACK)), ...(game ? [game] : [])];
}
const itemName = (entry: string) => (entry.startsWith('item/') ? entry.slice(5) : '');
/** Ein Zustand zählt als vorhanden, sobald ihn irgendeines der Packs kennt. */
export const statesIn = (packs: OpenPack[], entry: string): ItemState[] => (itemName(entry) ? statesOf(itemName(entry), (t) => packs.some((p) => p.has(t))) : []);

export interface Baked { image: PixelImage; name: string; entry: GalleryEntry; pack: OpenPack }
/** Das Bild zu einer Herkunft. Was das oberste Pack nicht hat, kommt wie im Spiel aus dem darunter. */
export async function bake(packs: OpenPack[], from: ImageSource): Promise<Baked | null> {
  const found = packs.map((pack) => ({ pack, entry: entriesOf(pack).find((e) => e.id === from.entry) })).find((f) => f.entry);
  if (!found) return null;
  const { pack } = found, entry = found.entry!, states = statesIn(packs, from.entry), state = from.state ? states.find((s) => s.key === from.state) : undefined;
  if (!state || state === states[0]) return { image: await entryImage(pack, entry), name: entry.label, entry, pack };
  const parts = (await Promise.all(state.textures.map(async (t) => packs.find((p) => p.has(t))!.image(t)))).filter((i): i is PixelImage => !!i);
  return parts.length ? { image: parts.reduce((a, b) => overlayImage(a, b)), name: `${entry.label} (${state.label})`, entry, pack } : null;
}
/** Graue Bilder färbt das Spiel ein, zum Beispiel Zauberpartikel. */
export function isGray({ data }: PixelImage): boolean {
  let n = 0, colored = 0;
  for (let i = 0; i < data.length; i += 4) if (data[i + 3] > 12) { n++; if (Math.max(data[i], data[i + 1], data[i + 2]) - Math.min(data[i], data[i + 1], data[i + 2]) > 14) colored++; }
  return n > 0 && colored < n * 0.05;
}
const kindOf = (n: SceneNode) => (n.type === 'item' ? 'item' : n.type === 'plant' ? 'plant' : 'sprite') as 'item' | 'plant' | 'sprite';
/** Tauscht nur das Bild. Haltung, Farben und alles andere bleiben, wie sie eingestellt sind. */
function swap(doc: Doc, id: string, b: Baked, from: ImageSource, more: Record<string, PropValue> = {}): Doc {
  const n = doc.nodes[id], [next, image] = withImage(doc, { name: b.name, data: toDataUrl(b.image), kind: kindOf(n), from });
  return updateNode(next, id, { props: { ...n.props, image, ...(kindOf(n) === 'sprite' && { tint: isGray(b.image) }), ...more } });
}

/* ---------- Herkunft ---------- */
async function pixelsOf(data: string): Promise<PixelImage> {
  const img = new Image();
  img.src = data;
  await img.decode();
  const { naturalWidth: width, naturalHeight: height } = img, ctx = Object.assign(document.createElement('canvas'), { width, height }).getContext('2d', { willReadFrequently: true })!;
  ctx.drawImage(img, 0, 0);
  return { width, height, data: ctx.getImageData(0, 0, width, height).data };
}
const same = (a: PixelImage, b: PixelImage) => a.width === b.width && a.height === b.height && a.data.every((v, i) => { const k = i - (i % 4) + 3; return (a.data[k] < 13 && b.data[k] < 13) || Math.abs(v - b.data[i]) < 9; });
const guessed = new Map<string, ImageSource>();
/** Bilder aus Projekten vor Version 2.13 kennen ihre Herkunft nicht. Gleicher Name und gleiche Bildpunkte verraten sie; eigene PNGs bleiben dadurch unberührt. */
export async function sourceOf(n: SceneNode, doc: Doc): Promise<ImageSource | null> {
  const asset = BAKED.has(n.type) ? doc.assets[n.props.image as string] : undefined;
  if (!asset) return null;
  if (asset.from) return asset.from;
  const { game } = useGame.getState(), { list } = usePacks.getState(), known = guessed.get(asset.data);
  if (known) return known;
  const packs = [...(await Promise.all(list.map((e) => loadPackList(e.ref).then((l) => l[0])))).filter(Boolean), ...(game ? [game] : [])];
  let own: PixelImage | null = null;
  for (const pack of packs) for (const entry of entriesOf(pack)) {
    // Zustände standen früher unter ihrem eigenen Namen in der Auswahl.
    const options = [{ state: '', label: entry.label }, ...statesIn([pack], entry.id).slice(entry.shelf === 'item' ? 0 : Infinity).map((s, i) => ({ state: i ? s.key : '', label: germanName(s.textures[0].slice(5)) }))];
    for (const o of options) {
      if (o.label !== asset.name) continue;
      const from = { entry: entry.id, state: o.state, pack: pack === game ? NO_PACK : pack.ref }, b = await bake([pack], from).catch(() => null);
      if (b && same((own ??= await pixelsOf(asset.data)), await pixelsOf(toDataUrl(b.image)))) { guessed.set(asset.data, from); return from; }
    }
  }
  return null;
}
function useSource(node: SceneNode): ImageSource | null {
  const asset = useStore((s) => s.doc.assets[node.props.image as string]), [found, set] = useState<{ data: string; from: ImageSource | null }>(), game = useGame((s) => s.game), list = usePacks((s) => s.list);
  useEffect(() => {
    if (!asset || asset.from) return;
    let alive = true;
    void sourceOf(node, useStore.getState().doc).then((from) => { if (alive) set({ data: asset.data, from }); });
    return () => { alive = false; };
  }, [asset, game, list]);
  return !asset ? null : asset.from ?? (found?.data === asset.data ? found.from : null);
}

/* ---------- Ändern ---------- */
let order = 0;
const latest = new Map<string, number>();
async function change(id: string, from: ImageSource, key: string) {
  const turn = ++order;
  latest.set(id, turn);
  const b = await bake(await packsFor(from.pack), from).catch(() => null);
  // Wer schnell am Regler zieht, bekommt nur das letzte Bild.
  if (latest.get(id) !== turn) return;
  if (!b) return alert('Dieses Bild gibt es dort nicht. Es bleibt beim bisherigen.');
  useStore.getState().apply((d) => (d.nodes[id] ? swap(d, id, b, from) : d), `${id}.${key}`);
}

/** Womit die einfachen Vorlagen im Texturepack heißen. Selbst gefärbte bleiben, wie sie sind. */
const TEMPLATES: Record<string, string> = { sword: 'diamond_sword', pickaxe: 'diamond_pickaxe', axe: 'diamond_axe', shovel: 'diamond_shovel', arrow: 'arrow', torch: 'torch', apple: 'apple', gem: 'diamond' };
const templateSource = (n: SceneNode, pack: string): ImageSource | null => (n.type === 'item' && !n.props.image && TEMPLATES[n.props.template as string] && (n.props.color === '#4fc7cf' || !/^(sword|pickaxe|axe|shovel|arrow|gem)$/.test(n.props.template as string)) ? { entry: `item/${TEMPLATES[n.props.template as string]}`, state: '', pack } : null);

/** Alles im Projekt, was Texturen aus einem Pack zeigen kann, bekommt dieses. */
export async function packForAll(ref: string) {
  const pack = ref || NO_PACK, packs = await packsFor(pack), { doc, apply } = useStore.getState();
  const swaps = (await Promise.all(Object.values(doc.nodes).filter((n) => BAKED.has(n.type)).map(async (n) => {
    const made = templateSource(n, pack), own = made ?? (await sourceOf(n, doc)), from = own && { ...own, pack }, b = from && (await bake(packs, from).catch(() => null));
    return b ? [{ id: n.id, was: n.props.image, b, from: from!, more: made ? { hold: holdFor(made.entry, b.image) } : undefined }] : [];
  }))).flat();
  apply((d) => {
    let next = d;
    for (const n of Object.values(d.nodes)) {
      if (n.type === 'blocks') next = updateNode(next, n.id, { props: { ...n.props, pack: ref } });
      if (n.type === 'character') next = updateNode(next, n.id, { props: { ...n.props, armorPack: ref } });
    }
    for (const s of swaps) if (next.nodes[s.id]?.props.image === s.was) next = swap(next, s.id, s.b, s.from, s.more);
    return next;
  });
  packForMobs(ref);
}
export const usesPacks = (n: SceneNode) => n.type === 'blocks' || n.type === 'character' || !!n.mob || BAKED.has(n.type);

/* ---------- Felder unter der Bildauswahl ---------- */
/** Zustand und Texturepack eines einzelnen Objekts. */
export function SourceRows({ node, disabled }: { node: SceneNode; disabled: boolean }) {
  const from = useSource(node), { list } = usePacks(), game = useGame((s) => s.game), [packs, setPacks] = useState<OpenPack[]>([]);
  useEffect(() => {
    let alive = true;
    if (from) void packsFor(from.pack).then((p) => { if (alive) setPacks(p); });
    return () => { alive = false; };
  }, [from?.pack, list, game]);
  const states = useMemo(() => (from ? statesIn(packs, from.entry) : []), [packs, from?.entry]);
  // Pflanzen wachsen: Jede Stufe ist ein eigener Eintrag.
  const stages = useMemo(() => {
    const stem = from && stageOf(from.entry)?.[0];
    return stem ? [...new Set(packs.flatMap((p) => entriesOf(p).map((e) => e.id)))].flatMap((id) => { const s = stageOf(id); return s?.[0] === stem ? [[id, s[1]] as const] : []; }).sort((a, b) => a[1] - b[1]) : [];
  }, [packs, from?.entry]);
  if (!from) return null;
  const at = Math.max(0, states.findIndex((s) => s.key === from.state)), go = (i: number) => void change(node.id, { ...from, state: i ? states[i].key : '' }, 'state'), step = stages.findIndex(([id]) => id === from.entry);
  const known = from.pack === NO_PACK ? !!game : list.some((e) => e.id === packIdOf(from.pack));
  return (
    <div className="image-source">
      {states.length > 1 && (states.length <= 8
        ? <div className="states" role="group" aria-label="Zustand">{states.map((s, i) => <button key={s.key} aria-pressed={i === at} disabled={disabled} onClick={() => go(i)}>{s.label}</button>)}</div>
        : <Row label={states[1].label.replace(/ \d+$/, '')}><NumberRow field={{ key: 'state', label: 'Zustand', kind: 'number', default: 1, min: 1, max: states.length, step: 1 }} value={at + 1} name="Zustand" disabled={disabled} onChange={(n) => go(Math.round(n) - 1)} /></Row>)}
      {stages.length > 1 && <Row label="Wachstum"><NumberRow field={{ key: 'stage', label: 'Wachstum', kind: 'number', default: stages.length, min: 1, max: stages.length, step: 1 }} value={step + 1} name="Wachstum" disabled={disabled} onChange={(n) => void change(node.id, { ...from, entry: stages[Math.round(n) - 1][0] }, 'stage')} /></Row>}
      <Row label="Texturepack">
        <select aria-label="Texturepack" disabled={disabled} value={known ? list.find((e) => e.id === packIdOf(from.pack))?.ref ?? from.pack : from.pack} onChange={(e) => void change(node.id, { ...from, pack: e.target.value }, 'pack')}>
          {list.map((e) => <option key={e.id} value={e.ref}>{e.name}</option>)}
          {game && <option value={NO_PACK}>Minecraft (Original)</option>}
          {!known && <option value={from.pack}>{from.pack === NO_PACK ? 'Minecraft (fehlt)' : `${packNameOf(from.pack)} (fehlt)`}</option>}
        </select>
      </Row>
    </div>
  );
}
