import { Matrix4, Vector3 } from 'three';
import { boundsOf, insertNode, localPoint, uniqueName, updateNode, worldMatrix, type Asset, type Doc } from './doc';
import { createNode, newId, type CubeData, type CubeFace, type SceneNode, type Vec3 } from './nodes';

export const DIRECTIONS = ['north', 'east', 'south', 'west', 'up', 'down'] as const;
export type Direction = (typeof DIRECTIONS)[number];

export type BbFile =
  | { kind: 'skin'; name: string; data: string; slim: boolean }
  | { kind: 'model'; name: string; assets: Record<string, Asset>; tree: BbNode[]; warnings: string[] };

/** Koordinaten wie in Blockbench: absolut und in Pixeln. */
interface BbNode { name: string; visible: boolean; origin: Vec3; rotation: Vec3; cube?: CubeData; children: BbNode[] }

type Raw = Record<string, any>;
const isObj = (v: unknown): v is Raw => typeof v === 'object' && v !== null && !Array.isArray(v);
const vec = (v: unknown, fallback: Vec3): Vec3 => (Array.isArray(v) && v.length >= 3 && v.slice(0, 3).every(Number.isFinite) ? [v[0], v[1], v[2]] : fallback);
const text = (v: unknown, fallback: string) => (typeof v === 'string' && v.trim() ? v.trim() : fallback);
const list = (v: unknown): any[] => (Array.isArray(v) ? v : []);

/** Breite und Höhe stehen bei PNG immer an derselben Stelle im Kopf. */
export function pngSize(data: string): [number, number] | null {
  const match = /^data:image\/png;base64,(.+)$/s.exec(data);
  if (!match) return null;
  try {
    const b = atob(match[1].slice(0, 32));
    if (b.slice(1, 4) !== 'PNG') return null;
    const int = (i: number) => [0, 1, 2, 3].reduce((n, k) => n * 256 + b.charCodeAt(i + k), 0);
    return int(16) > 0 && int(20) > 0 ? [int(16), int(20)] : null;
  } catch { return null; }
}

/** Ältere Box-UV-Modelle speichern teils nur die Ecke des Abwicklungsnetzes. */
function boxUv(size: Vec3, [u, v]: number[], mirror: boolean): Record<Direction, number[]> {
  const [w, h, d] = size.map(Math.floor);
  const faces: Record<Direction, number[]> = {
    east: [u, v + d, u + d, v + d + h], north: [u + d, v + d, u + d + w, v + d + h],
    west: [u + d + w, v + d, u + 2 * d + w, v + d + h], south: [u + 2 * d + w, v + d, u + 2 * d + 2 * w, v + d + h],
    up: [u + d + w, v + d, u + d, v], down: [u + d + 2 * w, v, u + d + w, v + d],
  };
  if (mirror) {
    [faces.east, faces.west] = [faces.west, faces.east];
    for (const f of Object.values(faces)) [f[0], f[2]] = [f[2], f[0]];
  }
  return faces;
}

