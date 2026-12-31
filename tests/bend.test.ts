import { Matrix4, Vector3, type BufferGeometry } from 'three';
import { describe, expect, it } from 'vitest';
import { attachTo, placeItem } from '../src/core/attach';
import { buildItem, builtinItem } from '../src/core/items';
import { bendMatrix, BEND_PARTS, JOINTS, splitAtJoint, type BendPart } from '../src/core/bend';
import { setPivot } from '../src/core/bbmodel';
import { bonesOf, BUILTIN_POSES, getPose, insertCharacter, mirrorFigure, readPoses, setPose, setPoseOnGround, standAt, type Pose } from '../src/core/character';
import { emptyDoc, figureBottom, groupNodes, insertNode, moveNodes, updateNode, worldMatrix, type Doc } from '../src/core/doc';
import { createNode, type SceneNode } from '../src/core/nodes';
import { buildFrame, buildPart } from '../src/core/partGeometry';
import { parseProject, serialize } from '../src/core/project';
import { defaultSkin } from '../src/core/skin';
import { applyGizmo, setScale } from '../src/core/transform';
import { Quaternion } from 'three';

const skin = defaultSkin();
const bone = (part: BendPart, bend: number, scale: SceneNode['scale'] = [1, 1, 1]) => createNode('bone', { scale, props: { part, bend } });
const points = (g: BufferGeometry, m: Matrix4) => {
  const p = g.getAttribute('position'), out: Vector3[] = [];
  for (let i = 0; i < p.count; i++) out.push(new Vector3().fromBufferAttribute(p, i).applyMatrix4(m));
  return out;
};
const area = (g: BufferGeometry) => { let n = 0; for (const v of points(g, new Matrix4())) n += Number.isFinite(v.x + v.y + v.z) ? 0 : 1; return n; };
const near = (a: number[], b: number[]) => a.forEach((x, i) => expect(x).toBeCloseTo(b[i], 4));
const bend = (doc: Doc, id: string, v: number) => updateNode(doc, id, { props: { ...doc.nodes[id].props, bend: v } });

