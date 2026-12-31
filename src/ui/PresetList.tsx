import { useRef, useState } from 'react';

import { Section } from './Section';
import type { Preset } from '../core/preset';

/** Fertige und eigene Presets. Eigene liegen im Browser-Speicher und lassen sich als Datei sichern. */
export function PresetList<T>({ storageKey, what, plural, builtin, locked = false, read, write = (v) => v, current, onApply, extra, icon }: {
  storageKey: string; what: string; plural: string; builtin: Preset<T>[]; locked?: boolean;
  /** Prüft gespeicherte oder importierte Daten; Ungültiges wird weggelassen. */
  read: (data: unknown) => Preset<T>[];
  write?: (presets: Preset<T>[]) => unknown;
  current: () => T; onApply: (value: T) => void; extra?: React.ReactNode;
  /** Kleines Bild vor dem Namen. */
  icon?: (value: T) => React.ReactNode;
}) {
  const [own, setOwn] = useState(() => { try { return read(JSON.parse(localStorage.getItem(storageKey) ?? '[]')); } catch { return []; } });
  const [name, setName] = useState<string | null>(null);
  const file = useRef<HTMLInputElement>(null);

  const store = (next: Preset<T>[]) => {
    try { localStorage.setItem(storageKey, JSON.stringify(write(next))); setOwn(next); }
    catch { alert('Das Preset konnte nicht gespeichert werden: Der Speicher ist voll oder gesperrt.'); }
  };
  const merge = (add: Preset<T>[]) => { const names = new Set(add.map((p) => p.name)); return [...own.filter((p) => !names.has(p.name)), ...add]; };
  const save = () => {
    const n = name?.trim();
    if (!n) return;
    if (own.some((p) => p.name === n) && !confirm(`„${n}“ gibt es schon. Ersetzen?`)) return;
    store(merge([{ name: n, value: current() }]));
    setName(null);
  };
  const exportAll = () => {
    const url = URL.createObjectURL(new Blob([JSON.stringify(write(own), null, 2)], { type: 'application/json' }));
    Object.assign(document.createElement('a'), { href: url, download: `${plural.toLowerCase()}.json` }).click();
    setTimeout(() => URL.revokeObjectURL(url), 10_000);
  };
  const importFile = async (f: File) => {
    let presets: Preset<T>[] = [];
    try { presets = read(JSON.parse(await f.text())); } catch { /* wird unten gemeldet */ }
    if (presets.length) store(merge(presets)); else alert(`In dieser Datei sind keine ${plural}.`);
  };

  return (
    <Section title={`${what}-Presets`}>
      <div className="chips" data-icons={!!icon || undefined}>
        {builtin.map((p) => <button key={p.name} disabled={locked} onClick={() => onApply(p.value)}>{icon?.(p.value)}{p.name}</button>)}
      </div>
      {own.length > 0 && (
        <div className="chips own" data-icons={!!icon || undefined}>
          {own.map((p) => (
            <span key={p.name} className="chip">
              <button disabled={locked} onClick={() => onApply(p.value)}>{icon?.(p.value)}{p.name}</button>
              <button aria-label={`${what} ${p.name} löschen`} onClick={() => { if (confirm(`${what} „${p.name}“ löschen?`)) store(own.filter((x) => x !== p)); }}>×</button>
            </span>
          ))}
        </div>
      )}
      {name === null
        ? <div className="actions"><button onClick={() => setName('')}>{what} speichern</button>{extra}</div>
        : <form className="actions" onSubmit={(e) => { e.preventDefault(); save(); }}>
            <input className="rename" autoFocus placeholder="Name" aria-label={`Name: ${what}`} value={name} onChange={(e) => setName(e.target.value)} onKeyDown={(e) => { if (e.key === 'Escape') setName(null); }} />
            <button type="submit" disabled={!name.trim()}>Speichern</button>
          </form>}
      <div className="actions">
        <button disabled={!own.length} onClick={exportAll}>Exportieren</button>
        <button onClick={() => file.current!.click()}>Importieren</button>
        <input ref={file} type="file" accept=".json" hidden aria-label={`${plural}-Datei`} onChange={(e) => { const f = e.target.files?.[0]; e.target.value = ''; if (f) void importFile(f); }} />
      </div>
    </Section>
  );
}