export function parseBbmodel(source: string, fileName: string): BbFile {
  if (source.startsWith('<lz>')) throw new Error('Das Modell ist komprimiert gespeichert. Bitte in Blockbench ohne Komprimierung speichern.');
  let raw: unknown;
  try { raw = JSON.parse(source); } catch { throw new Error('Die Datei ist kein gültiges Blockbench-Projekt.'); }
  if (!isObj(raw) || !isObj(raw.meta)) throw new Error('Die Datei ist kein gültiges Blockbench-Projekt.');
  const name = text(raw.name, fileName.replace(/\.bbmodel$/i, '') || 'Modell');
  const textures = list(raw.textures).filter(isObj);

  if (raw.meta.model_format === 'skin') {
    const data = textures[0]?.source;
    if (typeof data !== 'string' || !pngSize(data)) throw new Error('In dieser Skin-Datei ist keine Textur eingebettet.');
    return { kind: 'skin', name, data, slim: /alex|slim/i.test(String(raw.skin_model ?? '')) };
  }

  const warnings: string[] = [];
  const assets: Record<string, Asset> = {};
  const res = isObj(raw.resolution) ? raw.resolution : {};
  const loaded = textures.map((t) => {
    const size = typeof t.source === 'string' ? pngSize(t.source) : null;
    if (!size) { warnings.push(`Die Textur „${text(t.name, 'ohne Namen')}“ ist nicht als PNG eingebettet und fehlt.`); return null; }
    const id = newId();
    assets[id] = { name: text(t.name, name), data: t.source, kind: 'texture' };
    const w = t.uv_width || res.width || 16, h = t.uv_height || res.height || 16;
    // Animierte Texturen stapeln ihre Einzelbilder untereinander; benutzt wird das erste.
    const frames = Math.max(1, Math.round(size[1] / size[0] / (h / w)));
    return { id, w, h: h * frames };
  });
  const textureOf = (ref: unknown) => {
    const i = typeof ref === 'number' ? ref : textures.findIndex((t) => t.uuid === ref || t.id === ref);
    return loaded[i] ?? null;
  };

  const skipped = new Map<string, number>();
  let empty = 0, index = 0;
  const elements = new Map<string, BbNode>();
  for (const e of list(raw.elements).filter(isObj)) {
    const type = text(e.type, 'cube');
    if (type !== 'cube') { skipped.set(type, (skipped.get(type) ?? 0) + 1); continue; }
    const from = vec(e.from, [0, 0, 0]), to = vec(e.to, [0, 0, 0]), origin = vec(e.origin, [0, 0, 0]), rotation = vec(e.rotation, [0, 0, 0]);
    const size = to.map((n, i) => n - from[i]) as Vec3;
    const inflate = Number.isFinite(e.inflate) ? e.inflate : 0;
    const stretch = vec(e.stretch, [1, 1, 1]);
    const fallback = e.box_uv && !isObj(e.faces) ? boxUv(size, list(e.uv_offset).length === 2 ? e.uv_offset : [0, 0], !!e.mirror_uv) : null;
    const faces: CubeData['faces'] = {};
    for (const [d, axis] of [['north', 2], ['south', 2], ['east', 0], ['west', 0], ['up', 1], ['down', 1]] as const) {
      const f: Raw | undefined = fallback ? { uv: fallback[d], texture: 0 } : isObj(e.faces) && isObj(e.faces[d]) ? e.faces[d] : undefined;
      // texture: null heißt in Blockbench „Fläche gelöscht“.
      if (!f || f.texture === null) continue;
      if (size.some((n, i) => i !== axis && n + 2 * inflate === 0)) continue;
      const tex = textureOf(f.texture);
      const uv = list(f.uv);
      if (tex && (uv.length !== 4 || !uv.every(Number.isFinite) || uv[0] === uv[2] || uv[1] === uv[3])) continue;
      const face: CubeFace = { asset: tex?.id ?? '', uv: tex ? [uv[0] / tex.w, uv[1] / tex.h, uv[2] / tex.w, uv[3] / tex.h] : [0, 0, 1, 1], turn: ((Math.round((f.rotation || 0) / 90) % 4) + 4) % 4 };
      faces[d] = face;
    }
    if (!Object.keys(faces).length) { empty++; continue; }

    // Viele Modelle legen Flächen genau aufeinander. Ein unsichtbar kleiner, je Teil anderer Zuschlag verhindert Flimmern.
    const grow = inflate + (index++ % 12) * 0.006;
    const rotAxis = rotation.findIndex((r) => r !== 0);
    const rescale = e.rescale && rotAxis >= 0 ? 1 / Math.cos((rotation[rotAxis] * Math.PI) / 180) : 1;
    const corner = (dir: 1 | -1) => [0, 1, 2].map((i) => {
      const mid = (from[i] + to[i]) / 2, half = (size[i] / 2 + grow) * stretch[i];
      return (mid + dir * half - origin[i]) * (i === rotAxis ? 1 : rescale);
    }) as Vec3;
    elements.set(String(e.uuid), {
      name: text(e.name, 'cube'), visible: e.visibility !== false, origin, rotation, children: [], cube: { min: corner(-1), max: corner(1), faces },
    });
  }

  // Ab Format 5 stehen die Gruppendaten getrennt vom Outliner, vorher direkt darin.
  const groups = new Map(list(raw.groups).filter(isObj).map((g) => [g.uuid, g]));
  const used = new Set<string>();
  const applyGroupRotation = raw.meta.model_format !== 'java_block';
  const read = (entry: unknown): BbNode[] => {
    if (typeof entry === 'string') {
      const el = elements.get(entry);
      if (!el || used.has(entry)) return [];
      used.add(entry);
      return [el];
    }
    if (!isObj(entry)) return [];
    const g: Raw = { ...groups.get(entry.uuid), ...entry };
    const children = list(entry.children).flatMap(read);
    if (!children.length) return [];
    return [{
      name: text(g.name, 'Gruppe'), visible: g.visibility !== false, origin: vec(g.origin, [0, 0, 0]),
      rotation: applyGroupRotation ? vec(g.rotation, [0, 0, 0]) : [0, 0, 0], children,
    }];
  };
  let tree = list(raw.outliner).flatMap(read);
  for (const [id, el] of elements) if (!used.has(id)) tree.push(el);
  // Eine einzige Gruppe um alles herum wäre nur eine Ebene ohne Nutzen.
  if (tree.length === 1 && !tree[0].cube && tree[0].visible && tree[0].rotation.every((r) => r === 0)) tree = tree[0].children;
  if (!tree.length) throw new Error('Das Modell enthält keine sichtbaren Würfel.');

  for (const [type, n] of skipped) warnings.push(`${n} Element(e) vom Typ „${type}“ werden nicht unterstützt und fehlen.`);
  if (empty) warnings.push(`${empty} Würfel ohne sichtbare Fläche wurden weggelassen.`);
  return { kind: 'model', name, assets, tree, warnings };
}

