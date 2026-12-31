import { Quaternion, Vector3 } from 'three';
import { beforeEach, describe, expect, it } from 'vitest';
import { bonesOf, getPose, insertCharacter, mirrorFigure, mirrorPose, resetShape, BUILTIN_POSES, setPose } from '../src/core/character';
import { buildPart } from '../src/core/partGeometry';
import { defaultSkin, FACES, faceCells, isSlimSkin, normalizeSkin, PART_DEFS, PARTS, pixelAt, type SkinPixels } from '../src/core/skin';
import { duplicateNodes, emptyDoc, flatten, groupNodes, insertNode, moveNodes, removeNodes, updateNode, worldMatrix, type Doc } from '../src/core/doc';
import { degFromQuat, quatFromDeg } from '../src/core/math';
import { createNode, ADDABLE_TYPES, type SceneNode, type Vec3 } from '../src/core/nodes';
import { parseProject, serialize } from '../src/core/project';
import { useStore } from '../src/core/store';
import { applyGizmo, gizmoPoint, setScale } from '../src/core/transform';

const node = (id: string, over: Partial<SceneNode> = {}) => createNode('group', { id, name: id, ...over });
const near = (a: number[], b: number[]) => a.forEach((x, i) => expect(x).toBeCloseTo(b[i], 3));
const world = (d: Doc, id: string) => worldMatrix(d, id).elements;

/** a(gedreht, verschoben) > b > c, daneben d */
function sample(): Doc {
  let d = emptyDoc();
  d = insertNode(d, node('a', { position: [1, 2, 3], rotation: [20, 40, 60], scale: [2, 2, 2] }));
  d = insertNode(d, node('b', { position: [0, 1, 0], rotation: [0, 90, 0] }), 'a');
  d = insertNode(d, node('c', { position: [0, 0, 2] }), 'b');
  return insertNode(d, node('d', { position: [5, 0, 0], rotation: [-30, 10, 0] }));
}

describe('Hierarchie', () => {
  it('Umhängen lässt Objekte an ihrem Platz', () => {
    const d = sample();
    for (const [id, parent] of [['d', 'b'], ['c', null], ['b', 'd']] as const) {
      const moved = moveNodes(d, [id], parent);
      expect(moved.nodes[id].parent).toBe(parent);
      near(world(moved, id), world(d, id));
    }
  });
  it('verhindert Zyklen', () => {
    const d = sample();
    expect(moveNodes(d, ['a'], 'c')).toBe(d);
    expect(moveNodes(d, ['a'], 'a')).toBe(d);
  });
  it('sortiert um, auch wenn das Ziel selbst mitbewegt wird', () => {
    let d = emptyDoc();
    for (const id of ['1', '2', '3', '4']) d = insertNode(d, node(id));
    expect(moveNodes(d, ['4'], null, '2').roots).toEqual(['1', '4', '2', '3']);
    expect(moveNodes(d, ['1', '2'], null, '2').roots).toEqual(['1', '2', '3', '4']);
    expect(moveNodes(d, ['1'], null).roots).toEqual(['2', '3', '4', '1']);
  });
  it('löscht ganze Teilbäume, auch wenn Kinder mit ausgewählt sind', () => {
    const d = removeNodes(sample(), ['a', 'c']);
    expect(Object.keys(d.nodes)).toEqual(['d']);
    expect(d.roots).toEqual(['d']);
  });
  it('Duplikate sind unabhängig vom Original', () => {
    const { doc, copies } = duplicateNodes(sample(), ['a']);
    expect(copies).toHaveLength(1);
    expect(flatten(doc)).toHaveLength(7);
    expect(new Set(flatten(doc)).size).toBe(7);
    expect(flatten(removeNodes(doc, copies))).toEqual(flatten(sample()));
    for (const id of flatten(doc)) for (const c of doc.nodes[id].children) expect(doc.nodes[c].parent).toBe(id);
  });
  it('Gruppieren bewegt nichts', () => {
    const d = sample();
    const { doc, group } = groupNodes(d, ['c', 'd']);
    expect(doc.nodes[group!].children).toEqual(['c', 'd']);
    near(world(doc, 'c'), world(d, 'c'));
    near(world(doc, 'd'), world(d, 'd'));
  });
});

