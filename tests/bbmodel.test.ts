import { Matrix4, Vector3 } from 'three';
import { describe, expect, it } from 'vitest';
import { attachTo } from '../src/core/attach';
import { centerPivot, insertModel, parseBbmodel, pngSize, setPivot } from '../src/core/bbmodel';
import { bonesOf, insertCharacter } from '../src/core/character';
import { buildCube } from '../src/core/cubeGeometry';
import { boundsOf, emptyDoc, groupNodes, insertNode, updateNode, worldMatrix, type Doc } from '../src/core/doc';
import { createNode, type CubeData, type Vec3 } from '../src/core/nodes';
import { parseProject, serialize } from '../src/core/project';

// Privates Modell, liegt nicht im öffentlichen Projekt; ohne die Datei entfallen diese Tests.
const bike = Object.values(import.meta.glob<string>('./fixtures/fahrrad.bbmodel', { query: '?raw', import: 'default', eager: true }))[0];
const PNG = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAEAAAABACAYAAACqaXHeAAA='; // Kopf eines 64×64-Bildes
const near = (a: number[], b: number[]) => a.forEach((x, i) => expect(x).toBeCloseTo(b[i], 4));
const load = (raw: object | string) => {
  const m = parseBbmodel(typeof raw === 'string' ? raw : JSON.stringify(raw), 'test.bbmodel');
  if (m.kind !== 'model') throw new Error('kein Modell');
  return m;
};
const face = { uv: [0, 0, 16, 16], texture: 0 };
const cube = (over = {}) => ({ uuid: 'c', from: [0, 0, 0], to: [16, 16, 16], origin: [0, 0, 0], faces: { north: face, south: face, east: face, west: face, up: face, down: face }, ...over });
const file = (over = {}) => ({ meta: { format_version: '4.10', model_format: 'free' }, name: 'm', resolution: { width: 64, height: 64 }, textures: [{ uuid: 't', source: PNG }], elements: [cube()], outliner: ['c'], ...over });
const only = (raw: object) => load(raw).tree[0].cube!;
/** Weltpositionen aller Würfelecken: ändert sich nichts, hat sich nichts bewegt. */
const corners = (d: Doc) => Object.keys(d.nodes).sort().filter((id) => d.nodes[id].cube).flatMap((id) => {
  const { min, max } = d.nodes[id].cube!;
  return [min, max].flatMap((v) => new Vector3(...v).divideScalar(16).applyMatrix4(worldMatrix(d, id)).toArray());
});

if (bike) describe('Fahrrad', () => {
  const model = load(bike);
  const { doc, id } = insertModel(emptyDoc(), model);
  it('lädt alle Teile und löst die überflüssige Hüllgruppe auf', () => {
    expect(model.name).toBe('fahrrad');
    expect(Object.keys(model.assets)).toHaveLength(1);
    expect(doc.nodes[id].children).toHaveLength(58);
    expect(model.warnings).toEqual(['2 Würfel ohne sichtbare Fläche wurden weggelassen.']);
  });
  it('steht mittig auf dem Boden, 30 Pixel lang', () => {
    const box = boundsOf(doc, [id], new Matrix4())!;
    expect(box.min.y).toBeCloseTo(0, 4);
    expect(box.max.z - box.min.z).toBeCloseTo(30 / 16, 1);
    expect(box.max.z + box.min.z).toBeCloseTo(0, 4);
  });
  it('übersteht Speichern und Laden', () => { expect(parseProject(serialize(doc))).toEqual(doc); });
  it('ein gruppiertes Rad dreht sich um seine Achse', () => {
    const wheel = doc.nodes[id].children.filter((c) => {
      const b = boundsOf(doc, [c], new Matrix4())!;
      return b.min.z > 5 / 16 && b.max.y < 10.2 / 16 && b.max.z - b.min.z < 9 / 16 && b.max.x - b.min.x < 2.2 / 16;
    });
    const { doc: d, group } = groupNodes(doc, wheel);
    expect(wheel.length).toBeGreaterThan(4);
    near(corners(d), corners(doc));
    const pos = new Vector3().setFromMatrixPosition(worldMatrix(d, group!));
    expect(pos.y).toBeCloseTo(5 / 16, 1);
    const size = (q: Doc) => boundsOf(q, [group!], new Matrix4())!;
    const turned = size(updateNode(d, group!, { rotation: [180, 0, 0] }));
    near([turned.min.y, turned.max.y], [size(d).min.y, size(d).max.y]);
  });
});

