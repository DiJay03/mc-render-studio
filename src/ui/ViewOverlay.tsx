import { useEffect, useState } from 'react';
import { renderCameraId } from '../core/camera';
import { isLocked } from '../core/doc';
import { FOV, VIEW_FOV } from '../core/nodes';
import { keyLabel, keysFor, type ActionId } from '../core/shortcuts';
import { useHint, useSettings } from '../core/settings';
import { useStore } from '../core/store';
import { stage } from '../render/stage';
import { FRAME, INSET_MARGIN, insetSize } from '../viewport/frame';
import { toggleCameraWindow } from './cameraWindow';
import { NumberRow } from './FieldRow';
import { Icon } from './icons';

const VERBS = { add: 'setzt Blöcke', remove: 'entfernt Blöcke', paint: 'ersetzt Blöcke' };

/** Schalter, Bildrahmen und Rand des kleinen Kamerabilds über der 3D-Ansicht. */
export function ViewOverlay() {
  const output = useStore((s) => s.doc.output);
  const id = useStore((s) => renderCameraId(s.doc));
  const name = useStore((s) => (id ? s.doc.nodes[id].name : ''));
  const fov = useStore((s) => (id ? (s.doc.nodes[id].props.fov as number) : 0));
  const locked = useStore((s) => !!id && isLocked(s.doc, id));
  const { proof, viewFov, through: wanted, showInset, insetScale, cameraWindow, guides, pickFocus, building, build } = useStore();
  const { set, setProp, toggleProof } = useStore.getState();
  const through = wanted && !!id, hint = useHint();
  const aspect = output.width / output.height;
  return (
    <>
      {through && !proof && (
        <div className="frame-area">
          <div className="frame" data-guides={guides || undefined} style={{ aspectRatio: aspect, width: `min(${FRAME * 100}cqw, ${FRAME * 100 * aspect}cqh)` }} />
        </div>
      )}
      <div className="view-bar">
        <button aria-pressed={through} disabled={!id} title={hint('Zwischen freier Ansicht und Render-Kamera wechseln', 'camera')} onClick={() => set({ through: !through })}>Kamera-Ansicht</button>
        <button className={proof ? 'primary' : undefined} aria-pressed={!!proof} title={hint('Zeigt genau das Bild, das beim Export entsteht: nur der Bildausschnitt, ohne Hilfslinien', 'render')} onClick={toggleProof}>Render-Vorschau</button>
        {proof ? <ProofTag /> : through
          ? <button aria-pressed={guides} title="Hilfslinien für den Bildaufbau, nicht im Export" onClick={() => set({ guides: !guides })}>Drittel</button>
          : <button aria-pressed={showInset && !!id} disabled={!id || cameraWindow} onClick={() => set({ showInset: !showInset })}>Kamerabild</button>}
        <button aria-pressed={cameraWindow} disabled={!id && !cameraWindow} title="Kamerabild in einem eigenen Fenster, zum Beispiel auf dem zweiten Bildschirm" onClick={toggleCameraWindow}><Icon name="window" />Eigenes Fenster</button>
        <div className="fov" title={through ? `Sichtfeld von „${name}“: klein wirkt nah und flach, groß weit und räumlich` : 'Sichtfeld der freien Ansicht. Das fertige Bild der Kamera ändert sich dadurch nicht.'}>
          <span>FOV</span>
          {through
            ? <NumberRow field={FOV} value={fov} name="FOV der Kamera" disabled={locked} onChange={(n) => setProp(id, 'fov', n)} />
            : <NumberRow field={VIEW_FOV} value={viewFov} name="FOV der freien Ansicht" disabled={false} onChange={(n) => set({ viewFov: n })} />}
        </div>
        {building && <span className="tag" role="status">Baumodus: Klick {VERBS[build.mode]}, Umschalt+Klick entfernt. Esc beendet.</span>}
        {pickFocus && <span className="tag" role="status">Klicke auf das, was scharf sein soll. Esc bricht ab.</span>}
      </div>
      {!through && !proof && id && showInset && !cameraWindow && (
       <div className="inset-box" style={{ ...insetSize(output, insetScale), right: INSET_MARGIN, bottom: INSET_MARGIN }}>
        <button className="inset" title={hint('Durch diese Kamera sehen', 'camera')} aria-label={`Bild von ${name}`} onClick={() => set({ through: true })}>
          <span>{name}</span>
        </button>
        <div
          className="grip" title="Ziehen macht das Kamerabild größer oder kleiner, Doppelklick stellt zurück" onDoubleClick={() => set({ insetScale: 1 })}
          onPointerDown={(e) => { e.preventDefault(); e.stopPropagation(); e.currentTarget.setPointerCapture(e.pointerId); }}
          onPointerMove={(e) => {
            if (!e.currentTarget.hasPointerCapture(e.pointerId)) return;
            const area = e.currentTarget.closest('.viewport')!.getBoundingClientRect(), full = insetSize(output, 1);
            const s = Math.max((area.right - INSET_MARGIN - e.clientX) / full.width, (area.bottom - INSET_MARGIN - e.clientY) / full.height);
            set({ insetScale: Math.min(4, (area.width * 0.7) / full.width, (area.height * 0.8) / full.height, Math.max(0.5, s)) });
          }}
        />
       </div>
      )}
      <p className="hints">
        <span><kbd>Links ziehen</kbd> {through ? 'Kamera kreisen' : 'Drehen'}</span><span><kbd>Rechts ziehen</kbd> Verschieben</span>
        <span><kbd>Mausrad</kbd> {through ? 'Kamera vor/zurück' : 'Zoom'}</span>
        <FlyHint />
        {!through && <><span><Keys ids={['focus']} /> Fokus</span><span><Keys ids={['tool.translate', 'tool.rotate', 'tool.scale']} /> Werkzeug</span></>}
      </p>
    </>
  );
}

function Keys({ ids }: { ids: ActionId[] }) {
  const keys = useSettings((s) => s.keys);
  return ids.map((id) => keysFor(keys, id)[0]).filter(Boolean).map((k) => <kbd key={k}>{keyLabel(k)} </kbd>);
}
const FlyHint = () => (useSettings((s) => s.fly) === 'off' ? null : <span><Keys ids={['fly.forward', 'fly.left', 'fly.back', 'fly.right']} /> Fliegen</span>);

/** Größe des fertigen Bilds und wie weit die Vorschau schon ist. */
function ProofTag() {
  const { width, height } = useStore((s) => s.doc.output), [percent, setPercent] = useState(0);
  useEffect(() => {
    stage.onProof = (f) => setPercent(Math.floor(f * 100));
    return () => { stage.onProof = () => {}; };
  }, []);
  return <span className="tag proof-tag">{width} × {height} · {percent < 100 ? `wird feiner … ${percent} %` : 'fertig'}</span>;
}
