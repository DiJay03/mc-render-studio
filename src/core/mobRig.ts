import { Euler, Matrix4, Quaternion, Vector3 } from 'three';
import { CORNERS } from './cubeGeometry';
import { flatten, insertNode, isInside, moveNodes, uniqueName, updateNode, type Doc } from './doc';
import { degFromQuat, quatFromDeg, safeScale, tidyVec } from './math';
import { cubePanels, findPart, type Part } from './mobModels';
import { partLabel } from './mobNames';
import type { Mob, MobPieces, Shape } from './mobs';
import { createNode, newId, type CubeData, type SceneNode, type Vec3 } from './nodes';
import { blankAt, hazy, hazyAt } from './panels';
import type { FxSheet } from './mobFx';
import { overlayImage, type PixelImage } from './pixels';
import { place, Pose, type Panel } from './shapes';

/** Ein Tier als Baum aus Gelenken und Quadern, im Maß der Szene. Daraus werden normale Gruppen und Würfel. */
export interface RigFace { image: PixelImage; uv: [number, number, number, number]; turn: number }
export interface RigCube { min: Vec3; max: Vec3; faces: Partial<Record<Side, RigFace>>; lit: boolean }
export interface RigNode { key: string; name: string; rest: [Vec3, Vec3, Vec3]; cubes: (RigCube & { key: string })[]; kids: RigNode[]; /** So viele Maßeinheiten ist ein Modellpixel groß */ unit?: number }
type Side = keyof CubeData['faces'];

const ONE: Vec3 = [1, 1, 1], RAD = Math.PI / 180;
const localOf = (p: Pick<Part, 'at' | 'rot' | 'scale'>) => new Matrix4().compose(new Vector3(...(p.at as Vec3)), new Quaternion().setFromEuler(new Euler(p.rot[0], p.rot[1], p.rot[2], 'ZYX')), new Vector3(...(p.scale as Vec3)));
const alike = (a: Part | Branch, b: Part) => [...a.at, ...a.rot, ...a.scale].every((v, i) => Math.abs(v - [...b.at, ...b.rot, ...b.scale][i]) < 1e-4);
const drawn = (p: Part, draw: boolean, only?: RegExp): boolean => !p.hidden && ((draw && p.cubes.length > 0) || Object.entries(p.kids).some(([k, v]) => drawn(v, draw || !!only?.test(k), only)));

/** Zwischenschritt im Raum des Spiels: y zeigt nach unten, Orte in Pixeln, Drehungen im Bogenmaß. */
interface Branch { key: string; name: string; at: number[]; rot: number[]; scale: number[]; boxes: { key: string; panels: Panel[]; lit: boolean }[]; kids: Map<string, Branch> }
const branch = (key: string, name: string, p: Pick<Part, 'at' | 'rot' | 'scale'>): Branch => ({ key, name, at: p.at, rot: p.rot, scale: p.scale, boxes: [], kids: new Map() });

/** Sitzt etwas anders am selben Gelenk, bekommt es dort eine eigene Gruppe. */
function joint(old: Branch, part: Part, name: string): Branch {
  if (alike(old, part)) return old;
  const at = new Vector3(), q = new Quaternion(), size = new Vector3(), e = new Euler(), k = `+${name}`;
  localOf(old).invert().multiply(localOf(part)).decompose(at, q, size); e.setFromQuaternion(q, 'ZYX');
  const to = old.kids.get(k) ?? branch(`${old.key}/${k}`, name, { at: at.toArray(), rot: [e.x, e.y, e.z], scale: size.toArray() });
  old.kids.set(k, to);
  return to;
}
/** Legt eine Schicht in den Baum. Gleiche Gelenke teilen sich eine Gruppe, so gehen Fell und Rüstung mit. */
function merge(into: Branch, part: Part, s: Shape, draw: boolean) {
  if (draw) part.cubes.forEach((c, i) => into.boxes.push({ key: `${into.key}#${s.name}${i}`, panels: cubePanels(s.layer, c, s.image, s.grow), lit: !!s.lit }));
  for (const [k, kid] of Object.entries(part.kids)) {
    const on = draw || !!s.only?.test(k), old = into.kids.get(k), body = s.name === 'skin';
    if (!body && !drawn(kid, on, s.only)) continue;
    if (kid.hidden) continue;
    let to = old;
    if (!old) into.kids.set(k, (to = branch(into.key ? `${into.key}/${k}` : k, k, kid)));
    else to = joint(old, kid, s.name);
    merge(to!, kid, s, on);
  }
}

