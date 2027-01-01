import { Component, useState, type ReactNode } from 'react';
import { useStore } from '../core/store';
import { discardBackup, flushBackup, restoreBackup, useBackup } from './backup';
import { useMissingPacks } from './packs';
import { useGame } from './game';
import { openAsUnsaved } from './files';

export const when = (at: number) => {
  const d = new Date(at), time = d.toLocaleTimeString('de-DE', { hour: '2-digit', minute: '2-digit' });
  return d.toDateString() === new Date().toDateString() ? `heute, ${time} Uhr` : `${d.toLocaleDateString('de-DE')}, ${time} Uhr`;
};

/** Nach einem Absturz: alles auf einmal zurückholen, jedes Projekt in seinen Tab. */
export function Leftovers() {
  const found = useBackup((s) => s.found), [busy, setBusy] = useState(false), names = found.map((e) => `„${e.name}“`).join(', ');
  if (!found.length) return null;
  const restore = async () => {
    setBusy(true);
    for (const e of [...found].reverse()) await restoreBackup(e, openAsUnsaved).catch((error) => alert(`Die Sicherung von „${e.name}“ konnte nicht geladen werden.\n\n${error instanceof Error ? error.message : String(error)}`));
    setBusy(false);
  };
  return (
    <div className="notice" role="status">
      <p>Nicht gespeicherte Arbeit gefunden: {found.length === 1 ? `${names}, ${when(found[0].at)}` : names}.</p>
      <button className="primary" disabled={busy} onClick={() => void restore()}>{found.length > 1 ? 'Alle wiederherstellen' : 'Wiederherstellen'}</button>
      <button disabled={busy} onClick={() => { if (confirm(`${found.length === 1 ? 'Sicherung' : 'Sicherungen'} ${names} endgültig löschen?`)) for (const e of found) void discardBackup(e); }}>Löschen</button>
    </div>
  );
}


export function Notices() {
  const entry = useBackup((s) => s.found.length > 0);
  const gpuLost = useStore((s) => s.gpuLost);
  const noGame = useGame((s) => s.ready && !s.busy && !s.game), real = useStore((s) => Object.values(s.doc.nodes).some((n) => n.type === 'blocks' && n.props.models === 'game'));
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
  ) : noGame && real && tab !== 'packs' && hidden !== 'game' ? (
    <div className="notice" role="status">
      <p>Die Map ist vereinfacht dargestellt. Mit den Dateien deiner Minecraft-Installation sieht sie aus wie im Spiel.</p>
      <button className="primary" onClick={() => useStore.getState().set({ tab: 'packs' })}>Einrichten</button>
      <button onClick={() => hide('game')}>Später</button>
    </div>
  ) : null;
  return <Leftovers />;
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
