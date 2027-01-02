import { useMemo } from 'react';
import { Color, Mesh, Vector3, type BufferGeometry, type MeshLambertMaterial, type Object3D } from 'three';
import { spriteGeometry, type Dot } from '../core/billboards';
import { boundsOf, worldMatrix, type Doc } from '../core/doc';
import { originOfCell } from '../core/blocks';
import { blockFlames, blockPoints, detectGlow, flickerAt, pointsOf, spotsOf, type Point, type Source, type Spot } from '../core/lights';
import { hash } from '../core/noise';
import type { SceneNode, Vec3 } from '../core/nodes';
import type { PixelImage } from '../core/pixels';
import { spriteFrames } from '../core/sprites';
import { useStore } from '../core/store';
import { CONTENT } from '../render/layers';
import { col, flag, num, Sprites } from './parts';
import { sceneObjects } from './shared';

const NONE: Source[] = [];
/** Wirft dieses Objekt Licht oder einen Schein? */
export const isShining = (n: SceneNode | null | undefined) => !!n && ((n.props.shine as number) > 0 || (n.props.aura as number) > 0);
/** Was an der ganzen Lichtquelle gleich ist. */
export function sourceOf(node: SceneNode, points: Point[], more: Partial<Source> = {}): Source {
  const dim = flickerAt(num(node, 'flicker'), num(node, 'fxAt'));
  return { owner: node.id, points, shine: num(node, 'shine') * dim, aura: num(node, 'aura') * dim, size: num(node, 'auraSize'), color: node.props.shineAuto ? null : col(node, 'shineColor'), real: !!node.props.shineShadow, ...more };
}
/** Leuchtstärke der Pixel samt Flackern. */
export const glowOf = (n: SceneNode) => num(n, 'glow') * (n.props.flicker ? flickerAt(num(n, 'flicker'), num(n, 'fxAt')) : 1);

/** Meldet der Pipeline, wo an dieser Form Licht entsteht. `boost`: dieses Teil leuchtet für sich allein ganz. */
export function Shine({ node, geometry, image = null, plain, boost = false }: { node: SceneNode; geometry: BufferGeometry | null; image?: PixelImage | null; plain?: string; boost?: boolean }) {
  const on = isShining(node), range = boost ? 100 : num(node, 'glowRange') || 100, color = (node.props.glowColor as string | undefined) ?? '#ffffff';
  const spots = useMemo(() => (on && geometry ? spotsOf(geometry, image, plain ? hexRgb(plain) : undefined) : []), [on, geometry, image, plain]);
  const points = useMemo(() => pointsOf(spots, color, range).map((p) => (boost ? { ...p, weight: p.weight * 20 } : p)), [spots, color, range, boost]);
  const data = useMemo(() => ({ lights: on && points.length ? [sourceOf(node, points)] : NONE }), [on, points, node.props]);
  return on ? <group userData={data} /> : null;
}
const hexRgb = (hex: string): Vec3 => { const n = parseInt(hex.slice(1), 16); return [(n >> 16) / 255, ((n >> 8) & 255) / 255, (n & 255) / 255]; };

const UP = new Vector3(0, 1, 0);
/** Hülle des Objekts ohne das, was es hält, in seinen eigenen Koordinaten. */
function ownBounds(doc: Doc, id: string) {
  const keep = (n: string): string[] => doc.nodes[n].children.filter((c) => ['bone', 'cube', 'group'].includes(doc.nodes[c].type) && doc.nodes[c].visible);
  const nodes: Doc['nodes'] = {};
  const visit = (n: string) => { const children = keep(n); nodes[n] = { ...doc.nodes[n], children }; children.forEach(visit); };
  visit(id);
  return boundsOf({ ...doc, nodes: { ...doc.nodes, ...nodes } }, [id], worldMatrix(doc, id).invert());
}