const blank = (q: Panel) => blankAt(q.image, q.uv);
const firm = new WeakMap<PixelImage, PixelImage>();
/** Der Kern eines Schleims ist fest, seine Hülle durchscheinend, und beide teilen sich ein Bild. Feste Quader bekommen eine Fassung ohne halb durchsichtige Punkte. */
function settle(cube: RigCube): RigCube {
  const faces = Object.values(cube.faces), { image } = faces[0];
  if (!hazy(image) || faces.some((f) => hazyAt(f.image, [f.uv[0], f.uv[1], f.uv[2], f.uv[3]]))) return cube;
  let out = firm.get(image);
  if (!out) { const data = new Uint8ClampedArray(image.data); for (let i = 3; i < data.length; i += 4) data[i] = data[i] > 127 ? 255 : 0; firm.set(image, (out = { ...image, data })); }
  return { ...cube, faces: Object.fromEntries(Object.entries(cube.faces).map(([side, f]) => [side, { ...f, image: out }])) };
}
const SIDES: [Side, Side][] = [['west', 'east'], ['down', 'up'], ['north', 'south']];
const corner = (q: Panel, i: number) => q.p.slice(i * 3, i * 3 + 3);
/** Setzt Flächen, die auf den Seiten eines Quaders liegen, zu einem Würfel zusammen; Maße in Blöcken. null = passt nicht. */
function cubeFrom(panels: Panel[]): RigCube | null {
  const all = panels.flatMap((q) => [0, 1, 2, 3].map((i) => corner(q, i))), lo = [0, 1, 2].map((a) => Math.min(...all.map((c) => c[a]))) as Vec3, hi = [0, 1, 2].map((a) => Math.max(...all.map((c) => c[a]))) as Vec3, faces: RigCube['faces'] = {};
  for (const q of panels) {
    const [a, b, , d] = [0, 1, 2, 3].map((i) => corner(q, i)), u = b.map((v, i) => v - a[i]), w = d.map((v, i) => v - a[i]), n = [u[1] * w[2] - u[2] * w[1], u[2] * w[0] - u[0] * w[2], u[0] * w[1] - u[1] * w[0]], l = Math.hypot(...n), axis = n.findIndex((v) => Math.abs(v) > l * 0.9999);
    if (axis < 0 || !l) return null;
    const side = SIDES[axis][n[axis] > 0 ? 1 : 0], at = CORNERS[side].map((c) => [0, 1, 2, 3].findIndex((i) => corner(q, i).every((v, k) => Math.abs(v - (c[k] ? hi : lo)[k]) < 1e-4)));
    if (faces[side] || at.includes(-1) || new Set(at).size < 4) return null;
    const uv = at.map((i) => [q.uv[i * 2], q.uv[i * 2 + 1]]), same = (x: number, y: number) => Math.abs(x - y) < 1e-6;
    // Ecke i zeigt Bildecke (i − turn): links oben, rechts oben, rechts unten, links unten.
    const turn = [0, 1, 2, 3].find((t) => { const [p0, p1, p2, p3] = [0, 1, 2, 3].map((k) => uv[(k + t) % 4]); return same(p0[1], p1[1]) && same(p2[1], p3[1]) && same(p0[0], p3[0]) && same(p1[0], p2[0]); });
    if (turn === undefined) return null;
    faces[side] = { image: q.image, uv: [...uv[turn], ...uv[(2 + turn) % 4]] as RigFace['uv'], turn };
  }
  return { min: lo, max: hi, faces, lit: panels.some((q) => !!q.lit) };
}
/** Blöcke bringen lose Flächen mit. Was einen Quader ergibt, wird einer; schräge Flächen bekommen ein eigenes Gelenk. */
function solidCubes(panels: Panel[], key: string): { cubes: RigNode['cubes']; kids: RigNode[] } {
  const cubes: RigNode['cubes'] = [], kids: RigNode[] = [];
  let open: Panel[] = [], made: RigCube | null = null;
  const flush = () => { if (made) cubes.push({ ...made, key: `${key}#${cubes.length}` }); open = []; made = null; };
  for (const q of panels) {
    const more = cubeFrom([...open, q]);
    if (more) { open.push(q); made = more; continue; }
    flush();
    const alone = cubeFrom([q]);
    if (alone) { open = [q]; made = alone; continue; }
    const [a, b, , d] = [0, 1, 2, 3].map((i) => new Vector3(...(corner(q, i) as Vec3))), x = b.sub(a).normalize(), z = x.clone().cross(d.sub(a)).normalize(), m = new Matrix4().makeBasis(x, z.clone().cross(x), z), turned = cubeFrom(place([q], new Pose(m.clone().setPosition(a).invert())));
    if (turned) kids.push({ key: `${key}/${kids.length}`, name: '', rest: [tidyVec(a.toArray()), degFromQuat(new Quaternion().setFromRotationMatrix(m)), ONE], cubes: [{ ...turned, key: `${key}/${kids.length}#0` }], kids: [] });
  }
  flush();
  return { cubes, kids };
}