describe('Blockbench-Formate', () => {
  it('liest Gruppen vor und ab Format 5 gleich', () => {
    const g = { uuid: 'g', name: 'Rad', origin: [8, 8, 8], rotation: [0, 0, 90] };
    const old = load(file({ outliner: [{ ...g, children: ['c'] }] }));
    const v5 = load(file({ groups: [g], outliner: [{ uuid: 'g', children: ['c'] }] }));
    expect(old.tree).toEqual(v5.tree.map((n) => ({ ...n, cube: old.tree[0].cube, children: old.tree[0].children })));
    expect(v5.tree[0]).toMatchObject({ name: 'Rad', origin: [8, 8, 8], rotation: [0, 0, 90] });
    // Würfel 0..16 um seine Mitte gedreht bleibt an Ort und Stelle.
    const { doc, id } = insertModel(emptyDoc(), v5);
    const b = boundsOf(doc, [id], new Matrix4())!;
    near([...b.min.toArray(), ...b.max.toArray()], [-0.5, 0, -0.5, 0.5, 1, 0.5]);
  });
  it('lässt gelöschte Flächen weg und rechnet UV relativ zur Texturgröße um', () => {
    const c = only(file({ elements: [cube({ faces: { north: { uv: [0, 32, 64, 48], texture: 't', rotation: 270 }, up: { uv: [0, 0, 1, 1], texture: null } } })] }));
    expect(Object.keys(c.faces)).toEqual(['north']);
    expect(c.faces.north).toMatchObject({ uv: [0, 0.5, 1, 0.75], turn: 3 });
  });
  it('Box-UV ohne gespeicherte Flächen: Vorderseite liegt rechts neben der Tiefe', () => {
    const c = only(file({ elements: [cube({ to: [8, 8, 8], box_uv: true, uv_offset: [0, 0], faces: undefined })] }));
    near(c.faces.north!.uv.map((n) => n * 64), [8, 8, 16, 16]);
    near(c.faces.south!.uv.map((n) => n * 64), [24, 8, 32, 16]);
  });
  it('meldet Unbekanntes und Fehlendes statt abzubrechen', () => {
    const m = load(file({ elements: [cube(), { uuid: 'x', type: 'mesh' }], textures: [{ name: 'weg.png', path: '/x' }] }));
    expect(m.warnings).toHaveLength(2);
    expect(m.tree[0].cube!.faces.north!.asset).toBe('');
  });
  it('erkennt Skin-Dateien und lehnt Fremdes ab', () => {
    const skin = parseBbmodel(JSON.stringify({ meta: { model_format: 'skin' }, skin_model: 'alex.java', textures: [{ source: PNG }] }), 'a.bbmodel');
    expect(skin).toMatchObject({ kind: 'skin', slim: true });
    expect(() => load('{}')).toThrow(/Blockbench/);
    expect(() => load('<lz>abc')).toThrow(/komprimiert/);
    expect(() => load(file({ elements: [] }))).toThrow(/keine sichtbaren/);
    expect(pngSize(PNG)).toEqual([64, 64]);
  });
});

describe('Würfelgeometrie', () => {
  const data = (turn: number): CubeData => ({ min: [0, 0, 0], max: [16, 16, 16], faces: Object.fromEntries((['north', 'east', 'south', 'west', 'up', 'down'] as const).map((d) => [d, { asset: 'a', uv: [0, 0, 1, 1], turn }])) });
  const uvAt = (turn: number, normal: Vec3, corner: Vec3) => {
    const g = buildCube(data(turn), 'a');
    const [p, n, u] = ['position', 'normal', 'uv'].map((k) => g.getAttribute(k));
    for (let i = 0; i < p.count; i++)
      if ([0, 1, 2].every((a) => p.getComponent(i, a) === corner[a] && n.getComponent(i, a) === normal[a])) return [u.getX(i), u.getY(i)];
    throw new Error('Ecke fehlt');
  };
  it('Flächen zeigen nach außen', () => {
    const g = buildCube(data(0), 'a');
    const [p, n] = [g.getAttribute('position'), g.getAttribute('normal')];
    const v = (i: number) => new Vector3().fromBufferAttribute(p, i);
    for (let i = 0; i < p.count; i += 3) expect(v(i + 1).sub(v(i)).cross(v(i + 2).sub(v(i))).dot(new Vector3().fromBufferAttribute(n, i))).toBeGreaterThan(0);
  });
  it('Textur liegt wie in Blockbench, auch gedreht', () => {
    expect(uvAt(0, [0, 0, -1], [1, 1, 0])).toEqual([0, 0]); // Norden: oben links ist Osten
    expect(uvAt(0, [0, 0, 1], [0, 1, 1])).toEqual([0, 0]);
    expect(uvAt(0, [0, 1, 0], [0, 1, 0])).toEqual([0, 0]);
    expect(uvAt(1, [0, 0, 1], [0, 1, 1])).toEqual([0, 1]); // 90° im Uhrzeigersinn: oben links zeigt Bildecke unten links
  });
});

describe('Drehpunkt und Befestigen', () => {
  const nested = () => {
    let d = emptyDoc();
    d = insertNode(d, createNode('model', { id: 'm', position: [1, 2, 3], rotation: [10, 20, 30], scale: [2, 2, 2] }));
    d = insertNode(d, createNode('group', { id: 'g', position: [0, 1, 0], rotation: [0, 45, 0] }), 'm');
    return insertNode(d, createNode('cube', { id: 'c', rotation: [0, 0, 20], cube: { min: [0, 0, 0], max: [4, 8, 2], faces: {} } }), 'g');
  };
  it('verschieben bewegt nichts Sichtbares', () => {
    const d = nested();
    for (const id of ['m', 'g', 'c']) {
      const moved = setPivot(d, id, new Vector3(-3, 5, 1));
      near(corners(moved), corners(d));
      near(new Vector3().setFromMatrixPosition(worldMatrix(moved, id)).toArray(), [-3, 5, 1]);
    }
  });
  it('Mitte liegt im Zentrum', () => {
    const c = centerPivot(nested(), 'c').nodes.c.cube!;
    near(c.min, [-2, -4, -1]);
    near(c.max, [2, 4, 1]);
  });
  it('hängt Objekte in die Hand und lässt sie dem Arm folgen', () => {
    const { doc, id } = insertCharacter(nested());
    const held = attachTo(doc, 'm', id, 'handR');
    const arm = bonesOf(held, id).armR!;
    expect(held.nodes.m.parent).toBe(arm);
    const at = (d: Doc) => new Vector3().setFromMatrixPosition(worldMatrix(d, 'm'));
    expect(at(held).y).toBeLessThan(0.9);
    const raised = at(updateNode(held, arm, { rotation: [-90, 0, 0] }));
    expect(raised.z).toBeGreaterThan(0.4);
    // Eine Figur kann nicht an ihrer eigenen Hand hängen.
    expect(attachTo(doc, id, id, 'handR')).toBe(doc);
  });
});