/** Flamme, Funken und die Lampe für Schatten an einem ganzen Objekt. `shape`: seine wahre Form, falls sie sich nicht aus dem Projekt ergibt. */
export function ObjectLight({ node, shape, tone = '#ffffff' }: { node: SceneNode; shape?: BufferGeometry; tone?: string }) {
  const on = isShining(node), flame = num(node, 'flame') || 0, sparks = num(node, 'sparks') || 0, used = on || flame > 0 || sparks > 0;
  const key = useStore((s) => { const b = !used || !s.doc.nodes[node.id] ? null : shape ? shape.boundingBox : ownBounds(s.doc, node.id); return b ? [...b.min.toArray(), ...b.max.toArray()].map((v) => v.toFixed(4)).join() : ''; });
  // „Oben“ meint oben im Bild, auch wenn das Objekt schräg gehalten wird.
  const turn = useStore((s) => (used && s.doc.nodes[node.id] ? UP.clone().transformDirection(worldMatrix(s.doc, node.id).invert()).toArray().map((v) => v.toFixed(3)).join() : '0,1,0'));
  const box = useMemo(() => { const b = key.split(',').map(Number); return b.length === 6 ? { min: b.slice(0, 3) as Vec3, max: b.slice(3) as Vec3 } : null; }, [key]);
  const places = useMemo(() => {
    if (!box) return null;
    const up = turn.split(',').map(Number), middle = box.min.map((v, i) => (v + box.max[i]) / 2) as Vec3, reach = Math.min(...up.map((u, i) => (Math.abs(u) > 1e-3 ? (box.max[i] - box.min[i]) / 2 / Math.abs(u) : Infinity)));
    return { middle, top: middle.map((m, i) => m + up[i] * reach) as Vec3, up: up as Vec3, radius: Math.hypot(...box.min.map((v, i) => box.max[i] - v)) / 2 };
  }, [box, turn]);
  const data = useMemo(() => {
    if (!on || !places) return { lights: NONE };
    const source = node.props.source, lift = flame * 0.12, at = source === 'top' ? places.top.map((v, i) => v + places.up[i] * (lift + 0.04)) as Vec3 : places.middle;
    return { lights: [sourceOf(node, [{ at, color: new Color(tone).toArray() as Vec3, weight: 1 }], source === 'pixels' ? { spare: true } : { anchor: true })] };
  }, [on, places, tone, node.props]);
  const hue = flameTone(node);
  const dots = useMemo((): Dot[] => (flame > 0 && places ? [flameDot(places.top, flame, num(node, 'fxAt'), 0, places.up)] : []), [flame, places, node.props.fxAt]);
  const bits = useMemo(() => (sparks > 0 && box && places ? sparkDots(box, places.up, sparks, num(node, 'fxAt')) : []), [sparks, box, places, node.props.fxAt]);
  if (!places) return null;
  const size = worldSize(node);
  return (
    <>
      {on && <group userData={data} />}
      {/* Was näher liegt als der Rand des Objekts, wirft keinen Schatten: Sonst stünde die Laterne ihrem eigenen Licht im Weg. */}
      {on && flag(node, 'shineShadow') && num(node, 'shine') > 0 && <pointLight layers={CONTENT} castShadow intensity={num(node, 'shine') * flickerAt(num(node, 'flicker'), num(node, 'fxAt'))} shadow-mapSize={[1024, 1024]} shadow-bias={-0.002} shadow-camera-near={Math.max(0.05, places.radius * size * 1.05)} userData={{ owner: node.id, size: 0.06 }} />}
      {dots.length > 0 && <Flames node={node} dots={dots} tone={hue} />}
      {bits.length > 0 && <Bits node={node} dots={bits} tone={hue} />}
    </>
  );
}
const worldSize = (n: SceneNode) => { const o = sceneObjects.get(n.id); return o ? new Vector3().setFromMatrixColumn(o.matrixWorld, 1).length() : 1; };