export function buildRig({ root, body, shapes, solids, warp }: MobPieces): RigNode[] {
  // Flecken, Kleidung und Beruf liegen auf derselben Form: Ein gemeinsames Bild statt mehrerer Hüllen übereinander.
  const layers: Shape[] = [];
  for (const s of shapes) {
    const same = layers.find((l) => !l.lit && !l.sheer && !l.only && l.layer.root === s.layer.root);
    if (same && !s.lit && !s.sheer && !s.only) same.image = overlayImage(same.image, s.image); else layers.push({ ...s });
  }
  const at = new Vector3(), q = new Quaternion(), size = new Vector3();
  root.m.decompose(at, q, size);
  // Das Spiel steht kopf. Alle Gelenke werden so umgerechnet, dass y nach oben zeigt und eine Drehung von 0 „gerade“ heißt.
  const F = new Matrix4().makeRotationFromQuaternion(q);
  F.elements.forEach((v, i) => { F.elements[i] = Math.round(v); });
  const sign = [0, 5, 10].map((i) => F.elements[i]), straight = sign.every((v) => v !== 0), first = layers[0]?.layer.root;
  const bare = !first || (first.rot.every((v) => Math.abs(v) < 1e-6) && first.scale.every((v) => Math.abs(v - first.scale[0]) < 1e-6) && layers.every((l) => !l.layer.root.cubes.length && alike(l.layer.root, first)));
  const unit = Math.abs(size.x) * (bare && first ? first.scale[0] : 1), turn = (v: number[], by: number) => new Vector3(...(v as Vec3)).applyMatrix4(F).multiplyScalar(by).toArray() as Vec3;
  const origin = bare && first ? new Vector3(...(first.at as Vec3)).divideScalar(16).applyMatrix4(root.m) : at;
  const top = branch('', '', first ?? { at: [0, 0, 0], rot: [0, 0, 0], scale: [1, 1, 1] }), bigger = new Pose(F.clone().scale(new Vector3(unit, unit, unit)));
  for (const s of layers) if (!s.layer.root.hidden) merge(joint(top, s.layer.root, s.name), s.layer.root, s, !s.only);
  const convert = (b: Branch): RigNode => {
    const near = (straight ? b.rot.map((v, i) => (v * sign[i]) / RAD) : [0, 0, 0]) as Vec3, m = F.clone().multiply(new Matrix4().makeRotationFromEuler(new Euler(b.rot[0], b.rot[1], b.rot[2], 'ZYX'))).multiply(F.clone().transpose());
    return {
      key: b.key || 'root', name: b.name || 'root', rest: [tidyVec(turn(b.at, unit / 16)), degFromQuat(new Quaternion().setFromRotationMatrix(m), near), safeScale(tidyVec(turn(b.scale, 1).map(Math.abs) as Vec3))],
      cubes: b.boxes.flatMap(({ key, panels, lit }) => { const seen = place(panels, bigger), cube = cubeFrom(seen); if (!cube) return []; for (const [side, f] of Object.entries(cube.faces)) if (blankAt(f.image, f.uv)) delete cube.faces[side as Side]; return Object.keys(cube.faces).length ? [{ ...settle(cube), lit, key: b.key ? key : `root${key}` }] : []; }),
      kids: [...b.kids.values()].map(convert),
    };
  };
  let out: RigNode[];
  if (bare) out = [...top.kids.values()].map((b) => { const n = convert(b); return { ...n, rest: [tidyVec(n.rest[0].map((v, i) => v + origin.getComponent(i)) as Vec3), n.rest[1], n.rest[2]] }; });
  else { const n = convert(top); out = [{ ...n, rest: [tidyVec(n.rest[0].map((v, i) => v + origin.getComponent(i)) as Vec3), n.rest[1], n.rest[2]] }]; }
  // Blöcke und Items an ihr Körperteil hängen
  const find = (list: RigNode[], name: string): RigNode | undefined => { for (const n of list) { if (n.name === name) return n; const hit = find(n.kids, name); if (hit) return hit; } };
  const count: Record<string, number> = {};
  for (const s of solids) {
    const owner = s.part ? find(out, s.part) : undefined, bone = owner && findPart(body, s.part!, root)!.pose.m.clone().multiply(F.clone().transpose()).scale(new Vector3(1 / unit, 1 / unit, 1 / unit));
    const p = new Vector3(), r = new Quaternion(), k = new Vector3();
    (bone ? bone.invert().multiply(s.pose.m) : s.pose.m.clone()).decompose(p, r, k);
    const sized = place(s.panels, new Pose(new Matrix4().makeScale(k.x, k.y, k.z))), box = [0, 1, 2].map((a) => { const v = sized.flatMap((f) => [0, 1, 2, 3].map((i) => f.p[i * 3 + a])); return (Math.min(...v) + Math.max(...v)) / 2; }) as Vec3, key = `${s.part ?? ''}/=${s.name}${(count[s.name] = (count[s.name] ?? 0) + 1)}`;
    const seen = place(sized, new Pose().move(-box[0], -box[1], -box[2])).filter((f) => !blank(f));
    (owner?.kids ?? out).push({ key, name: s.name, rest: [tidyVec(new Vector3(...box).applyQuaternion(r).add(p).toArray()), degFromQuat(r), ONE], ...solidCubes(seen, key) });
  }
  const full = (n: RigNode): RigNode[] => { const kids = n.kids.flatMap(full); return kids.length || n.cubes.length ? [{ ...n, kids }] : []; };
  return out.flatMap(full).map((n) => ({ ...n, unit })).map((n) => {
    if (!warp) return n;
    const p = new Vector3(), r = new Quaternion(), k = new Vector3(), [a, b, c] = n.rest;
    warp.m.clone().multiply(new Matrix4().compose(new Vector3(...a), quatFromDeg(b), new Vector3(...c))).decompose(p, r, k);
    return { ...n, rest: [tidyVec(p.toArray()), degFromQuat(r, b), safeScale(tidyVec(k.toArray()))] };
  });
}

