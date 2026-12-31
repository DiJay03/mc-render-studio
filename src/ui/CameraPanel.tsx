import { applyCameraPreset, BUILTIN_SHOTS, getCameraPreset, readCameraPreset, renderCameraId, type CameraPreset } from '../core/camera';
import type { SceneNode } from '../core/nodes';
import type { Preset } from '../core/preset';
import { useStore } from '../core/store';
import { Section } from './Section';
import { FormatFields } from './FormatFields';
import { PresetList } from './PresetList';

const readAll = (data: unknown): Preset<CameraPreset>[] => (Array.isArray(data) ? data : []).flatMap((e) => {
  const value = readCameraPreset(e?.value);
  return value && typeof e.name === 'string' && e.name.trim() ? [{ name: e.name.trim(), value }] : [];
});

export function CameraPanel({ node, locked }: { node: SceneNode; locked: boolean }) {
  const active = useStore((s) => renderCameraId(s.doc) === node.id);
  const through = useStore((s) => s.through) && active;
  const picking = useStore((s) => s.pickFocus === node.id);
  const { apply, set, view, lookThrough } = useStore.getState();
  return (
    <>
      {!!node.props.dof && (
        <button className="wide" disabled={locked} aria-pressed={picking} onClick={() => set({ pickFocus: picking ? null : node.id })}>
          {picking ? 'Jetzt im Bild anklicken …' : 'Schärfe im Bild wählen'}
        </button>
      )}
      <button className="wide" aria-pressed={through} onClick={() => (through ? set({ through: false }) : lookThrough(node.id))}>Durch Kamera sehen</button>
      <button className="wide" disabled={locked || through} title="Setzt die Kamera an die Stelle der freien Ansicht" onClick={() => view('cameraFromView')}>Freie Ansicht übernehmen</button>
      {!active && <p className="note">Gerendert wird mit einer anderen Kamera. „Durch Kamera sehen“ macht diese zur Render-Kamera.</p>}
      <PresetList<CameraPreset>
        storageKey="mc-render-studio.cameras" what="Kamera" plural="Kameras" builtin={BUILTIN_SHOTS} locked={locked} read={readAll}
        current={() => getCameraPreset(useStore.getState().doc, node.id)} onApply={(p) => apply((d) => applyCameraPreset(d, node.id, p))}
      />
      <Section title="Bildformat"><FormatFields /></Section>
    </>
  );
}
