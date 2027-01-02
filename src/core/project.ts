import { readMobFace } from './mobFace';
import { DIRECTIONS } from './bbmodel';
import { blockDef, cellAt, cellKey, isShape, materialOf, MAX_CELLS, type Cells } from './blocks';
import { isPackRef } from './pack';
import { isOrigin } from './packBlocks';
import { checkBiomes } from './biomes';
import { readThings, skinAsset, skinsOf } from './things';
import { readCracks } from './cracks';
import { pivotOf } from './character';
import { splitLeather } from './armor';
import type { Asset, Doc } from './doc';
import type { Dot } from './billboards';
import { WORLD_FIELDS, type World } from './world';
import { readLook } from './look';
import { mix, rgb } from './pixels';
import { readOutput } from './output';
import { safeScale } from './math';
import { PART_DEFS, PARTS, type Part } from './skin';
import { NODE_DEFS, readField, type CubeData, type Field, type MobFx, type PropValue, type SceneNode, type Vec3 } from './nodes';

const FORMAT = 'mc-render-studio';
const VERSION = 15;

/** Kennungen aller Bilder, die diese Objekte zeigen. Es können auch andere Texte darunter sein. */
export const usedAssets = (nodes: SceneNode[]): Set<unknown> => new Set(nodes.flatMap((n) => [
  ...Object.values(n.props), ...(n.things ? skinsOf(n.things).map(skinAsset) : []), ...Object.values(n.cube?.faces ?? {}).map((f) => f.asset), ...new Set(Object.values(n.cells ?? {}).map(materialOf)), ...(n.mob?.fx ?? []).map((f) => f.asset),
]));

/** Nicht mehr benutzte Bilder bleiben fürs Undo im Speicher, landen aber nicht in der Datei. */
export function serialize(doc: Doc): string {
  const used = usedAssets(Object.values(doc.nodes)).add(doc.world.image).add(doc.world.sky);
  const assets = Object.fromEntries(Object.entries(doc.assets).filter(([id]) => used.has(id)));
  const nodes = Object.fromEntries(Object.entries(doc.nodes).map(([id, n]) => [id, n.cells ? { ...n, cells: packCells(n.cells) } : n.mob?.fx ? { ...n, mob: { ...n.mob, fx: n.mob.fx.map((f) => ({ ...f, dots: f.dots.map(packDot).join(' ') })) } } : n]));
  return JSON.stringify({ format: FORMAT, version: VERSION, ...doc, nodes, assets }, null, 2);
}

/** In der Datei steht je Sorte eine Zeile mit allen Stellen, das spart viel Platz. */
function packCells(cells: Cells) {
  const out: Record<string, string> = {}, lists: Record<string, string[]> = {};
  for (const [at, m] of Object.entries(cells)) (lists[m] ??= []).push(at);
  for (const m in lists) out[m] = lists[m].join(' ');
  return out;
}

/** Ein Partikel als Zahlenreihe: Ort, Breite, Höhe, Drehung, Bild, Farbe */
const packDot = (d: Dot) => [...d.at, d.width, d.height, d.roll, d.frame, ...d.color].map((n) => Math.round(n * 1000) / 1000).join();
const MAX_DOTS = 20000;
function readFx(v: unknown, assets: Record<string, Asset>): MobFx[] {
  return (Array.isArray(v) ? v : []).slice(0, 50).flatMap((f) => {
    if (!isObj(f) || typeof f.asset !== 'string' || !Object.hasOwn(assets, f.asset) || typeof f.dots !== 'string' || !Number.isInteger(f.count) || (f.count as number) < 1 || (f.count as number) > 500) return [];
    const dots = f.dots.split(' ').slice(0, MAX_DOTS).map((d) => d.split(',').map(Number)).filter((n) => n.length === 11 && n.every(Number.isFinite) && Number.isInteger(n[6]) && n[6] >= 0 && n[6] < (f.count as number)).map((n): Dot => ({ at: [n[0], n[1], n[2]], width: n[3], height: n[4], roll: n[5], frame: n[6], color: [n[7], n[8], n[9], n[10]] }));
    return dots.length ? [{ asset: f.asset, count: f.count as number, lit: f.lit === true, dots }] : [];
  });
}
function readCells(v: unknown, assets: Record<string, Asset>): Cells {
  const out: Cells = {};
  let count = 0;
  for (const [m, list] of Object.entries(isObj(v) ? v : {})) {
    if (typeof list !== 'string') continue;
    const [material, shape = '', origin = ''] = m.split('|');
    const block = (blockDef(material) || Object.hasOwn(assets, material) ? material : 'stone') + (isShape(shape) ? `|${shape}` : '') + (isOrigin(origin) ? `${isShape(shape) ? '' : '|'}|${origin}` : '');
    for (const at of list.split(' ')) if (/^-?\d{1,3},-?\d{1,3},-?\d{1,3}$/.test(at) && count++ < MAX_CELLS) out[cellKey(cellAt(at))] = block;
  }
  return out;
}