const keysOf = (rig: RigNode[]): string[] => rig.flatMap((n) => [n.key, ...n.cubes.map((c) => c.key), ...keysOf(n.kids)]);
const same = (a: Vec3, b: Vec3) => a.every((v, i) => Math.abs(v - b[i]) < 1e-5);
const px = (v: Vec3) => v.map((n) => Math.round(n * 16e5) / 1e5) as Vec3;

/** Setzt ein Tier ein oder baut es mit neuem Aussehen um. Was von Hand verstellt, ausgeblendet oder gelöscht wurde, bleibt so. */
export function putMob(doc: Doc, look: Mob, pack: string, rig: RigNode[], dataOf: (i: PixelImage) => string, target: { id: string } | Partial<SceneNode>, sheets: FxSheet[] = []): { doc: Doc; id: string } {
  const assets = { ...doc.assets }, known = new Map(Object.entries(assets).map(([id, a]) => [a.data, id])), images = new Map<PixelImage, string>(), keys = keysOf(rig);
  const assetOf = (i: PixelImage) => {
    let id = images.get(i);
    if (!id) { const data = dataOf(i); id = known.get(data) ?? newId(); images.set(i, id); known.set(data, id); assets[id] ??= { name: partLabel(look.id), data, kind: 'texture' }; }
    return id;
  };
  const fx = sheets.map(({ image, count, lit, dots }) => ({ asset: assetOf(image), count, lit, dots })), mob = { look, pack, parts: keys, ...(fx.length && { fx }), unit: Math.round((rig[0]?.unit ?? 1) * 1e5) / 1e5 };
  let root: SceneNode;
  const old = new Map<string, SceneNode>(), extra = new Map<string, string[]>(), gone = new Set<string>();
  const before = 'id' in target && target.id ? doc.nodes[target.id] : undefined;
  if (before?.mob) {
    const own = flatten(doc, before.children).filter((id) => doc.nodes[id].rig && ownerOf(doc, id) === before.id);
    for (const id of own) old.set(doc.nodes[id].rig!.key, doc.nodes[id]);
    for (const k of before.mob.parts) if (!old.has(k)) gone.add(k);
    // Eigene Objekte an einem Teil, das es nicht mehr gibt, bleiben beim Tier.
    const now = new Set(keys), lost = own.filter((id) => !now.has(doc.nodes[id].rig!.key)).flatMap((id) => doc.nodes[id].children.filter((c) => !doc.nodes[c].rig));
    if (lost.length) doc = moveNodes(doc, lost, before.id);
    for (const id of [before.id, ...own]) { const list = doc.nodes[id].children.filter((c) => !doc.nodes[c].rig); if (list.length) extra.set(doc.nodes[id].rig?.key ?? '', list); }
    const nodes = { ...doc.nodes };
    for (const id of own) delete nodes[id];
    root = { ...doc.nodes[before.id], mob, children: [] };
    doc = { ...doc, nodes };
  } else {
    root = createNode('model', { ...target, name: uniqueName(doc, partLabel(look.id)), mob, children: [] });
    doc = insertNode(doc, root);
  }
  if (before?.mob?.face) root = { ...root, mob: { ...root.mob!, face: before.mob.face } };
  const nodes = { ...doc.nodes };
  const make = (key: string, name: string, type: 'group' | 'cube', parent: string, rest: [Vec3, Vec3, Vec3], lit = false, cube?: CubeData): SceneNode => {
    const had = old.get(key), kept = (v: Vec3, i: 0 | 1 | 2) => (had && !same(v, had.rig!.rest[i]) ? v : rest[i]);
    const node = had
      ? { ...had, parent, position: kept(had.position, 0), rotation: kept(had.rotation, 1), scale: kept(had.scale, 2) }
      : createNode(type, { name, parent, position: rest[0], rotation: rest[1], scale: rest[2], props: lit ? { glow: 1 } : {} });
    return (nodes[node.id] = { ...node, rig: { key, rest }, children: [], ...(cube && { cube }) });
  };
  const add = (n: RigNode, parent: string): string[] => {
    if (gone.has(n.key)) return [];
    const node = make(n.key, partLabel(n.name), 'group', parent, n.rest);
    const cubes = n.cubes.filter((c) => !gone.has(c.key)).map((c, i) => make(c.key, `Würfel ${i + 1}`, 'cube', node.id, [[0, 0, 0], [0, 0, 0], ONE], c.lit, {
      min: px(c.min), max: px(c.max), faces: Object.fromEntries(Object.entries(c.faces).map(([side, f]) => [side, { asset: assetOf(f.image), uv: f.uv, turn: f.turn }])),
    }).id);
    node.children = [...cubes, ...n.kids.flatMap((k) => add(k, node.id)), ...(extra.get(n.key) ?? [])];
    return [node.id];
  };
  nodes[root.id] = { ...root, children: [...rig.flatMap((n) => add(n, root.id)), ...(extra.get('') ?? [])] };
  return { doc: { ...doc, nodes, assets }, id: root.id };
}
/** Das Tier, zu dem ein Teil gehört. */
export function ownerOf(doc: Doc, id: string): string | null {
  for (let n: SceneNode | undefined = doc.nodes[id]; n; n = n.parent ? doc.nodes[n.parent] : undefined) { if (n.mob) return n.id; if (!n.rig) return null; }
  return null;
}
export const mobOf = (doc: Doc, id: string): SceneNode | null => { const o = ownerOf(doc, id); return o ? doc.nodes[o] : null; };
/** Die beweglichen Körperteile in der Reihenfolge des Baums, ohne die einzelnen Würfel. */
export const jointsOf = (doc: Doc, root: string): SceneNode[] => flatten(doc, doc.nodes[root].children).map((id) => doc.nodes[id]).filter((n) => n.type === 'group' && !!n.rig && isInside(doc, n.id, root) && ownerOf(doc, n.id) === root);

