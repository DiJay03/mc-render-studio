import { useEffect, useRef, useState } from 'react';
import { Canvas, useThree } from '@react-three/fiber';
import { GizmoHelper, GizmoViewport, Grid, OrbitControls } from '@react-three/drei';
import { Box3, MOUSE, Sphere, Vector3, type PerspectiveCamera } from 'three';
import { renderCameraId, setCameraPose } from '../core/camera';
import { worldMatrix } from '../core/doc';
import { useStore } from '../core/store';
import { CONTENT } from '../render/layers';
import { RenderLoop } from '../render/RenderLoop';
import { Builder } from './Builder';
import { CameraView } from './CameraView';
import { Gizmo } from './Gizmo';
import { NodeView } from './NodeView';
import { gizmo, sceneObjects } from './shared';

export function Viewport() {
  const roots = useStore((s) => s.doc.roots);
  const world = useStore((s) => s.doc.world);
  const through = useStore((s) => (s.through ? renderCameraId(s.doc) : null));
  // Merkt sich den Drehpunkt der freien Ansicht, während durch die Kamera geschaut wird.
  const [target] = useState(() => new Vector3(0, 0.8, 0));
  return (
    <Canvas
      flat frameloop="demand" shadows="percentage" dpr={[1, 2]}
      camera={{ position: [5, 3.5, 7], fov: 40, near: 0.05, far: 500 }}
      onPointerMissed={(e) => {
        const { pickFocus, building, select } = useStore.getState();
        if (e.type === 'click' && !gizmo.hovered && !pickFocus && !building) select([]);
      }}
    >
      <RenderLoop />
      <hemisphereLight layers={CONTENT} color={world.skyColor} groundColor={world.groundColor} intensity={world.ambient} />
      {roots.map((id) => <NodeView key={id} id={id} />)}
      {world.grid && (
        <Grid
          position={[0, 0.003, 0]} infiniteGrid fadeDistance={45} fadeStrength={1.5}
          cellSize={1} cellThickness={0.6} cellColor="#5b6472" sectionSize={8} sectionThickness={1} sectionColor="#8b95a5"
        />
      )}
      <Gizmo />
      <Builder />
      {through ? <CameraView id={through} /> : <OrbitControls
        makeDefault zoomToCursor enableDamping={false} minDistance={0.2} maxDistance={200} target={target}
        onChange={(e) => target.copy((e!.target as unknown as { target: Vector3 }).target)}
        mouseButtons={{ LEFT: MOUSE.ROTATE, MIDDLE: MOUSE.ROTATE, RIGHT: MOUSE.PAN }}
      />}
      <ViewCommands />
      {!through && <GizmoHelper alignment="top-right" margin={[56, 56]} renderPriority={2}>
        <GizmoViewport axisColors={['#d9534f', '#6fae4a', '#4a86d9']} labelColor="#14171c" />
      </GizmoHelper>}
    </Canvas>
  );
}

function ViewCommands() {
  const command = useStore((s) => s.viewCommand);
  const camera = useThree((s) => s.camera) as PerspectiveCamera;
  const controls = useThree((s) => s.controls) as unknown as { target: Vector3; update: () => void } | null;
  const done = useRef(0);

  useEffect(() => {
    if (!command || !controls || command.seq === done.current) return;
    done.current = command.seq;
    const { doc, selection, apply } = useStore.getState();

    if (command.kind === 'cameraFromView') {
      const id = selection[selection.length - 1];
      if (doc.nodes[id]?.type !== 'camera') return;
      apply((d) => setCameraPose(d, id, camera));
      return;
    }

    const dir = camera.position.clone().sub(controls.target);
    if (command.kind === 'focus') {
      const box = new Box3();
      for (const id of selection.length ? selection : doc.roots) {
        const o = sceneObjects.get(id);
        if (o) box.union(new Box3().setFromObject(o));
      }
      if (box.isEmpty()) {
        const id = selection[selection.length - 1];
        if (!id) return;
        box.setFromCenterAndSize(new Vector3().setFromMatrixPosition(worldMatrix(doc, id)), new Vector3(1, 1, 1));
      }
      const sphere = box.getBoundingSphere(new Sphere());
      controls.target.copy(sphere.center);
      // Auch im Hochformat soll das Objekt ganz ins Bild passen.
      const half = Math.atan(Math.tan((camera.fov * Math.PI) / 360) * Math.min(1, camera.aspect));
      dir.setLength(Math.min(150, Math.max(0.6, (sphere.radius / Math.sin(half)) * 1.15)));
    } else {
      const axis = { front: [0, 0, 1], side: [1, 0, 0], top: [0, 1, 0.0001] }[command.kind];
      dir.fromArray(axis).setLength(camera.position.distanceTo(controls.target));
    }
    camera.position.copy(controls.target).add(dir);
    controls.update();
  }, [command, controls, camera]);
  return null;
}
