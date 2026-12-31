import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { TransformControls } from '@react-three/drei';
import { MathUtils, Object3D, Quaternion, Vector3 } from 'three';
import { canMovePivot, setPivot } from '../core/bbmodel';
import { renderCameraId } from '../core/camera';
import { worldMatrix, type Doc } from '../core/doc';
import { NODE_DEFS } from '../core/nodes';
import { useStore } from '../core/store';
import { applyGizmo, gizmoPoint, gizmoTargets, type GizmoPose } from '../core/transform';
import { gizmo } from './shared';

const poseOf = (o: Object3D): GizmoPose => ({
  position: o.position.clone(), quaternion: o.quaternion.clone(), scale: o.scale.clone(),
});

export function Gizmo() {
  const doc = useStore((s) => s.doc);
  const selection = useStore((s) => s.selection);
  const tool = useStore((s) => s.tool);
  const space = useStore((s) => s.space);
  const snap = useStore((s) => s.snap);
  const snapStep = useStore((s) => s.snapStep);
  const ctrl = useCtrlKey();

  // Der Gizmo bewegt nur diesen Stellvertreter; daraus wird die Änderung für alle Objekte berechnet.
  const [proxy] = useState(() => new Object3D());
  const drag = useRef<{ base: Doc; ids: string[]; start: GizmoPose } | null>(null);

  // Beim Blick durch die Kamera säße ihr Gizmo mitten im Auge.
  const inside = useStore((s) => (s.through ? renderCameraId(s.doc) : null));
  const ids = gizmoTargets(doc, selection, tool === 'select' ? 'translate' : tool).filter((id) => id !== inside);
  const pivot = useStore((s) => s.pivotMode) && ids.length === 1 && canMovePivot(doc.nodes[ids[0]]) ? ids[0] : null;
  const mode = pivot ? 'translate' : tool;
  const building = useStore((s) => !!s.building);
  const shown = !building && mode !== 'select' && ids.length > 0 && !(mode === 'scale' && ids.every((id) => !NODE_DEFS[doc.nodes[id].type].scalable));

  const syncProxy = () => {
    const { doc, selection, tool, pivotMode } = useStore.getState();
    // Drehpunkt verschieben: Dann sitzt der Gizmo auf ihm statt in der Mitte des Teils.
    const mode = pivotMode || tool === 'select' ? 'rotate' : tool;
    const ids = gizmoTargets(doc, selection, tool === 'select' ? 'translate' : tool);
    if (!ids.length) return;
    const active = [...selection].reverse().find((id) => ids.includes(id))!;
    const q = new Quaternion(), v = new Vector3(), mid = new Vector3();
    worldMatrix(doc, active).decompose(v, q, new Vector3());
    for (const id of ids) mid.add(gizmoPoint(doc, id, mode));
    proxy.position.copy(mid.divideScalar(ids.length));
    proxy.quaternion.copy(q);
    proxy.scale.set(1, 1, 1);
    proxy.updateMatrixWorld();
  };
  useLayoutEffect(() => { if (!drag.current) syncProxy(); }, [doc, selection, tool, pivot]);

  const finish = () => {
    if (!drag.current) return;
    drag.current = null;
    useStore.getState().endDrag();
    syncProxy();
  };
  // Falls der Gizmo mitten in der Bewegung verschwindet, darf der Undo-Schritt nicht offen bleiben.
  useEffect(() => { if (!shown) finish(); }, [shown]);

  const snapping = snap !== ctrl;
  return (
    <>
      <primitive object={proxy} />
      {shown && (
        <TransformControls
          ref={(c) => { gizmo.controls = c as unknown as typeof gizmo.controls; }} object={proxy} mode={mode} space={space} size={0.85}
          translationSnap={snapping ? snapStep : null}
          rotationSnap={snapping ? MathUtils.degToRad(15) : null}
          scaleSnap={snapping ? 0.1 : null}
          onMouseDown={() => {
            useStore.getState().beginDrag();
            drag.current = { base: useStore.getState().doc, ids, start: poseOf(proxy) };
          }}
          onObjectChange={() => {
            const d = drag.current;
            if (d) useStore.getState().apply(() => pivot ? setPivot(d.base, pivot, proxy.position) : applyGizmo(d.base, d.ids, mode, d.start, poseOf(proxy)));
          }}
          onMouseUp={finish}
        />
      )}
    </>
  );
}

/** Strg gehalten kehrt den Einrasten-Schalter kurzzeitig um. */
function useCtrlKey() {
  const [held, setHeld] = useState(false);
  useEffect(() => {
    const on = (e: KeyboardEvent) => setHeld(e.ctrlKey || e.metaKey);
    const off = () => setHeld(false);
    window.addEventListener('keydown', on);
    window.addEventListener('keyup', on);
    window.addEventListener('blur', off);
    return () => {
      window.removeEventListener('keydown', on);
      window.removeEventListener('keyup', on);
      window.removeEventListener('blur', off);
    };
  }, []);
  return held;
}
