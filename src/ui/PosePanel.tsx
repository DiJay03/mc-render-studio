import type { ReactNode } from 'react';
import { bonesOf, BUILTIN_POSES, getPose, isReshaped, mirrorFigure, pivotOf, readPoses, resetShape, setPose, setPoseOnGround, standAt, type Pose } from '../core/character';
import { jointOf, MAX_BEND } from '../core/bend';
import type { SceneNode, Vec3 } from '../core/nodes';
import { PART_DEFS, type Part } from '../core/skin';
import { useStore } from '../core/store';
import { PresetList } from './PresetList';
import { Section } from './Section';
import { ToolKeys } from './SettingsDialog';
import { NumberField } from './NumberField';

const AXES: Record<'trunk' | 'limb', string[]> = { trunk: ['Nicken', 'Drehen', 'Neigen'], limb: ['Vor/Zurück', 'Drehen', 'Seitlich'] };
/** Anordnung wie auf dem Bildschirm: Der rechte Arm der Figur ist links zu sehen. */
const LAYOUT: Part[] = ['head', 'armR', 'body', 'armL', 'legR', 'legL'];

export function Slider({ label, name, value, shown = value, limit = 180, locked, onChange }: { label: string; name: string; value: number; shown?: number; limit?: number; locked: boolean; onChange: (n: number) => void }) {
  const { beginDrag, endDrag } = useStore.getState();
  return (
    <div className="slider">
      <span className="row-label">{name}</span>
      <input
        type="range" min={-limit} max={limit} step={1} aria-label={label} disabled={locked} value={shown}
        onPointerDown={beginDrag} onPointerUp={endDrag} onPointerCancel={endDrag} onLostPointerCapture={endDrag}
        onChange={(e) => onChange(Number(e.target.value))}
      />
      <NumberField label={`${label} Grad`} value={value} step={0.5} unit="°" min={limit < 180 ? -limit : undefined} max={limit < 180 ? limit : undefined} disabled={locked} onChange={onChange} />
    </div>
  );
}

export function PosePanel({ figure, bone, locked, children }: { figure: SceneNode; bone: SceneNode | null; locked: boolean; children?: ReactNode }) {
  const doc = useStore((s) => s.doc);
  const keepGround = useStore((s) => s.keepGround);
  const { select, apply, patchNode, setProp, set } = useStore.getState();
  const bones = bonesOf(doc, figure.id);
  const part = bone?.props.part as Part | undefined;
  const reshaped = !bone && Object.values(bones).some((id) => isReshaped(doc.nodes[id]));
  const joint = bone ? jointOf(bone) : undefined;
  const names = part ? AXES[part === 'head' || part === 'body' ? 'trunk' : 'limb'] : [];

  const current = () => getPose(useStore.getState().doc, figure.id);
  const applyPose = (pose: Pose) => apply((d) => (keepGround ? setPoseOnGround : setPose)(d, figure.id, pose));

  const setAxis = (i: number, n: number) => {
    if (!bone) return;
    const rotation = [...useStore.getState().doc.nodes[bone.id].rotation] as Vec3;
    rotation[i] = n;
    patchNode(bone.id, { rotation }, `rotation${i}`);
  };

  return (
    <>
     <Section title="Pose">
      <div className="figure" role="group" aria-label="Körperteil">
        {LAYOUT.map((p) => (
          <button key={p} data-part={p} aria-pressed={part === p} onClick={() => bones[p] && select([bones[p]])}>{PART_DEFS[p].label}</button>
        ))}
      </div>
      {bone && names.map((name, i) => (
        <Slider
          key={name} label={`${bone.name} ${name}`} name={name} value={bone.rotation[i]} locked={locked} onChange={(n) => setAxis(i, n)}
          // Winkel über 180° kann der Gizmo erzeugen; der Regler zeigt dann die gleichwertige Stellung.
          shown={((((bone.rotation[i] + 180) % 360) + 360) % 360) - 180}
        />
      ))}
      {bone && joint && (
        <Slider label={`${bone.name} beugen`} name={joint.label} value={bone.props.bend as number} limit={MAX_BEND} locked={locked} onChange={(n) => setProp(bone.id, 'bend', n)} />
      )}
      {bone && children}
      {bone
        ? <div className="actions">
            <button disabled={locked} onClick={() => patchNode(bone.id, { rotation: [0, 0, 0], position: pivotOf(part!), scale: [1, 1, 1], props: { ...bone.props, bend: 0 } })}>Teil zurücksetzen</button>
            <button onClick={() => select([figure.id])}>Ganze Figur</button>
          </div>
        : <p className="note">Körperteil hier oder im Bild anklicken, dann mit <ToolKeys />.</p>}
      {reshaped && (
        <div className="actions">
          <button disabled={locked} onClick={() => apply((d) => resetShape(d, figure.id))}>Versatz und Größen zurücksetzen</button>
        </div>
      )}
      {!bone && (
        <div className="actions">
          <button aria-pressed={keepGround} title="Beim Wechsel der Pose sinkt die Figur nicht ein und schwebt nicht" onClick={() => set({ keepGround: !keepGround })}>Am Boden bleiben</button>
          <button disabled={locked} title="Stellt die Figur auf Höhe 0" onClick={() => apply((d) => standAt(d, figure.id, 0))}>Auf den Boden</button>
        </div>
      )}
     </Section>
      <PresetList<Pose>
        storageKey="mc-render-studio.poses" what="Pose" plural="Posen" locked={locked} builtin={BUILTIN_POSES.map((p) => ({ name: p.name, value: p.pose }))}
        read={(data) => readPoses(data).map((p) => ({ name: p.name, value: p.pose }))} write={(all) => all.map((p) => ({ name: p.name, pose: p.value }))}
        current={current} onApply={applyPose}
        extra={<button disabled={locked} onClick={() => apply((d) => mirrorFigure(d, figure.id))}>Spiegeln</button>}
      />
    </>
  );
}
