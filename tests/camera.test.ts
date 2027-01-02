import { Box3, Matrix4, Vector3 } from 'three';
import { describe, expect, it } from 'vitest';
import { aimOf, applyCameraPreset, BUILTIN_SHOTS, cameraPose, focusDistance, forwardOf, getCameraPreset, makeCamera, movePose, orbitPose, readCameraPreset, renderCameraId, setCameraPose, subjectBounds } from '../src/core/camera';
import { boundsOf, groupNodes, insertNode, updateNode, type Doc } from '../src/core/doc';
import { defaultDoc } from '../src/core/hero';
import { createNode } from '../src/core/nodes';
import { hasAspect, sizeFor, withAspect, withShortSide } from '../src/core/output';
import { parseProject, serialize } from '../src/core/project';

const byType = (d: Doc, t: string) => Object.values(d.nodes).find((n) => n.type === t)!.id;
const corners = (b: Box3) => Array.from({ length: 8 }, (_, i) => new Vector3(i & 1 ? b.max.x : b.min.x, i & 2 ? b.max.y : b.min.y, i & 4 ? b.max.z : b.min.z));

describe('Kamera', () => {
  it('Kreisen hält Abstand und Blickpunkt und bleibt unter dem Zenit', () => {
    const d = defaultDoc(), cam = byType(d, 'camera');
    const start = cameraPose(updateNode(d, cam, { rotation: [-10, 20, 15] }), cam);
    const aim = start.position.clone().addScaledVector(forwardOf(start.quaternion), 5);
    let p = start;
    for (let i = 0; i < 50; i++) p = orbitPose(p, 5, 0.1, -0.2);
    expect(p.position.distanceTo(aim)).toBeCloseTo(5, 5);
    expect(p.position.clone().addScaledVector(forwardOf(p.quaternion), 5).distanceTo(aim)).toBeLessThan(1e-4);
    expect(forwardOf(p.quaternion).y).toBeGreaterThan(-1);
    expect(forwardOf(p.quaternion).y).toBeCloseTo(-Math.sin((89 * Math.PI) / 180), 4);
  });
  it('Bewegen funktioniert auch in gedrehten Gruppen', () => {
    let d = defaultDoc();
    const cam = byType(d, 'camera');
    const g = groupNodes(d, [cam]);
    d = updateNode(g.doc, g.group!, { rotation: [0, 70, 0], position: [3, 1, 2] });
    const want = movePose(cameraPose(d, cam), 1, 2, 3);
    const got = cameraPose(setCameraPose(d, cam, want), cam);
    expect(got.position.distanceTo(want.position)).toBeLessThan(1e-3);
    expect(got.quaternion.angleTo(want.quaternion)).toBeLessThan(1e-3);
  });
  it('fertige Presets zeigen das ganze Motiv, in jedem Format und auch bei gedrehter Figur', () => {
    for (const ratio of [16 / 9, 1, 9 / 16]) for (const turn of [0, 130]) for (const { name, value } of BUILTIN_SHOTS) {
      let d: Doc = { ...defaultDoc(), output: { ...sizeFor(ratio, 1080), camera: '' } };
      const cam = byType(d, 'camera');
      d = applyCameraPreset(updateNode(d, byType(d, 'character'), { rotation: [0, turn, 0] }), cam, value);
      const c = makeCamera(d, cam);
      const head = Object.values(d.nodes).find((n) => n.props.part === 'head')!.id;
      const box = name === 'Porträt' ? boundsOf(d, [head], new Matrix4())! : subjectBounds(d);
      const max = Math.max(...corners(box).flatMap((p) => { const n = p.project(c); return [Math.abs(n.x), Math.abs(n.y)]; }));
      expect(max, `${name} ${ratio}`).toBeLessThan(1);
      expect(max, `${name} ${ratio}`).toBeGreaterThan(0.5);
      if (name === 'Vorne') {
        const nose = new Vector3(0, 0, 1).transformDirection(new Matrix4().makeRotationY((turn * Math.PI) / 180));
        expect(nose.dot(forwardOf(c.quaternion))).toBeLessThan(-0.99);
      }
    }
  });
  it('Kulisse zählt nur ohne Figur als Motiv', () => {
    const d = defaultDoc(), withBox = insertNode(d, createNode('box', { position: [20, 0, 0] }));
    expect(subjectBounds(withBox)).toEqual(subjectBounds(d));
    expect(subjectBounds(updateNode(withBox, byType(d, 'character'), { visible: false })).max.x).toBeCloseTo(20.5);
  });
  it('Modelle zählen neben einer Figur nur, wenn sie sie berühren', () => {
    const d = defaultDoc(), figure = byType(d, 'character');
    const withModel = (x: number) => {
      const model = createNode('model', { position: [x, 0, 0] });
      return insertNode(insertNode(d, model), createNode('cube', { cube: { min: [-24, 0, -8], max: [24, 16, 8], faces: {} } }), model.id);
    };
    expect(subjectBounds(withModel(-12))).toEqual(subjectBounds(d));
    expect(subjectBounds(withModel(0)).max.x).toBeCloseTo(1.5);
    expect(subjectBounds(updateNode(withModel(-12), figure, { visible: false })).min.x).toBeCloseTo(-13.5);
    const lamp = createNode('rim', { position: [0, 7, 1] }), aim = (doc: Doc) => aimOf(insertNode(doc, lamp), lamp.id).toArray();
    expect(aim(withModel(-12))).toEqual(aim(d));
  });
  it('stellt auf das Gesicht scharf, ohne Figur auf die feste Entfernung', () => {
    let d = defaultDoc();
    const cam = byType(d, 'camera');
    d = updateNode(d, cam, { position: [0, 1.75, 7], rotation: [0, 0, 0] });
    expect(focusDistance(d, cam)).toBeCloseTo(6.75, 5);
    expect(focusDistance(updateNode(d, cam, { props: { ...d.nodes[cam].props, focusOn: 'distance', focus: 3 } }), cam)).toBe(3);
    expect(focusDistance(updateNode(d, cam, { rotation: [0, 180, 0] }), cam)).toBe(7);
  });
  it('eigene Presets überstehen Speichern; Kaputtes fällt weg', () => {
    const d = defaultDoc(), cam = byType(d, 'camera');
    const p = getCameraPreset(d, cam);
    expect(readCameraPreset(JSON.parse(JSON.stringify(p)))).toEqual(p);
    const moved = updateNode(d, cam, { position: [9, 9, 9] });
    expect(applyCameraPreset(moved, cam, p)).toEqual(d);
    for (const bad of [null, {}, { ...p, position: [1, 2] }, { ...p, props: {} }, BUILTIN_SHOTS[0].value]) expect(readCameraPreset(bad)).toBeNull();
  });
});