describe('Winkel', () => {
  it('springen nicht beim Drehen über 90° hinaus', () => {
    let last: Vec3 = [0, 0, 0];
    for (let y = 0; y <= 400; y += 7) {
      last = degFromQuat(quatFromDeg([0, y, 0]), last);
      near(last, [0, y, 0]);
    }
  });
});

describe('Gizmo', () => {
  const pose = (p: Vec3 = [0, 0, 0], q = new Quaternion(), s: Vec3 = [1, 1, 1]) => ({ position: new Vector3(...p), quaternion: q, scale: new Vector3(...s) });
  it('verschiebt in Weltkoordinaten, auch in gedrehten Eltern', () => {
    const d = sample();
    const moved = applyGizmo(d, ['c', 'd'], 'translate', pose(), pose([1, 2, 3]));
    for (const id of ['c', 'd']) near(world(moved, id).slice(12, 15), world(d, id).slice(12, 15).map((n, i) => n + [1, 2, 3][i]));
  });
  it('dreht mehrere Objekte um den gemeinsamen Punkt', () => {
    let d = emptyDoc();
    d = insertNode(d, node('l', { position: [-1, 0, 0] }));
    d = insertNode(d, node('r', { position: [1, 0, 0] }));
    d = applyGizmo(d, ['l', 'r'], 'rotate', pose(), pose([0, 0, 0], quatFromDeg([0, 90, 0])));
    near(d.nodes.r.position, [0, 0, -1]);
    near(d.nodes.l.position, [0, 0, 1]);
    near(d.nodes.r.rotation, [0, 90, 0]);
  });
  it('lässt Gesperrtes stehen und skaliert nie auf 0', () => {
    let d = updateNode(sample(), 'd', { locked: true });
    d = applyGizmo(d, ['a', 'd'], 'scale', pose(), pose([0, 0, 0], new Quaternion(), [0, 1, 1]));
    expect(d.nodes.a.scale[0]).toBeGreaterThan(0);
    expect(d.nodes.d.scale).toEqual([1, 1, 1]);
  });
});

describe('Projektdatei', () => {
  it('übersteht Speichern und Laden unverändert', () => {
    let d = sample();
    for (const t of ADDABLE_TYPES) if (t !== 'character') d = insertNode(d, createNode(t), 'd');
    d = insertCharacter(d).doc;
    expect(parseProject(serialize(d))).toEqual(d);
  });
  it('ergänzt Fehlendes und lehnt Kaputtes ab', () => {
    const raw = JSON.parse(serialize(insertNode(emptyDoc(), createNode('sun', { id: 's' }))));
    delete raw.nodes.s.props.intensity;
    raw.nodes.s.position = ['x'];
    const d = parseProject(JSON.stringify(raw));
    expect(d.nodes.s.props.intensity).toBe(createNode('sun').props.intensity);
    expect(d.nodes.s.position).toEqual([0, 0, 0]);

    raw.nodes.s.children = ['s'];
    expect(() => parseProject(JSON.stringify(raw))).toThrow(/Hierarchie/);
    expect(() => parseProject('{"a":1}')).toThrow(/keine Projektdatei/);
    expect(() => parseProject('nö')).toThrow(/JSON/);
    expect(() => parseProject(JSON.stringify({ ...raw, version: 99 }))).toThrow(/neueren Version/);
  });
});

describe('Undo/Redo', () => {
  const s = () => useStore.getState();
  beforeEach(() => s().load(emptyDoc()));
  it('stellt Stände her und verwirft Redo nach neuer Änderung', () => {
    s().add('box'); s().add('sun');
    const both = s().doc;
    s().undo();
    expect(s().doc.roots).toHaveLength(1);
    expect(s().selection).toEqual([]);
    s().redo();
    expect(s().doc).toBe(both);
    s().undo(); s().add('camera');
    expect(s().future).toEqual([]);
  });
  it('fasst eine Ziehbewegung zu einem Schritt zusammen', () => {
    s().add('box');
    const before = s().doc, id = before.roots[0];
    s().beginDrag();
    for (let i = 0; i < 20; i++) s().patchNode(id, { position: [i, 0, 0] });
    s().endDrag();
    s().undo();
    expect(s().doc).toBe(before);
  });
  it('verschmilzt nur Änderungen am selben Feld', () => {
    s().add('sun');
    const id = s().doc.roots[0], steps = s().past.length;
    s().setProp(id, 'intensity', 1); s().setProp(id, 'intensity', 2); s().setProp(id, 'color', '#ff0000');
    expect(s().past.length).toBe(steps + 2);
  });
  it('löscht nichts Gesperrtes', () => {
    s().add('box');
    s().patchNode(s().doc.roots[0], { locked: true });
    s().removeSelected();
    expect(s().doc.roots).toHaveLength(1);
  });
});

