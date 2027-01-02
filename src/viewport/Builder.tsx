import { useEffect, useMemo, useState } from 'react';
import { useThree } from '@react-three/fiber';
import { Matrix4, Mesh, Plane, Raycaster, Vector2, Vector3, type Intersection } from 'three';
import { applyStroke, BLOCKS, cellKey, strokeCells, type BuildMode } from '../core/blocks';
import { setCrack } from '../core/cracks';
import { isLocked, updateNode, worldMatrix } from '../core/doc';
import type { Vec3 } from '../core/nodes';
import { useStore } from '../core/store';
import { CONTENT } from '../render/layers';
import { Outline } from './parts';

interface Aim { min: Vec3; max: Vec3 }

/** Baumodus: Zielrahmen unter der Maus, ein Klick setzt, ersetzt oder entfernt Blöcke. Ziehen dreht weiter die Ansicht. */
export function Builder() {
  const id = useStore((s) => s.building);
  const { gl, scene, camera } = useThree();
  const [aim, setAim] = useState<Aim | null>(null);
  const doc = useStore((s) => s.doc);
  const matrix = useMemo(() => (id && doc.nodes[id] ? worldMatrix(doc, id) : new Matrix4()), [doc, id]);

  useEffect(() => {
    if (!id) return;
    const canvas = gl.domElement, ray = new Raycaster();
    ray.layers.set(CONTENT);
    let down: { x: number; y: number } | null = null, frame = 0;

    const strokeAt = (e: PointerEvent) => {
      const { doc, build } = useStore.getState();
      const node = doc.nodes[id];
      if (!node?.cells) return null;
      const mode: BuildMode = e.shiftKey ? 'remove' : build.mode;
      const r = canvas.getBoundingClientRect();
      ray.setFromCamera(new Vector2(((e.clientX - r.left) / r.width) * 2 - 1, 1 - ((e.clientY - r.top) / r.height) * 2), camera);
      const targets: Mesh[] = [];
      scene.traverseVisible((o) => { if (o instanceof Mesh && o.userData.buildOn) targets.push(o); });
      const world = worldMatrix(doc, id), toLocal = world.clone().invert();
      const hit: Intersection | undefined = ray.intersectObjects(targets, false)[0];
      const point = new Vector3(), normal = new Vector3();
      if (hit?.face) {
        point.copy(hit.point);
        normal.copy(hit.face.normal).transformDirection(hit.object.matrixWorld);
        // Böden sind von beiden Seiten sichtbar; gebaut wird auf der Seite, die man sieht.
        if (normal.dot(ray.ray.direction) > 0) normal.negate();
      } else {
        // Ins Leere: auf der gedachten Bodenfläche des Objekts weiterbauen.
        normal.set(0, 1, 0).transformDirection(world);
        const ground = new Plane().setFromNormalAndCoplanarPoint(normal, new Vector3().setFromMatrixPosition(world));
        if (mode !== 'add' || normal.dot(ray.ray.direction) >= 0 || !ray.ray.intersectPlane(ground, point) || point.distanceTo(ray.ray.origin) > 200) return null;
      }
      point.applyMatrix4(toLocal);
      const n = normal.transformDirection(toLocal).toArray().map((v, i, all) => (Math.abs(v) === Math.max(...all.map(Math.abs)) && all.findIndex((x) => Math.abs(x) === Math.abs(v)) === i ? Math.sign(v) : 0));
      const axis = n.findIndex((v) => v !== 0), away = mode === 'add' ? 0.02 : -0.02;
      const at = point.toArray().map((v, i) => Math.floor(v + n[i] * away)) as Vec3;
      const block = BLOCKS[build.block] || doc.assets[build.block] || build.block.includes('|') ? build.block : 'grass';
      return { mode, stroke: strokeCells(build.brush, mode, at, axis, block) };
    };

    const move = (e: PointerEvent) => {
      if (e.buttons) return;
      cancelAnimationFrame(frame);
      frame = requestAnimationFrame(() => {
        const s = strokeAt(e);
        if (!s) return setAim(null);
        const at = s.stroke.map(([c]) => c), pick = (f: (...n: number[]) => number, add: number) => [0, 1, 2].map((i) => f(...at.map((c) => c[i])) + add) as Vec3;
        const next = { min: pick(Math.min, 0), max: pick(Math.max, 1) };
        setAim((old) => (old && old.min.join() === next.min.join() && old.max.join() === next.max.join() ? old : next));
      });
    };
    const press = (e: PointerEvent) => { down = e.button === 0 ? { x: e.clientX, y: e.clientY } : null; };
    const release = (e: PointerEvent) => {
      if (e.button !== 0 || !down || Math.hypot(e.clientX - down.x, e.clientY - down.y) > 4) return;
      down = null;
      if (isLocked(useStore.getState().doc, id)) return;
      const s = strokeAt(e);
      if (s) useStore.getState().apply((d) => {
        const cells = applyStroke(d.nodes[id].cells!, s.mode, s.stroke);
        // Ein neuer Block an derselben Stelle ist wieder heil.
        const cracks = s.stroke.reduce((c, [at]) => (c?.[cellKey(at)] === undefined ? c : setCrack(c, cellKey(at), null)), d.nodes[id].cracks);
        return cells === d.nodes[id].cells ? d : updateNode(d, id, { cells, cracks });
      });
    };
    const leave = () => { cancelAnimationFrame(frame); setAim(null); };
    canvas.addEventListener('pointermove', move);
    canvas.addEventListener('pointerdown', press);
    canvas.addEventListener('pointerup', release);
    canvas.addEventListener('pointerleave', leave);
    return () => {
      leave();
      canvas.removeEventListener('pointermove', move);
      canvas.removeEventListener('pointerdown', press);
      canvas.removeEventListener('pointerup', release);
      canvas.removeEventListener('pointerleave', leave);
    };
  }, [id, gl, scene, camera]);

  if (!id || !aim) return null;
  const grow = 0.01;
  return (
    <group matrixAutoUpdate={false} matrix={matrix}>
      <Outline key={[...aim.min, ...aim.max].join()} min={aim.min.map((v) => v - grow) as Vec3} max={aim.max.map((v) => v + grow) as Vec3} width={2.5} />
    </group>
  );
}