/** Flammen und Funken in der Lichtfarbe, ohne eigene Farbe feuerrot. */
const flameTone = (n: SceneNode): [string, string] => {
  if (n.props.shineAuto !== false) return ['#ffcf4a', '#f2590f'];
  const [r, g, b] = hexRgb(col(n, 'shineColor')), hex = (c: number[]) => `#${c.map((v) => Math.round(Math.min(1, v) * 255).toString(16).padStart(2, '0')).join('')}`;
  return [hex([r, g, b].map((v) => v * 0.8 + 0.2)), hex([r, g, b].map((v) => v * 0.85))];
};
const FRAMES = 4;
/** Eine Flamme auf ihrem Docht. Mit dem Ablauf wechselt ihr Bild, und sie wird etwas höher und niedriger. */
export function flameDot(at: Vec3, size: number, run: number, seed: number, up: Vec3 = [0, 1, 0]): Dot {
  const t = (run / 100) * 16 + seed * 1.3, height = 0.3 * size * (1 + 0.12 * Math.sin((run / 100) * Math.PI * 2 * 5 + seed * 2.1));
  return { at: at.map((v, i) => v + up[i] * height * 0.44) as Vec3, width: 0.22 * size, height, roll: 0, frame: Math.floor(t % FRAMES + FRAMES) % FRAMES, color: [1, 1, 1, 1], flip: (Math.floor(t) >> 2) % 2 === 1 };
}
/** Funken steigen vom Objekt auf, werden kleiner und beginnen wieder unten. */
export function sparkDots({ min, max }: { min: Vec3; max: Vec3 }, up: Vec3, count: number, run: number): Dot[] {
  return Array.from({ length: count }, (_, n) => {
    const r = (k: number) => hash(n, k, 411), turns = 1 + Math.floor(r(9) * 2), age = (r(0) + (run / 100) * turns) % 1, rise = age * (0.5 + 0.7 * r(1)), sway = Math.sin(age * 6 + r(2) * 6.3) * 0.08, size = (0.025 + 0.035 * r(3)) * (1 - age * 0.7);
    const at = min.map((v, i) => { const room = max[i] - v; return v - 0.06 + (room + 0.12) * r(4 + i) + up[i] * rise + sway * (1 - Math.abs(up[i])); }) as Vec3;
    return { at, width: size, height: size, roll: 0, frame: 0, color: [1, 1, 1, 1] };
  });
}
export function Flames({ node, dots, tone }: { node: SceneNode; dots: Dot[]; tone: [string, string] }) {
  const frames = useMemo(() => spriteFrames('flame', ...tone), [tone.join()]), geometry = useMemo(() => spriteGeometry(dots, frames), [dots, frames]);
  return <Sprites node={node} selected={false} geometry={geometry} frames={frames} dots={dots} bright extra={0.1} />;
}
function Bits({ node, dots, tone }: { node: SceneNode; dots: Dot[]; tone: [string, string] }) {
  const frames = useMemo(() => spriteFrames('square', ...tone), [tone.join()]), geometry = useMemo(() => spriteGeometry(dots, frames), [dots, frames]);
  return <Sprites node={node} selected={false} geometry={geometry} frames={frames} dots={dots} bright extra={0.5} />;
}

/** Licht und Flammen eines Baus. Welche Blöcke leuchten und wo ihr Docht sitzt, weiß core/lights.ts. */
export function BlockLights({ node }: { node: SceneNode }) {
  const cells = node.cells!, on = isShining(node), flame = num(node, 'flame'), flicker = num(node, 'flicker'), run = num(node, 'fxAt');
  const points = useMemo(() => (on ? blockPoints(cells, originOfCell, flicker, run) : []), [on, cells, flicker, run]);
  // Jede Stelle flackert für sich, deshalb nicht auch noch der ganze Bau.
  const data = useMemo(() => ({ lights: on ? [{ ...sourceOf(node, points, { each: true }), shine: num(node, 'shine'), aura: num(node, 'aura') }] : NONE }), [on, points, node.props]);
  const wicks = useMemo(() => (flame > 0 ? blockFlames(cells, originOfCell) : []), [flame > 0, cells]);
  const sets = useMemo(() => [false, true].map((soul) => wicks.flatMap((w, n) => (w.soul === soul ? [flameDot(w.at, flame * 0.55, run, n)] : []))), [wicks, flame, run]);
  return (
    <>
      {on && <group userData={data} />}
      {sets[0].length > 0 && <Flames node={node} dots={sets[0]} tone={flameTone(node)} />}
      {sets[1].length > 0 && <Flames node={node} dots={sets[1]} tone={node.props.shineAuto ? SOUL_TONE : flameTone(node)} />}
    </>
  );
}
const SOUL_TONE: [string, string] = ['#8ff6ff', '#1a7fd8'];

/** Oberfläche eines Objekts, so wie sie gerade in der Szene steht, ohne das, was daran hängt. */
function surfaceOf(id: string): Spot[] {
  const { nodes } = useStore.getState().doc, root = sceneObjects.get(id), others = new Set<Object3D>();
  for (const [other, o] of sceneObjects) if (other !== id && !['bone', 'cube', 'group'].includes(nodes[other]?.type)) others.add(o);
  const out: Spot[] = [];
  const visit = (o: Object3D) => {
    if (others.has(o) || !o.visible) return;
    if (o instanceof Mesh && o.layers.isEnabled(CONTENT)) {
      const { map, color } = (Array.isArray(o.material) ? o.material[0] : o.material) as MeshLambertMaterial, image = map?.userData.image as PixelImage | undefined;
      if (color && (!map || image)) for (const s of spotsOf(o.geometry, image ?? null, hexRgb(`#${color.getHexString()}`))) out.push(s);
    }
    o.children.forEach(visit);
  };
  if (root) visit(root);
  return out;
}
/** Sucht die Pixel, die an einem Objekt leuchten sollen. */
export const findGlow = (id: string) => detectGlow(surfaceOf(id));
