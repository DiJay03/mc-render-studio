import { useEffect, useRef, useState } from 'react';
import { lensOf, renderCameraId } from '../core/camera';
import { useStore } from '../core/store';
import { renderImage } from '../render/exportImage';
import { FormatFields } from './FormatFields';

export function ExportMenu() {
  const open = useStore((s) => s.dialog === 'export');
  const setOpen = (on: boolean) => useStore.getState().set({ dialog: on ? 'export' : null });
  const [wanted, setSource] = useState<'camera' | 'view'>('camera');
  const [samples, setSamples] = useState(64);
  const [transparent, setTransparent] = useState(false);
  const [progress, setProgress] = useState<number | null>(null);
  const ref = useRef<HTMLDivElement>(null);
  const doc = useStore((s) => s.doc);
  const through = useStore((s) => s.through);
  const camera = renderCameraId(doc);
  const source = !camera ? 'view' : through ? 'camera' : wanted;
  const busy = progress !== null;

  useEffect(() => {
    if (!open || busy) return;
    const close = (e: Event) => { if (e instanceof KeyboardEvent ? e.key === 'Escape' : !ref.current?.contains(e.target as Node)) setOpen(false); };
    window.addEventListener('pointerdown', close);
    window.addEventListener('keydown', close);
    return () => { window.removeEventListener('pointerdown', close); window.removeEventListener('keydown', close); };
  }, [open, busy]);

  const run = async () => {
    setProgress(0);
    try {
      const blob = await renderImage({ source, samples, transparent }, setProgress);
      if (!blob) return;
      const url = URL.createObjectURL(blob);
      const name = useStore.getState().doc.name.replace(/[\\/:*?"<>|]/g, '_');
      Object.assign(document.createElement('a'), { href: url, download: `${name}.png` }).click();
      setTimeout(() => URL.revokeObjectURL(url), 30_000);
      setOpen(false);
    } catch (e) {
      alert(`Das Bild konnte nicht exportiert werden.\n\n${e instanceof Error ? e.message : String(e)}`);
    } finally { setProgress(null); }
  };

  return (
    <div className="menu" ref={ref}>
      <button className="primary" aria-expanded={open} title="Strg+E" disabled={busy} onClick={() => setOpen(!open)}>Bild exportieren</button>
      {open && (
        <div className="menu-list export" role="dialog" aria-label="Bild exportieren">
          <label className="row"><span className="row-label">Quelle</span>
            <select aria-label="Quelle" value={source} onChange={(e) => setSource(e.target.value as 'camera' | 'view')}>
              {camera && <option value="camera">{doc.nodes[camera].name}</option>}
              {(!camera || !through) && <option value="view">Aktuelle Ansicht</option>}
            </select>
          </label>
          <FormatFields />
          <label className="row"><span className="row-label">Qualität</span>
            <select aria-label="Qualität" value={samples} onChange={(e) => setSamples(Number(e.target.value))}>
              <option value={16}>Entwurf</option><option value={64}>Hoch</option><option value={256}>Sehr hoch</option>
            </select>
          </label>
          <label className="row"><span className="row-label">Transparent</span>
            <input type="checkbox" aria-label="Transparenter Hintergrund" checked={transparent} onChange={(e) => setTransparent(e.target.checked)} />
          </label>
          {source === 'camera' && camera && lensOf(doc, camera) && !busy && <p className="note">Mit Tiefenschärfe dauert der Export etwa viermal so lange.</p>}
          <button className="primary" disabled={busy} onClick={() => void run()}>{busy ? `Rendert … ${Math.round(progress * 100)} %` : 'PNG speichern'}</button>
          {busy && <p className="note">Esc bricht ab.</p>}
        </div>
      )}
    </div>
  );
}