describe('Gelenke', () => {
  it('beide Hälften treffen sich ohne Lücke, auch verzerrt und mit 3D-Schicht', () => {
    for (const part of BEND_PARTS) for (const deg of [-60, 25, 90, 135]) for (const scale of [[1, 1, 1], [1, 1.3, 0.8]] as [number, number, number][]) {
      const n = bone(part, deg, scale), whole = buildPart(part, false, '3d', skin);
      const { rest, moved } = splitAtJoint(whole, n);
      expect(rest.getAttribute('position').count + moved.getAttribute('position').count).toBe(whole.getAttribute('position').count);
      expect(area(rest) + area(moved)).toBe(0);
      // Alle Randpunkte der Grundschicht auf der Schnittfläche kommen in beiden Hälften an derselben Stelle vor.
      const box = buildFrame([-2, JOINTS[part].y - 6, -2], [2, JOINTS[part].y + 6, 2], JOINTS[part].y), s = splitAtJoint(box, n);
      const size = new Matrix4().makeScale(...scale), a = points(s.rest, size), b = points(s.moved, bendMatrix(n).multiply(size));
      const shared = a.filter((p) => b.some((q) => q.distanceTo(p) < 1e-5));
      expect(new Set(shared.map((p) => p.toArray().map((v) => v.toFixed(4)).join())).size).toBe(4);
    }
  });
  it('Normalen zeigen nach außen', () => {
    const { rest, moved } = splitAtJoint(buildFrame([-2, -10, -2], [2, 2, 2], -4), bone('armR', 80));
    for (const g of [rest, moved]) {
      const p = points(g, new Matrix4()), n = g.getAttribute('normal'), mid = p.reduce((a, b) => a.add(b), new Vector3()).divideScalar(p.length);
      p.forEach((v, i) => expect(v.clone().sub(mid).dot(new Vector3().fromBufferAttribute(n, i))).toBeGreaterThan(0));
    }
  });
  it('Gehaltenes folgt dem Unterarm, Kopf und Arme dem Oberkörper', () => {
    const start = insertCharacter(emptyDoc()), { id } = start, b = bonesOf(start.doc, id) as Record<string, string>;
    let d = insertNode(start.doc, createNode('item', { id: 'i' }));
    d = attachTo(d, 'i', id, 'handR');
    const at = (x: Doc, n: string) => new Vector3().setFromMatrixPosition(worldMatrix(x, n));
    const up = bend(d, b.armR, 90);
    // Hand 7,96 Pixel unter der Schulter, Ellbogen 4 darunter: Der Rest zeigt nun nach vorn.
    near([at(up, 'i').y - at(up, b.armR).y, at(up, 'i').z - at(up, b.armR).z], [-0.25, (at(d, b.armR).y - at(d, 'i').y) - 0.25]);
    const waist = bend(d, b.body, 90);
    expect(at(waist, b.head).z).toBeCloseTo(6 / 16);
    expect(at(waist, b.legR).toArray()).toEqual(at(d, b.legR).toArray());
    // Umhängen, Gruppieren, Drehpunkt, Gizmo und Größe rechnen mit dem gebeugten Arm.
    const bent = bend(bend(updateNode(d, b.armR, { rotation: [20, 30, -40], scale: [1.5, 1.2, 0.7] }), b.armR, 70), b.body, 30);
    const same = (x: Doc) => near(worldMatrix(x, 'i').elements, worldMatrix(bent, 'i').elements);
    const free = moveNodes(bent, ['i'], null);
    same(free); same(moveNodes(free, ['i'], b.armR)); same(groupNodes(bent, ['i']).doc);
    const pose = (p: Vector3) => ({ position: p, quaternion: new Quaternion(), scale: new Vector3(1, 1, 1) });
    near(at(applyGizmo(bent, ['i'], 'translate', pose(new Vector3()), pose(new Vector3(1, 2, 3))), 'i').toArray(), at(bent, 'i').add(new Vector3(1, 2, 3)).toArray());
    near(at(setScale(bent, 'i', [2, 2, 2]), 'i').toArray(), at(bent, 'i').toArray());
    const grouped = groupNodes(bent, ['i']);
    near(worldMatrix(setPivot(grouped.doc, grouped.group!, new Vector3(1, 1, 1)), 'i').elements, worldMatrix(bent, 'i').elements);
    expect(parseProject(serialize(bent))).toEqual(bent);
  });
  it('Werkzeuge stecken in keiner Pose in Kopf oder Torso', () => {
    const { doc, id } = insertCharacter(emptyDoc()), b = bonesOf(doc, id) as Record<string, string>;
    for (const template of ['sword', 'pickaxe', 'shovel', 'axe']) {
      const item = createNode('item', { props: { template } }), held = placeItem(doc, item, id);
      const p = buildItem(builtinItem(template, '#ffffff')!, 'tool', 1).getAttribute('position');
      for (const { name, pose } of BUILTIN_POSES) for (const [part, y] of [['head', 8], ['body', 12]] as const) {
        const d = setPose(held, id, pose), m = worldMatrix(d, b[part]).invert().multiply(worldMatrix(d, item.id)), v = new Vector3();
        let hits = 0;
        for (let i = 0; i < p.count; i++) { v.fromBufferAttribute(p, i).applyMatrix4(m).multiplyScalar(16); if (Math.abs(v.x) < 4 && Math.abs(v.z) < (part === 'head' ? 4 : 2) && v.y > 0 && v.y < y) hits++; }
        expect(hits, `${name}, ${template}, ${part}`).toBe(0);
      }
    }
  });
  it('alte Posen und Projekte bleiben ungebeugt', () => {
    const { bend: _, ...old } = BUILTIN_POSES[3].pose;
    expect(readPoses([{ name: 'alt', pose: old }])[0].pose).toEqual({ ...old, bend: { body: 0, armR: 0, armL: 0, legR: 0, legL: 0 } });
    expect(readPoses([{ name: 'neu', pose: { ...old, bend: { armR: 999, legL: 'x' } } }])[0].pose.bend).toMatchObject({ armR: 135, legL: 0 });
    const { doc } = insertCharacter(emptyDoc()), raw = JSON.parse(serialize(doc));
    for (const n of Object.values<any>(raw.nodes)) delete n.props.bend;
    expect(parseProject(JSON.stringify({ ...raw, version: 9 }))).toEqual(doc);
  });
  it('Posen halten die Figur am Boden, auch gedreht, und Spiegeln tauscht die Gelenke', () => {
    const start = insertCharacter(emptyDoc(), { position: [1, 0.5, 2], rotation: [0, 40, 0], scale: [2, 2, 2] }), { id } = start;
    let d = start.doc;
    for (const { pose } of BUILTIN_POSES) { d = setPoseOnGround(d, id, pose); expect(figureBottom(d, id)).toBeCloseTo(0.5, 3); }
    d = setPoseOnGround(d, id, BUILTIN_POSES[0].pose);
    near(d.nodes[id].position, [1, 0.5, 2]);
    expect(figureBottom(standAt(d, id, 0), id)).toBeCloseTo(0, 3);
    const p = setPose(d, id, BUILTIN_POSES.find((x) => x.name === 'Sprinten')!.pose), m = getPose(mirrorFigure(p, id), id) as Pose;
    expect([m.bend.armR, m.bend.legL]).toEqual([95, 72]);
  });
});
