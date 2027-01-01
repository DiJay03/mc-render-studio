import { useEffect, useRef, useState } from 'react';
import { create } from 'zustand';
import { useStore } from '../core/store';
import { Icon } from './icons';
import { isDirty, useTabs } from '../core/tabs';
import { saveAll } from './files';

/** Zustand der Aktualisierung, wie ihn das Windows-Programm meldet (desktop/updates.cjs). */
export interface UpdateState { version: string; source: string; phase: 'idle' | 'checking' | 'current' | 'available' | 'loading' | 'ready' | 'error'; next?: string; notes?: string; percent?: number; error?: string }
interface Bridge { get: () => Promise<UpdateState>; check: () => Promise<void>; load: () => Promise<void>; install: () => Promise<void>; source: (s: string) => Promise<string | null>; on: (f: (s: UpdateState) => void) => () => void }
const bridge = (window as { desktop?: { updates?: Bridge } }).desktop?.updates;
const useUpdates = create<{ state: UpdateState | null; open: boolean }>()(() => ({ state: null, open: false }));

export function UpdateButton() {
  const { state } = useUpdates();
  useEffect(() => {
    if (!bridge) return;
    void bridge.get().then((state) => useUpdates.setState({ state }));
    return bridge.on((state) => useUpdates.setState({ state }));
  }, []);
  if (!bridge || !state) return null;
  const fresh = state.phase === 'available' || state.phase === 'loading' || state.phase === 'ready';
  return (
    <button className={fresh ? 'primary update' : 'icon-button'} aria-label="Updates" title={fresh ? `Version ${state.next} ist da` : `Version ${state.version}, nach Updates suchen`} onClick={() => useUpdates.setState({ open: true })}>
      <Icon name="update" />{fresh && (state.phase === 'loading' ? `${Math.round(state.percent ?? 0)} %` : 'Update')}
    </button>
  );
}

export function UpdateDialog() {
  const { state, open } = useUpdates(), ref = useRef<HTMLDialogElement>(null), [source, setSource] = useState<string | null>(null);
  useStore((s) => s.doc !== s.savedDoc);
  const dirty = useTabs((s) => s.tabs).some(isDirty);
  const close = () => useUpdates.setState({ open: false });
  useEffect(() => { if (open) ref.current?.showModal(); }, [open]);
  if (!open || !state || !bridge) return null;
  const { phase } = state;
  const saveSource = async () => { const wrong = await bridge.source(source ?? ''); if (wrong) alert(wrong); else setSource(null); };
  return (
    <dialog ref={ref} className="help updates" aria-label="Updates" onClose={close} onClick={(e) => { if (e.target === ref.current) ref.current?.close(); }}>
      <div className="help-body">
        <header><h2>Updates</h2><button onClick={() => ref.current?.close()}>Schließen</button></header>
        <p>Installiert ist Version {state.version}.</p>
        <div role="status">
          {!state.source && <p>Es ist noch keine Update-Quelle eingetragen. Sobald unten eine steht, sucht das Programm bei jedem Start nach einer neuen Version.</p>}
          {phase === 'checking' && <p>Suche nach einer neuen Version …</p>}
          {phase === 'current' && <p>Du hast die neueste Version.</p>}
          {phase === 'available' && <p><strong>Version {state.next} ist da.</strong></p>}
          {phase === 'loading' && <><p>Version {state.next} wird geladen, {Math.round(state.percent ?? 0)} %</p><progress max={100} value={state.percent ?? 0} /></>}
          {phase === 'ready' && <p><strong>Version {state.next} ist geladen.</strong> Das Programm schließt sich zum Installieren und startet danach von selbst.</p>}
          {phase === 'error' && <p className="warn">{state.error}</p>}
          {state.notes && phase !== 'current' && <pre className="notes">{state.notes}</pre>}
        </div>
        <div className="buttons">
          {phase === 'available' && <button className="primary" onClick={() => void bridge.load()}>Updaten</button>}
          {phase === 'ready' && dirty && <button onClick={() => void saveAll()}>Projekte speichern</button>}
          {phase === 'ready' && <button className="primary" onClick={() => { if (!dirty || confirm('Es gibt ungespeicherte Änderungen.\n\nTrotzdem jetzt neu starten? Sie gehen dabei verloren.')) void bridge.install(); }}>Neu starten und installieren</button>}
          {state.source && ['idle', 'current', 'error'].includes(phase) && <button onClick={() => void bridge.check()}>Jetzt suchen</button>}
        </div>
        <h3>Update-Quelle</h3>
        <form className="source" onSubmit={(e) => { e.preventDefault(); void saveSource(); }}>
          <input aria-label="Update-Quelle" placeholder="name/projekt auf GitHub oder https://…" spellCheck={false} value={source ?? state.source} onChange={(e) => setSource(e.target.value)} />
          <button type="submit" disabled={source === null || source === state.source}>Übernehmen</button>
        </form>
        <p className="muted">Von dort lädt das Programm neue Versionen. Trage nur eine Adresse ein, der du vertraust.</p>
      </div>
    </dialog>
  );
}
