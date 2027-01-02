import { describe, expect, it } from 'vitest';
import { Vector3 } from 'three';
import { insertCharacter } from '../src/core/character';
import { aimOf } from '../src/core/camera';
import { boundsOf, emptyDoc, insertNode, updateNode, worldMatrix } from '../src/core/doc';
import { defaultDoc } from '../src/core/hero';
import { createNode } from '../src/core/nodes';
import { parseProject, serialize } from '../src/core/project';
import { analyzeSky, skyDirection } from '../src/core/sky';
import { buildStage } from '../src/core/stageGeometry';
import { DEFAULT_WORLD, DOMES, domeAngles, domeDirection, GRADIENTS, PATTERNS, WORLD_FIELDS } from '../src/core/world';
import { domeLight } from '../src/core/sky';
import { Matrix4 } from 'three';

const JPG = 'data:image/jpeg;base64,AAAA';

describe('Umgebung', () => {
  it('Hintergrundbild bleibt in der Projektdatei, Unbenutztes und Fremdes nicht', () => {
    const d = defaultDoc();
    d.assets = { a: { name: 'Foto', data: JPG, kind: 'backdrop' }, b: { name: 'Rest', data: JPG, kind: 'backdrop' } };
    d.world = { ...d.world, backdrop: 'sky', sky: 'a', skyRotation: 40 };
    const back = parseProject(serialize(d));
    expect(Object.keys(back.assets)).toEqual(['a']);
    expect(back.world).toEqual(d.world);
    const raw = JSON.parse(serialize(d));
    raw.assets.a.data = 'https://example.com/x.jpg';
    expect(parseProject(JSON.stringify(raw)).world.sky).toBe('');
  });
  it('alte Projekte behalten Aussehen und Richtung der Spotlichter', () => {
    const d = insertNode(defaultDoc(), createNode('spot', { id: 'l' }));
    const raw = JSON.parse(serialize(d));
    raw.version = 5;
    raw.world = { background: '#112233', skyColor: '#d3dcff', groundColor: '#a98f8a', ambient: 0.8, grid: true };
    delete raw.nodes.l.props.aim;
    const back = parseProject(JSON.stringify(raw));
    expect(back.world).toEqual({ ...DEFAULT_WORLD, background: '#112233' });
    expect(back.nodes.l.props.aim).toBe(false);
  });
});

describe('Himmel, Verläufe und Formen', () => {
  it('Richtungen lassen sich hin und zurück rechnen', () => {
    for (const [turn, height] of [[0, 0], [20, 30], [-135, -10], [179, 60]]) expect(domeAngles(domeDirection(turn, height))).toEqual({ turn, height });
    expect(domeDirection(0, 0)[2]).toBe(-1);
    expect(domeDirection(90, 0)[0]).toBeCloseTo(1);
  });
  it('Vorlagen enthalten nur gültige Werte und überstehen das Speichern', () => {
    for (const { name, value } of [...DOMES, ...GRADIENTS, ...PATTERNS]) {
      for (const key of Object.keys(value)) expect(WORLD_FIELDS.some((f) => f.key === key), `${name}: ${key}`).toBe(true);
      const world = { ...DEFAULT_WORLD, ...value };
      expect(parseProject(serialize({ ...defaultDoc(), world })).world, name).toEqual(world);
    }
    // Ein Verlauf lässt Formen und Licht in Ruhe, eine Form den Verlauf.
    expect(Object.keys(GRADIENTS[0].value).some((k) => k.startsWith('shape') || k === 'ambient')).toBe(false);
    expect(Object.keys(PATTERNS[0].value).every((k) => k.startsWith('shape'))).toBe(true);
  });
  it('Licht kommt von der Sonne am Himmel, sonst vom Mond', () => {
    const w = { ...DEFAULT_WORLD, ...DOMES[0].value, sunTurn: 90, sunHeight: 40 };
    expect(domeLight(w).toSun.toArray()).toEqual(expect.arrayContaining([expect.closeTo(Math.cos((40 * Math.PI) / 180))]));
    expect(domeLight({ ...w, sunSize: 0, moonSize: 5, moonTurn: -90, moonHeight: 40 }).toSun.x).toBeLessThan(-0.7);
  });
});

describe('Licht', () => {
  it('Lampe zielt auf die Figur, auch in gedrehten Gruppen', () => {
    let d = insertNode(insertCharacter(emptyDoc()).doc, createNode('group', { id: 'g', position: [1, 2, 3], rotation: [20, 50, 0] }));
    d = insertNode(d, createNode('rim', { id: 'r' }), 'g');
    const world = aimOf(d, 'r').applyMatrix4(worldMatrix(d, 'r'));
    expect(world.distanceTo(new Vector3(0, 1, 0))).toBeLessThan(0.05);
    expect(aimOf(updateNode(d, 'r', { props: { ...d.nodes.r.props, aim: false } }), 'r').toArray()).toEqual([0, 0, -1]);
  });
  it('findet Sonne und Farben im Panorama, auch gedreht', () => {
    const width = 64, height = 32, data = new Float32Array(width * height * 3);
    for (let y = 0; y < height; y++) for (let x = 0; x < width; x++) data.set(y < 16 ? [0.2, 0.4, 0.9] : [0.4, 0.3, 0.1], (y * width + x) * 3);
    data.set([50, 45, 30], (8 * width + 40) * 3);
    const light = analyzeSky({ width, height, data }, 90);
    expect(light.toSun.distanceTo(skyDirection(40.5 / 64, 8.5 / 32, 90))).toBeLessThan(1e-6);
    const [r, , b] = [1, 3, 5].map((i) => parseInt(light.skyColor.slice(i, i + 2), 16));
    expect(b).toBeGreaterThan(r);
    expect(parseInt(light.groundColor.slice(1, 3), 16)).toBeGreaterThan(parseInt(light.groundColor.slice(5, 7), 16));
  });
  it('Bühne: Normalen zeigen zur Szene und die Hülle stimmt', () => {
    const g = buildStage(), p = g.getAttribute('position'), n = g.getAttribute('normal'), idx = g.getIndex()!;
    for (let i = 0; i < idx.count; i += 3) {
      const [a, b, c] = [0, 1, 2].map((k) => new Vector3().fromBufferAttribute(p, idx.getX(i + k)));
      const face = b.sub(a).cross(c.sub(a)).normalize();
      expect(face.dot(new Vector3().fromBufferAttribute(n, idx.getX(i)))).toBeGreaterThan(0.99);
    }
    g.computeBoundingBox();
    const d = insertNode(defaultDoc(), createNode('stage', { id: 's', position: [0, 0, 0], scale: [1, 1, 1] }));
    expect(boundsOf(d, ['s'], new Matrix4())!.max.distanceTo(g.boundingBox!.max)).toBeLessThan(1e-6);
  });
});