/** Haltung als Abweichung von der Grundhaltung: So passt sie auch zu Jungtieren und anderen Größen. */
export type MobPose = Record<string, [Vec3, Vec3, Vec3]>;
const minus = (a: Vec3, b: Vec3) => tidyVec(a.map((v, i) => v - b[i]) as Vec3), plus = (a: Vec3, b: Vec3) => tidyVec(a.map((v, i) => v + b[i]) as Vec3);
const times = (a: Vec3, b: Vec3) => tidyVec(a.map((v, i) => v * b[i]) as Vec3), parted = (a: Vec3, b: Vec3) => tidyVec(a.map((v, i) => v / b[i]) as Vec3);
export const isPosed = (n: SceneNode) => !!n.rig && !(same(n.position, n.rig.rest[0]) && same(n.rotation, n.rig.rest[1]) && same(n.scale, n.rig.rest[2]));
export const getMobPose = (doc: Doc, root: string): MobPose => Object.fromEntries(jointsOf(doc, root).filter(isPosed).map((n) => [n.rig!.key, [minus(n.position, n.rig!.rest[0]), minus(n.rotation, n.rig!.rest[1]), parted(n.scale, n.rig!.rest[2])]]));
export function setMobPose(doc: Doc, root: string, pose: MobPose): Doc {
  for (const n of jointsOf(doc, root)) { const [at, rot, size] = pose[n.rig!.key] ?? [[0, 0, 0], [0, 0, 0], ONE], { rest } = n.rig!; doc = updateNode(doc, n.id, { position: plus(rest[0], at), rotation: plus(rest[1], rot), scale: safeScale(times(rest[2], size)) }); }
  return doc;
}
/** Alles wie im Spiel; was gelöscht war, kommt beim nächsten Aufbau zurück. */
export function resetMob(doc: Doc, root: string): Doc {
  const own = flatten(doc, doc.nodes[root].children).filter((id) => doc.nodes[id].rig && ownerOf(doc, id) === root);
  for (const id of own) doc = updateNode(doc, id, restOf(doc.nodes[id]));
  return updateNode(doc, root, { mob: { ...doc.nodes[root].mob!, parts: own.map((id) => doc.nodes[id].rig!.key) } });
}
export const restOf = (n: SceneNode): Partial<SceneNode> => ({ position: n.rig!.rest[0], rotation: n.rig!.rest[1], scale: n.rig!.rest[2] });
const swapped = (key: string) => key.replace(/right|left/g, (s) => (s === 'left' ? 'right' : 'left'));
/** Tauscht die Haltung seitenverkehrt. */
export function mirrorMob(doc: Doc, root: string): Doc {
  const pose = getMobPose(doc, root), out: MobPose = {};
  for (const [key, [at, rot, size]] of Object.entries(pose)) out[swapped(key)] = [[-at[0] || 0, at[1], at[2]], [rot[0], -rot[1] || 0, -rot[2] || 0], size];
  return setMobPose(doc, root, out);
}
/** Prüft fremde Daten (Browser-Speicher, importierte Datei). */
export function readMobPoses(data: unknown): { name: string; value: MobPose }[] {
  const vec = (v: unknown) => Array.isArray(v) && v.length === 3 && v.every(Number.isFinite);
  return (Array.isArray(data) ? data : []).filter((e) => typeof e?.name === 'string' && e.name.trim() && typeof e.value === 'object' && e.value && Object.values(e.value).every((t) => Array.isArray(t) && t.length === 3 && t.every(vec))).map((e) => ({ name: e.name.trim(), value: e.value }));
}
