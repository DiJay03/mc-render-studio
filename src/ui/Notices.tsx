import { Component, useState, type ReactNode } from 'react';
import { useStore } from '../core/store';
import { discardBackup, flushBackup, restoreBackup, useBackup } from './backup';
import { useMissingPacks } from './packs';
import { openAsUnsaved } from './files';

const when = (at: number) => {
  const d = new Date(at), time = d.toLocaleTimeString('de-DE', { hour: '2-digit', minute: '2-digit' });
  return d.toDateString() === new Date().toDateString() ? `heute, ${time} Uhr` : `${d.toLocaleDateString('de-DE')}, ${time} Uhr`;
};

export function Notices() {
  const entry = useBackup((s) => s.found[0]);
  const gpuLost = useStore((s) => s.gpuLost);
  const missing = useMissingPacks(), tab = useStore((s) => s.tab), [hidden, hide] = useState('');
  if (gpuLost) return (
    <div className="notice" role="alert">
      <p>Die Grafikkarte hat die Ansicht abgebrochen, meist wegen zu wenig Speicher. Sie kommt gleich von selbst zurück.</p>
      <button onClick={() => void flushBackup().then(() => location.reload())}>Neu laden</button>
    </div>
  );
  if (!entry) return missing.length > 0 && tab !== 'packs' && missing.join() !== hidden ? (
    <div className="notice" role="status">
      <p>Es fehlt das Texturepack „{missing.join('“, „')}“. Bis dahin siehst du die eingebauten Texturen.</p>
      <button className="primary" onClick={() => useStore.getState().set({ tab: 'packs' })}>Hochladen</button>
      <button onClick={() => hide(missing.join())}>Später</button>
    </div>
  ) : null;
  const restore = () => restoreBackup(entry, openAsUnsaved).catch((e) => {
    if (e !== openAsUnsaved.declined) alert(`Die Sicherung konnte nicht geladen werden.\n\n${e instanceof Error ? e.message : String(e)}`);
  });
  return (
    <div className="notice" role="status">
      <p>Nicht gespeicherte Arbeit gefunden: „{entry.name}“, {when(entry.at)}.</p>
      <button className="primary" onClick={() => void restore()}>Wiederherstellen</button>
      <button onClick={() => { if (confirm(`Sicherung „${entry.name}“ endgültig löschen?`)) void discardBackup(entry); }}>Löschen</button>
    </div>
  );
}

/** Statt eines leeren Fensters, falls die Oberfläche abstürzt oder der Browser kein WebGL kann. */
export class CrashGuard extends Component<{ children: ReactNode }, { error: Error | null }> {
  state = { error: null as Error | null };
  static getDerivedStateFromError(error: Error) { return { error }; }
  componentDidCatch() { void flushBackup(); }
  render() {
    const { error } = this.state;
    if (!error) return this.props.children;
    const webgl = /webgl/i.test(error.message);
    return (
      <div className="crash" role="alert">
        <h1>{webgl ? 'Die 3D-Ansicht startet nicht' : 'Da ist etwas schiefgegangen'}</h1>
        <p>{webgl
          ? 'WebGL 2 ist nicht verfügbar. Aktualisiere den Treiber der Grafikkarte. Im Browser: Hardwarebeschleunigung einschalten oder Chrome oder Edge nehmen.'
          : 'Lade die Seite neu. Nicht gespeicherte Arbeit wird danach zum Wiederherstellen angeboten.'}</p>
        <button className="primary" onClick={() => location.reload()}>Neu laden</button>
        <pre>{error.message}</pre>
      </div>
    );
  }
}
