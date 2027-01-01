import { describe, expect, it } from 'vitest';
import { createNode } from '../src/core/nodes';
import { duplicateNodes, emptyDoc, flatten, insertNode, moveNodes, removeNodes, updateNode, worldMatrix, type Doc } from '../src/core/doc';
import { placeItem } from '../src/core/attach';
import { CORNERS } from '../src/core/cubeGeometry';
import { drawIcon } from '../src/core/mobIcon';
import type { Layer, MobModels, Part } from '../src/core/mobModels';
import { MOBS, partLabel } from '../src/core/mobNames';
import { getOption, looksOf, movesOf, newMob, setOption } from '../src/core/mobOptions';
import { buildRig, getMobPose, isPosed, jointsOf, mirrorMob, mobOf, putMob, readMobPoses, resetMob, setMobPose } from '../src/core/mobRig';
import { mobPanels, mobPieces, type Mob } from '../src/core/mobs';
import { ModelBook } from '../src/core/models';
import { blankImage, type PixelImage } from '../src/core/pixels';
import { parseProject, serialize } from '../src/core/project';
import type { Env } from '../src/core/shapes';
import { Vector3 } from 'three';

const part = (more: Partial<Part> = {}): Part => ({ at: [0, 0, 0], rot: [0, 0, 0], scale: [1, 1, 1], cubes: [], kids: {}, ...more });
const cube = (at: number[], size: number[], more = {}) => ({ at, size, grow: [0, 0, 0], uv: [0, 0], per: [1, 1], mirror: false, ...more });
const solid = (w: number, h: number): PixelImage => { const i = blankImage(w, h); i.data.fill(255); return i; };
const beast = (scale = 1): Layer => ({ w: 64, h: 64, root: part({ at: [0, 24 - 24 * scale, 0], scale: [scale, scale, scale], kids: {
  body: part({ at: [0, 12, 0], rot: [0.3, 0, 0], cubes: [cube([-4, 0, -8], [8, 8, 16])], kids: { right_arm: part({ at: [-5, 2, 0], rot: [0.2, 0.4, -0.6], cubes: [cube([-2, 0, -2], [3, 10, 4])] }), left_arm: part({ at: [5, 2, 0], cubes: [cube([-1, 0, -2], [3, 10, 4], { mirror: true })] }) } }),
  head: part({ at: [0, 12, -8], cubes: [cube([-2, -4, -4], [4, 4, 4], { grow: [0.5, 0.2, 0] })] }),
} }) });
const wool: Layer = { w: 64, h: 64, root: part({ kids: { body: part({ at: [0, 12, 0], cubes: [cube([-4, 0, -8], [8, 8, 16], { grow: [1, 1, 1] })] }) } }) };
const images: Record<string, PixelImage> = { 'entity/sheep/sheep': solid(64, 64), 'entity/sheep/sheep_wool': solid(64, 64), 'entity/zombie/zombie': solid(64, 64) };
const layers: Record<string, Layer> = { 'sheep#main': beast(), 'sheep_baby#main': beast(0.5), 'sheep#wool': wool, 'zombie#main': beast() };
const env: Env = { book: new ModelBook({ has: () => false, json: async () => [] }), json: async () => [], has: (t) => t in images, face: async (t) => images[t.tex] ?? null, skin: async () => null, mobs: { named: true, layer: async (k: string) => layers[k] ?? null, hasModel: () => false, pose: async () => null } as unknown as MobModels };
const rigOf = async (m: Mob) => buildRig((await mobPieces(env, m))!), dataOf = (i: PixelImage) => `data:image/png;base64,${Object.values(images).indexOf(i)}`;
const made = async (m: Mob) => { const r = putMob(emptyDoc(), m, '', await rigOf(m), dataOf, {}); return { ...r, rig: (d: Doc, look: Mob) => rigOf(look).then((x) => putMob(d, look, '', x, dataOf, { id: r.id }).doc) }; };
const named = (d: Doc, key: string) => Object.values(d.nodes).find((n) => n.rig?.key === key)!;

