import { useEffect, useLayoutEffect } from 'react';
import { useFrame, useThree } from '@react-three/fiber';
import type { PerspectiveCamera } from 'three';
import { cameraPose, movePose, orbitPose, pivotDistance, scaleFov, setCameraPose, type Pose } from '../core/camera';
import { isLocked } from '../core/doc';
import { useStore } from '../core/store';
import { framePart } from './frame';
import { gizmo, looking, waiting } from './shared';

/** Blick durch die Render-Kamera. Ziehen und Mausrad bewegen hier die Kamera selbst. */
export function CameraView({ id }: { id: string }) {
  const camera = useThree((s) => s.camera) as PerspectiveCamera;
  const canvas = useThree((s) => s.gl.domElement);

  // Die freie Ansicht kommt beim Verlassen unverändert zurück.
  useLayoutEffect(() => {
    const free = { position: camera.position.clone(), quaternion: camera.quaternion.clone(), fov: camera.fov };
    waiting.free = free;
    return () => {
      waiting.free = null;
      camera.position.copy(free.position);
      camera.quaternion.copy(free.quaternion);
      camera.fov = free.fov;
      camera.updateProjectionMatrix();
    };
  }, [camera]);

  useFrame(() => {
    const { doc } = useStore.getState();
    if (!doc.nodes[id]) return;
    const pose = cameraPose(doc, id);
    camera.position.copy(pose.position);
    camera.quaternion.copy(pose.quaternion);
    const fov = scaleFov(doc.nodes[id].props.fov as number, 1 / framePart(camera.aspect, doc.output.width / doc.output.height));
    if (fov !== camera.fov) { camera.fov = fov; camera.updateProjectionMatrix(); }
  });

  useEffect(() => {
    let last: { x: number; y: number; pan: boolean } | null = null;
    let moved = false;
    const change = (fn: (pose: Pose, distance: number) => Pose, key?: string) => {
      const { doc, apply } = useStore.getState();
      if (!doc.nodes[id] || isLocked(doc, id)) return;
      const pose = cameraPose(doc, id);
      apply((d) => setCameraPose(d, id, fn(pose, pivotDistance(d, pose))), key);
    };
    const down = (e: PointerEvent) => {
      if (gizmo.hovered || last) return;
      last = { x: e.clientX, y: e.clientY, pan: e.button === 2 || e.shiftKey };
      moved = false;
    };
    const move = (e: PointerEvent) => {
      if (!last) return;
      if (looking.on) { last = { ...last, x: e.clientX, y: e.clientY }; return; }
      const dx = e.clientX - last.x, dy = e.clientY - last.y;
      // Ein Klick mit leichtem Zittern soll auswählen, nicht die Kamera verschieben.
      if (!moved && Math.hypot(dx, dy) < 4) return;
      if (!moved) { moved = true; useStore.getState().beginDrag(); }
      const { pan } = last;
      last = { x: e.clientX, y: e.clientY, pan };
      const h = canvas.clientHeight;
      change((pose, dist) => {
        if (!pan) return orbitPose(pose, dist, (-2 * Math.PI * dx) / h, (-2 * Math.PI * dy) / h);
        const unit = (2 * dist * Math.tan((camera.fov * Math.PI) / 360)) / h;
        return movePose(pose, -dx * unit, dy * unit, 0);
      });
    };
    const up = () => {
      if (moved) useStore.getState().endDrag();
      last = null;
      moved = false;
    };
    const wheel = (e: WheelEvent) => {
      e.preventDefault();
      if (useStore.getState().dragBase) return;
      const px = e.deltaY * (e.deltaMode === 1 ? 33 : 1);
      change((pose, dist) => movePose(pose, 0, 0, dist * (1 - 1.0008 ** px)), `${id}.zoom`);
    };
    const menu = (e: Event) => e.preventDefault();
    canvas.addEventListener('pointerdown', down);
    canvas.addEventListener('wheel', wheel, { passive: false });
    canvas.addEventListener('contextmenu', menu);
    window.addEventListener('pointermove', move);
    window.addEventListener('pointerup', up);
    window.addEventListener('pointercancel', up);
    return () => {
      up();
      canvas.removeEventListener('pointerdown', down);
      canvas.removeEventListener('wheel', wheel);
      canvas.removeEventListener('contextmenu', menu);
      window.removeEventListener('pointermove', move);
      window.removeEventListener('pointerup', up);
      window.removeEventListener('pointercancel', up);
    };
  }, [canvas, camera, id]);
  return null;
}