const isObj = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v);
const str = (v: unknown, fallback: string) => (typeof v === 'string' && v.trim() ? v : fallback);
const vec = (v: unknown, fallback: Vec3): Vec3 =>
  Array.isArray(v) && v.length === 3 && v.every(Number.isFinite) ? [v[0], v[1], v[2]] : fallback;

function readProp(f: Field, v: unknown, assets: Record<string, Asset>): PropValue {
  if (f.kind === 'asset') return typeof v === 'string' && Object.hasOwn(assets, v) ? v : f.default;
  return readField(f, v);
}

function readAssets(v: unknown): Record<string, Asset> {
  return Object.fromEntries(Object.entries(isObj(v) ? v : {}).flatMap(([id, a]) =>
    isObj(a) && typeof a.data === 'string' && /^data:image\/(png|jpeg|webp|vnd\.radiance);base64,/.test(a.data) ? [[id, { name: str(a.name, 'Bild'), data: a.data, kind: (['texture', 'backdrop', 'glow', 'item', 'block', 'plant', 'sprite', 'head'] as const).find((k) => k === a.kind) ?? 'skin' as const, ...readFrom(a.from) }]] : []));
}

/** Ohne brauchbare Herkunft bleibt es ein gewöhnliches Bild. */
const readFrom = (v: unknown): Pick<Asset, 'from'> => (isObj(v) && typeof v.entry === 'string' && /^[a-z]+\/[\w.\/+-]{1,120}$/.test(v.entry) && isPackRef(v.pack) ? { from: { entry: v.entry, pack: v.pack, state: typeof v.state === 'string' ? v.state.slice(0, 300) : '' } } : {});

function readCube(v: unknown, assets: Record<string, Asset>): CubeData {
  const bad = () => new Error('Ein Modell in der Projektdatei ist beschädigt.');
  const numbers = (x: unknown, n: number): x is number[] => Array.isArray(x) && x.length === n && x.every(Number.isFinite);
  if (!isObj(v) || !numbers(v.min, 3) || !numbers(v.max, 3) || !isObj(v.faces)) throw bad();
  const faces: CubeData['faces'] = {};
  for (const d of DIRECTIONS) {
    const f = v.faces[d];
    if (f === undefined) continue;
    if (!isObj(f) || !numbers(f.uv, 4) || ![0, 1, 2, 3].includes(f.turn as number)) throw bad();
    faces[d] = { asset: typeof f.asset === 'string' && Object.hasOwn(assets, f.asset) ? f.asset : '', uv: f.uv as [number, number, number, number], turn: f.turn as number };
  }
  return { min: v.min as Vec3, max: v.max as Vec3, faces };
}

const isVec = (v: unknown): v is Vec3 => Array.isArray(v) && v.length === 3 && v.every(Number.isFinite);
/** Ist die Beschreibung unbrauchbar, bleibt das Tier ein gewöhnliches Modell. */
function readMob(v: unknown, assets: Record<string, Asset>): Pick<SceneNode, 'mob'> {
  const [look] = isObj(v) ? readThings([v.look]) : [], fx = isObj(v) ? readFx(v.fx, assets) : [], face = isObj(v) ? readMobFace(v.face) : null;
  return isObj(v) && look?.kind === 'mob' && typeof look.id === 'string' ? { mob: { look, pack: isPackRef(v.pack) ? v.pack : '', parts: Array.isArray(v.parts) ? v.parts.filter((p) => typeof p === 'string') : [], ...(fx.length && { fx }), ...(Number.isFinite(v.unit) && (v.unit as number) > 0 && { unit: v.unit as number }), ...(face && { face }) } } : {};
}
const readRig = (v: unknown): Pick<SceneNode, 'rig'> => (isObj(v) && typeof v.key === 'string' && Array.isArray(v.rest) && v.rest.length === 3 && v.rest.every(isVec) ? { rig: { key: v.key, rest: v.rest as [Vec3, Vec3, Vec3] } } : {});

/** Jede Figur braucht genau ihre sechs Körperteile an der richtigen Stelle. */
function checkCharacters(nodes: Record<string, SceneNode>) {
  const seen = new Set<string>();
  for (const n of Object.values(nodes)) {
    if (n.type !== 'bone') continue;
    const part = n.props.part as Part;
    const up = n.parent ? nodes[n.parent] : null;
    const upOk = PART_DEFS[part].parent === 'body' ? up?.type === 'bone' && up.props.part === 'body' : up?.type === 'character';
    const owner = upOk && (up!.type === 'character' ? up! : nodes[up!.parent!]);
    if (!owner || seen.has(owner.id + part)) throw new Error('Eine Figur in der Projektdatei ist beschädigt.');
    seen.add(owner.id + part);
  }
  const count = Object.values(nodes).filter((n) => n.type === 'character').length;
  if (seen.size !== count * PARTS.length) throw new Error('Eine Figur in der Projektdatei ist beschädigt.');
}