describe('Modellteile', () => {
  it('Würfel wachsen aus ihrer Mitte, auch gedreht und mit weit entferntem Drehpunkt', () => {
    const d = insertNode(sample(), createNode('cube', { id: 'w', position: [1, 0, 0], rotation: [10, 50, -20], cube: { min: [30, 4, 6], max: [34, 10, 8], faces: {} } }), 'b');
    const mid = (x: Doc) => new Vector3(2, 7 / 16, 7 / 16).applyMatrix4(worldMatrix(x, 'w')).toArray();
    const at = (s: Vec3) => ({ position: new Vector3(...mid(d)), quaternion: new Quaternion(), scale: new Vector3(...s) });
    const grown = applyGizmo(d, ['w'], 'scale', at([1, 1, 1]), at([2, 1, 3]));
    expect(grown.nodes.w.scale).toEqual([2, 1, 3]);
    near(mid(grown), mid(d));
    near(mid(setScale(d, 'w', [0.5, 4, 1])), mid(d));
    near(gizmoPoint(d, 'w', 'translate').toArray(), mid(d));
    near(gizmoPoint(d, 'w', 'rotate').toArray(), world(d, 'w').slice(12, 15));
  });
});

describe('Figur', () => {
  const figure = () => insertCharacter(emptyDoc());
  it('Füße stehen auf dem Boden, Kopf endet bei 2 Blöcken, rechts ist −X', () => {
    const { doc, id } = figure();
    const bones = bonesOf(doc, id);
    const y = (p: 'head' | 'legR') => worldMatrix(doc, bones[p]!).elements[13];
    expect(y('legR') + PART_DEFS.legR.min[1] / 16).toBe(0);
    expect(y('head') + 8 / 16).toBe(2);
    expect(worldMatrix(doc, bones.armR!).elements[12]).toBeLessThan(0);
  });
  it('Körperteile lassen sich weder löschen, umhängen, kopieren noch gruppieren', () => {
    const { doc, id } = figure();
    const head = bonesOf(doc, id).head!;
    expect(removeNodes(doc, [head])).toBe(doc);
    expect(moveNodes(doc, [head], null)).toBe(doc);
    expect(duplicateNodes(doc, [head]).copies).toEqual([]);
    expect(groupNodes(doc, [head]).group).toBeNull();
    expect(Object.keys(removeNodes(doc, [id, head]).nodes)).toHaveLength(0);
  });
  const at = (x: number, q = new Quaternion(), s: Vec3 = [1, 1, 1]) => ({ position: new Vector3(x, 0, 0), quaternion: q, scale: new Vector3(...s) });
  it('Gizmo dreht Körperteile im Gelenk und verschiebt sie einzeln', () => {
    const { doc, id } = figure();
    const arm = bonesOf(doc, id).armL!;
    const moved = applyGizmo(setPose(doc, id, BUILTIN_POSES[3].pose), [arm], 'translate', at(0), at(3));
    near([world(moved, arm)[12]], [world(setPose(doc, id, BUILTIN_POSES[3].pose), arm)[12] + 3]);
    expect(moved.nodes[bonesOf(doc, id).armR!].position).toEqual(doc.nodes[bonesOf(doc, id).armR!].position);
    const turned = applyGizmo(doc, [arm], 'rotate', at(0), at(0, quatFromDeg([-90, 0, 0])));
    near(turned.nodes[arm].rotation, [-90, 0, 0]);
    expect(turned.nodes[arm].position).toEqual(doc.nodes[arm].position);
  });
  it('die Größe eines Körperteils verzerrt nichts, was daran hängt', () => {
    const start = figure(), { id } = start, { body, armL, head } = bonesOf(start.doc, id) as Record<string, string>;
    let doc = setPose(start.doc, id, BUILTIN_POSES[3].pose);
    doc = insertNode(doc, node('schwert', { position: [0.1, -0.5, 0.2], rotation: [30, 20, 10] }), armL);
    const size = (d: Doc, n: string) => new Vector3().setFromMatrixScale(worldMatrix(d, n)).toArray();
    const wide = applyGizmo(applyGizmo(doc, [body], 'scale', at(0), at(0, new Quaternion(), [2, 1, 3])), [armL], 'scale', at(0), at(0, new Quaternion(), [1, 2, 1]));
    near(size(wide, body), [2, 1, 3]); near(size(wide, armL), [1, 2, 1]); near(size(wide, head), [1, 1, 1]); near(size(wide, 'schwert'), [1, 1, 1]);
    // Das Schultergelenk rückt mit dem Torso nach außen.
    near(new Vector3().setFromMatrixPosition(worldMatrix(wide, body).invert().multiply(worldMatrix(wide, armL))).toArray(), doc.nodes[armL].position);
    // Abhängen und wieder anhängen bewegt nichts.
    const free = moveNodes(wide, ['schwert'], null), back = moveNodes(free, ['schwert'], armL);
    near(world(free, 'schwert'), world(wide, 'schwert'));
    near(world(back, 'schwert'), world(wide, 'schwert'));
    // Mehrere Teile gemeinsam: jedes wächst selbst, auch wenn es am Torso hängt.
    const all = applyGizmo(doc, [body, head], 'scale', at(0), at(0, new Quaternion(), [2, 2, 2]));
    near(size(all, head), [2, 2, 2]);
    expect(applyGizmo(doc, Object.keys(doc.nodes), 'scale', at(0), at(0, new Quaternion(), [2, 2, 2])).nodes[head].scale).toEqual([1, 1, 1]);
    // Bleibt in der Projektdatei, lässt sich spiegeln und zurücksetzen.
    expect(parseProject(serialize(wide))).toEqual(wide);
    const mirrored = mirrorFigure(wide, id);
    expect(mirrored.nodes[bonesOf(doc, id).armR!].scale).toEqual([1, 2, 1]);
    expect(mirrorFigure(mirrored, id)).toEqual(wide);
    expect(resetShape(wide, id)).toEqual(doc);
  });
  it('Posen: setzen, lesen, doppelt spiegeln', () => {
    const { doc, id } = figure();
    for (const { pose } of BUILTIN_POSES) {
      expect(getPose(setPose(doc, id, pose), id)).toEqual(pose);
      expect(mirrorPose(mirrorPose(pose))).toEqual(pose);
    }
  });
  it('kopierte Figuren haben eigene Körperteile', () => {
    const { doc, id } = figure();
    const { doc: two, copies } = duplicateNodes(doc, [id]);
    expect(Object.keys(bonesOf(two, copies[0]))).toHaveLength(6);
    expect(bonesOf(two, copies[0]).head).not.toBe(bonesOf(two, id).head);
  });
  it('lehnt Dateien mit unvollständiger Figur ab und speichert nur benutzte Skins', () => {
    const { doc, id } = figure();
    const raw = JSON.parse(serialize({ ...doc, assets: { a: { name: 'x', data: 'data:image/png;base64,AA', kind: 'skin' as const } } }));
    expect(raw.assets).toEqual({});
    raw.nodes[id].children.pop();
    expect(() => parseProject(JSON.stringify(raw))).toThrow(/Figur/);
  });
});