describe('Bildformat', () => {
  it('rechnet Seitenverhältnis und Größe um', () => {
    expect(withAspect({ width: 1920, height: 1080 }, 9 / 16)).toEqual({ width: 1080, height: 1920 });
    expect(withShortSide({ width: 1080, height: 1920 }, 2160)).toEqual({ width: 2160, height: 3840 });
    expect(withShortSide({ width: 1920, height: 1080 }, 1440)).toEqual({ width: 2560, height: 1440 });
    expect(hasAspect({ width: 1500, height: 1080 }, 16 / 9)).toBe(false);
  });
  it('steht in der Projektdatei; alte und kaputte Werte werden ergänzt', () => {
    let d = insertNode(defaultDoc(), createNode('camera', { name: 'Zwei' }));
    const second = Object.values(d.nodes).find((n) => n.name === 'Zwei')!.id;
    expect(renderCameraId(d)).not.toBe(second);
    d = { ...d, output: { width: 800, height: 600, camera: second } };
    expect(renderCameraId(d)).toBe(second);
    expect(parseProject(serialize(d))).toEqual(d);
    const { output: _, ...old } = JSON.parse(serialize(d));
    expect(parseProject(JSON.stringify({ ...old, version: 4 })).output).toEqual({ width: 1920, height: 1080, camera: '' });
    expect(parseProject(JSON.stringify({ ...old, output: { width: 1e9, height: 'x', camera: 'weg' } })).output).toEqual({ width: 16384, height: 1080, camera: '' });
  });
});