function readWorld(v: unknown, assets: Record<string, Asset>): World {
  const w = isObj(v) ? v : {};
  return Object.fromEntries(WORLD_FIELDS.map((f) => [f.key, readProp(f, w[f.key], assets)])) as unknown as World;
}

/** Liest eine Projektdatei. Fehlende Werte werden ergänzt, eine kaputte Struktur wird abgelehnt. */
export function parseProject(text: string): Doc {
  let data: unknown;
  try { data = JSON.parse(text); } catch { throw new Error('Die Datei ist kein gültiges JSON.'); }
  if (!isObj(data) || data.format !== FORMAT) throw new Error('Das ist keine Projektdatei von MC Render Studio.');
  if (typeof data.version !== 'number' || data.version > VERSION)
    throw new Error('Das Projekt stammt aus einer neueren Version des Tools.');
  if (!isObj(data.nodes) || !Array.isArray(data.roots)) throw new Error('Die Projektdatei ist unvollständig.');

  const assets = readAssets(data.assets);
  const source = data.nodes;
  const nodes: Record<string, SceneNode> = {};
  // Den Baum von oben ablaufen: So fallen Zyklen und doppelte Verweise sofort auf.
  const visit = (id: unknown, parent: string | null): string => {
    if (typeof id !== 'string' || !Object.hasOwn(source, id) || Object.hasOwn(nodes, id))
      throw new Error('Die Objekt-Hierarchie der Projektdatei ist beschädigt.');
    const raw = source[id];
    if (!isObj(raw) || typeof raw.type !== 'string' || !Object.hasOwn(NODE_DEFS, raw.type))
      throw new Error('Die Projektdatei enthält einen unbekannten Objekttyp.');
    const type = raw.type as SceneNode['type'];
    const def = NODE_DEFS[type];
    const props = splitLeather(isObj(raw.props) ? raw.props : {});
    nodes[id] = {
      id, type, parent, children: [],
      name: str(raw.name, def.label),
      visible: raw.visible !== false,
      locked: raw.locked === true,
      position: vec(raw.position, type === 'bone' && PARTS.includes(props.part as Part) ? pivotOf(props.part as Part) : [0, 0, 0]),
      rotation: vec(raw.rotation, [0, 0, 0]),
      scale: safeScale(vec(raw.scale, [1, 1, 1])),
      props: Object.fromEntries(def.fields.map((f) => [f.key, readProp(f, props[f.key], assets)])),
      ...(type === 'blocks' && { cells: readCells(raw.cells, assets), ...(Array.isArray(raw.things) && raw.things.length && { things: readThings(raw.things) }), ...(raw.cracks !== undefined && { cracks: readCracks(raw.cracks, readCells(raw.cells, assets)) }), ...(raw.biomes !== undefined && { biomes: checkBiomes(raw.biomes) ?? undefined }) }),
      ...(type === 'cube' && { cube: readCube(raw.cube, assets) }),
      ...(type === 'model' && readMob(raw.mob, assets)), ...((type === 'cube' || type === 'group') && readRig(raw.rig)), ...(type === 'model' && raw.gear === true && { gear: true as const }),
    };
    nodes[id].children = (Array.isArray(raw.children) ? raw.children : []).map((c) => visit(c, id));
    return id;
  };
  const roots = data.roots.map((id) => visit(id, null));
  checkCharacters(nodes);
  // Vor Version 6 zielten Spotlichter immer entlang ihrer Drehung.
  if (data.version < 6) for (const n of Object.values(nodes)) if (n.type === 'spot') n.props.aim = false;
  // Bis Version 14 waren Effekte Körper aus Würfeln, und die Sonne hatte zwei feste Ringe. Alte Bilder sollen gleich bleiben.
  if (data.version < 15) for (const n of Object.values(nodes)) {
    if (n.type === 'effect') n.props.style = '3d';
    if (n.type === 'particles') n.props.look = 'cube';
    if (n.type === 'moon') {
      const ring = (t: number) => '#' + mix(rgb(n.props.color as string), [60, 80, 130], t).map((v) => v.toString(16).padStart(2, '0')).join('');
      Object.assign(n.props, { ring1Width: 2, ring1Color: ring(0.08), ring1Alpha: 100, ring2Width: 1, ring2Color: ring(0.2), ring2Alpha: 100, ring3Width: 0 });
    }
  }
  return { name: str(data.name, 'Unbenannt'), nodes, roots, world: readWorld(data.world, assets), look: readLook(data.look), output: readOutput(data.output, (id) => nodes[id]?.type === 'camera'), assets };
}