describe('Skin', () => {
  const blank = (w = 64, h = 64) => new Uint8ClampedArray(w * h * 4);
  it('Box-UV trifft die bekannten Stellen des Skin-Layouts', () => {
    const s: Vec3 = [8, 8, 8];
    // Gesicht oben links = rechte Kopfseite der Figur
    expect(pixelAt({ axis: 2, dir: 1 }, [0, 7, 7], s, [0, 0])).toEqual([8, 8]);
    expect(pixelAt({ axis: 0, dir: -1 }, [0, 7, 7], s, [0, 0])).toEqual([7, 8]);
    expect(pixelAt({ axis: 0, dir: 1 }, [7, 7, 7], s, [0, 0])).toEqual([16, 8]);
    expect(pixelAt({ axis: 2, dir: -1 }, [7, 7, 0], s, [0, 0])).toEqual([24, 8]);
    expect(pixelAt({ axis: 1, dir: 1 }, [0, 7, 7], s, [0, 0])).toEqual([8, 7]);
    expect(pixelAt({ axis: 1, dir: -1 }, [0, 0, 7], s, [0, 0])).toEqual([16, 7]);
  });
  it('kein Pixel wird von zwei Flächen benutzt', () => {
    const seen = new Set<string>();
    let n = 0;
    for (const p of PARTS) for (const uv of [PART_DEFS[p].uv, PART_DEFS[p].overlayUv])
      for (const f of FACES) for (const c of faceCells(f, PART_DEFS[p].size)) { seen.add(pixelAt(f, c, PART_DEFS[p].size, uv).join()); n++; }
    expect(seen.size).toBe(n);
  });
  it('erkennt Slim an den leeren Armspalten', () => {
    const data = blank();
    expect(isSlimSkin({ size: 64, data })).toBe(true);
    data[(25 * 64 + 55) * 4 + 3] = 255;
    expect(isSlimSkin({ size: 64, data })).toBe(false);
  });
  it('spiegelt alte 64×32-Skins auf die linke Seite', () => {
    const src = blank(64, 32);
    src.set([200, 0, 0, 255], (20 * 64 + 4) * 4); // Bein vorn, außen oben
    src.set([0, 200, 0, 255], (20 * 64 + 0) * 4); // Bein-Außenseite, hinten oben
    const { data } = normalizeSkin(64, 32, src);
    expect([...data.subarray((52 * 64 + 23) * 4, (52 * 64 + 23) * 4 + 3)]).toEqual([200, 0, 0]);
    expect([...data.subarray((52 * 64 + 27) * 4, (52 * 64 + 27) * 4 + 3)]).toEqual([0, 200, 0]);
  });

  /** Skin, dessen Kopf-Overlay nur die angegebenen Pixel [x, y, alpha] enthält. */
  const hat = (...px: [number, number, number][]): SkinPixels => {
    const data = blank();
    for (const [x, y, a] of px) data.set([255, 255, 255, a], (y * 64 + x) * 4);
    return { size: 64, data };
  };
  const quads = (skin: SkinPixels, mode: '3d' | 'flat' | 'off') => buildPart('head', false, mode, skin).getAttribute('position').count / 6;
  const BASE = 6 * 64;
  it('extrudiert einzelne Overlay-Pixel zu geschlossenen Klötzchen', () => {
    expect(quads(hat([43, 11, 255]), 'off')).toBe(BASE);
    expect(quads(hat([43, 11, 255]), 'flat')).toBe(BASE + 2);
    expect(quads(hat([43, 11, 255]), '3d')).toBe(BASE + 5);
    expect(quads(hat([43, 11, 255], [44, 11, 255]), '3d')).toBe(BASE + 8);
    // An der Quaderkante kommt die Rückseite des Überstands dazu.
    expect(quads(hat([40, 11, 255]), '3d')).toBe(BASE + 6);
    // Über Eck zusammenhängend: keine Wand dazwischen.
    expect(quads(hat([40, 11, 255], [39, 11, 255]), '3d')).toBe(BASE + 8);
  });
  it('trennt halbtransparente Pixel in eine eigene Materialgruppe', () => {
    const g = buildPart('head', false, '3d', hat([43, 11, 128]));
    expect(g.groups).toHaveLength(2);
    expect(g.groups[1].count).toBe(5 * 6);
  });
  it('Flächen zeigen nach außen', () => {
    const g = buildPart('armR', true, '3d', defaultSkin());
    const [p, n] = [g.getAttribute('position'), g.getAttribute('normal')];
    const v = (i: number) => new Vector3().fromBufferAttribute(p, i);
    for (let i = 0; i < p.count; i += 3) {
      const cross = v(i + 1).sub(v(i)).cross(v(i + 2).sub(v(i)));
      expect(cross.length()).toBeGreaterThan(0);
      expect(cross.dot(new Vector3().fromBufferAttribute(n, i))).toBeGreaterThan(0);
    }
  });
});