describe('Tiere als Rig', () => {
  it('sieht genauso aus wie in einer Map', async () => {
    for (const look of [newMob('sheep'), setOption(newMob('sheep'), looksOf('sheep')[0], true), newMob('zombie')]) {
      const { doc } = await made(look), want = await mobPanels(env, look), faces: number[][][] = [];
      for (const n of Object.values(doc.nodes)) for (const [side, f] of Object.entries(n.cube?.faces ?? {})) {
        const m = worldMatrix(doc, n.id), [x1, y1, x2, y2] = f.uv, uv = [[x1, y1], [x2, y1], [x2, y2], [x1, y2]];
        faces.push(CORNERS[side as 'up'].map((c, i) => [...new Vector3(...(c.map((b, a) => (b ? n.cube!.max : n.cube!.min)[a] / 16) as [number, number, number])).applyMatrix4(m).toArray(), ...uv[(i + 4 - f.turn) % 4]]));
      }
      expect(faces).toHaveLength(want.length);
      for (const q of want) expect(faces.some((f) => [0, 1, 2, 3].every((i) => f.some((c) => [...q.p.slice(i * 3, i * 3 + 3), ...q.uv.slice(i * 2, i * 2 + 2)].every((v, k) => Math.abs(v - c[k]) < 0.002))))).toBe(true);
    }
  });
  it('behält beim Umbau, was von Hand geändert wurde', async () => {
    const look = newMob('sheep'), { doc, id, rig } = await made(look), head = named(doc, 'head'), arm = named(doc, 'body/right_arm');
    let d = updateNode(doc, head.id, { rotation: [30, 0, 0], name: 'Mein Kopf' });
    d = removeNodes(d, [arm.id]); d = placeItem(d, createNode('item'), named(d, 'body/left_arm').id);
    const baby = setOption(look, looksOf('sheep')[0], true), next = await rig(d, baby);
    expect(next.nodes[head.id]).toMatchObject({ rotation: [30, 0, 0], name: 'Mein Kopf' }); expect(next.nodes[head.id].position).not.toEqual(head.position);
    expect(named(next, 'body/right_arm')).toBeUndefined(); expect(Object.values(next.nodes).find((n) => n.type === 'item')!.parent).toBe(named(next, 'body/left_arm').id);
    expect(next.nodes[id].mob!.look.baby).toBe(true); expect(flatten(next).length).toBe(Object.keys(next.nodes).length);
    const fresh = await rig(resetMob(next, id), baby);
    expect(named(fresh, 'body/right_arm')).toBeTruthy(); expect(jointsOf(fresh, id).some(isPosed)).toBe(false);
  });
  it('spiegelt, merkt sich Posen und prüft fremde', async () => {
    const { doc, id } = await made(newMob('zombie')), arm = named(doc, 'body/right_arm'), d = updateNode(doc, arm.id, { rotation: arm.rotation.map((v, i) => v + [10, 20, 30][i]) as [number, number, number] });
    const pose = getMobPose(d, id); expect(Object.keys(pose)).toEqual(['body/right_arm']); expect(getMobPose(setMobPose(doc, id, pose), id)).toEqual(pose);
    expect(getMobPose(mirrorMob(d, id), id)['body/left_arm'][1]).toEqual([10, -20, -30]);
    expect(readMobPoses([{ name: ' a ', value: pose }, { name: 'b', value: { head: [[1, 2]] } }, 5, null])).toEqual([{ name: 'a', value: pose }]);
  });
  it('hält die Teile zusammen und übersteht das Speichern', async () => {
    const { doc, id } = await made(newMob('sheep')), head = named(doc, 'head');
    expect(moveNodes(doc, [head.id], null)).toBe(doc); expect(mobOf(doc, head.children[0])!.id).toBe(id);
    const whole = duplicateNodes(doc, [id]), alone = duplicateNodes(doc, [head.id]);
    expect(jointsOf(whole.doc, whole.copies[0])).toHaveLength(jointsOf(doc, id).length); expect(alone.doc.nodes[alone.copies[0]].rig).toBeUndefined();
    const back = parseProject(serialize(doc)); expect(back.nodes[id].mob).toEqual(doc.nodes[id].mob); expect(back.nodes[head.id].rig).toEqual(head.rig);
    const bad = JSON.parse(serialize(doc)); bad.nodes[id].mob = { look: { kind: 'x' } }; bad.nodes[head.id].rig = { key: 1 };
    const plain = parseProject(JSON.stringify(bad)); expect(plain.nodes[id].mob).toBeUndefined(); expect(plain.nodes[head.id].rig).toBeUndefined();
  });
  it('gibt Items in die Hand', async () => {
    const { doc, id } = await made(newMob('zombie')), d = placeItem(doc, createNode('item'), id);
    expect(Object.values(d.nodes).find((n) => n.type === 'item')!.parent).toBe(named(d, 'body/right_arm').id);
    expect(Object.values(placeItem(insertNode(doc, createNode('box', { id: 'kiste' })), createNode('item'), 'kiste').nodes).find((n) => n.type === 'item')!.parent).toBeNull();
  });
});

describe('Auswahl der Tiere', () => {
  it('jedes Feld lässt sich setzen und wieder lesen', () => {
    for (const { id } of MOBS) for (const f of [...looksOf(id), ...movesOf(id, true)]) for (const v of f.kind === 'choice' ? f.options.map((o) => o.value) : f.kind === 'bool' ? [true, false] : f.kind === 'number' ? [f.min, f.max] : []) expect([id, f.key, getOption(setOption(newMob(id), f, v), f)]).toEqual([id, f.key, v]);
  });
  it('hat für alles einen deutschen Namen', () => {
    expect(new Set(MOBS.map((m) => m.id)).size).toBe(MOBS.length);
    expect(['left_front_leg', 'right_ear', 'tentacle0', 'left_arm_r1', 'irgend_was'].map(partLabel)).toEqual(['Vorderbein links', 'Ohr rechts', 'Fangarm 1', 'Arm links', 'Irgend was']);
  });
  it('malt ein Vorschaubild', async () => {
    const i = drawIcon(await mobPanels(env, newMob('sheep')), 32); let n = 0; for (let k = 3; k < i.data.length; k += 4) if (i.data[k]) n++;
    expect(n).toBeGreaterThan(200); expect(drawIcon([], 8).data.some((v) => v > 0)).toBe(false);
  });
});