/** Fügt das Modell so ein, dass es mittig auf dem Boden steht und sein Drehpunkt unten in der Mitte liegt. */
export function insertModel(doc: Doc, model: Extract<BbFile, { kind: 'model' }>): { doc: Doc; id: string } {
  const root = createNode('model', { name: uniqueName(doc, model.name) });
  doc = insertNode({ ...doc, assets: { ...doc.assets, ...model.assets } }, root);
  const add = (n: BbNode, parent: string, parentOrigin: Vec3) => {
    const node = createNode(n.cube ? 'cube' : 'group', {
      name: n.name, visible: n.visible, rotation: n.rotation, cube: n.cube,
      position: n.origin.map((o, i) => (o - parentOrigin[i]) / 16) as Vec3,
    });
    doc = insertNode(doc, node, parent);
    for (const c of n.children) add(c, node.id, n.origin);
  };
  for (const n of model.tree) add(n, root.id, [0, 0, 0]);
  const box = boundsOf(doc, [root.id], new Matrix4());
  if (box) {
    const c = box.getCenter(new Vector3());
    doc = setPivot(doc, root.id, new Vector3(c.x, box.min.y, c.z));
    doc = updateNode(doc, root.id, { position: [0, 0, 0] });
  }
  return { doc, id: root.id };
}

/** Bei Tieren aus Minecraft sitzen die Drehpunkte an den Gelenken und bleiben dort. */
export const canMovePivot = (n: SceneNode) => !n.mob && !n.rig && (n.type === 'model' || n.type === 'group' || n.type === 'cube');

/** Verlegt den Drehpunkt an eine Weltposition, ohne dass sich sichtbar etwas bewegt. */
export function setPivot(doc: Doc, id: string, world: Vector3): Doc {
  const node = doc.nodes[id];
  if (!canMovePivot(node)) return doc;
  const shift = world.clone().applyMatrix4(worldMatrix(doc, id).invert()).toArray();
  const minus = (v: Vec3, by: number) => v.map((n, i) => n - shift[i] * by) as Vec3;
  doc = updateNode(doc, id, {
    position: localPoint(doc, node.parent, world),
    ...(node.cube && { cube: { ...node.cube, min: minus(node.cube.min, 16), max: minus(node.cube.max, 16) } }),
  });
  for (const c of node.children) doc = updateNode(doc, c, { position: minus(doc.nodes[c].position, 1) });
  return doc;
}

export function centerPivot(doc: Doc, id: string): Doc {
  const own = worldMatrix(doc, id);
  const box = boundsOf(doc, [id], own.clone().invert());
  return box ? setPivot(doc, id, box.getCenter(new Vector3()).applyMatrix4(own)) : doc;
}
