import { useEffect, useRef, useState } from 'react';
import type { Field, PropValue } from '../core/nodes';
import { change, STANDARD, useKey, useSettings, type Settings } from '../core/settings';
import { ACTIONS, actionOf, bindKey, comboOf, isFree, isMove, keyLabel, keyName, keysFor, type Action, type ActionId } from '../core/shortcuts';
import { useStore } from '../core/store';
import { FieldRow } from './FieldRow';
import { Icon } from './icons';

const FLY: Field[] = [
  { key: 'fly', label: 'Fliegen', kind: 'choice', default: 'always', options: [{ value: 'always', label: 'Immer mit den Tasten' }, { value: 'mouse', label: 'Nur mit gehaltener rechter Maustaste' }, { value: 'off', label: 'Aus' }] },
  { key: 'speed', label: 'Tempo', kind: 'number', default: STANDARD.speed, min: 1, max: 60, step: 0.5, unit: ' Blöcke/s', showIf: (p) => p.fly !== 'off' },
  { key: 'look', label: 'Maus beim Umsehen', kind: 'number', default: STANDARD.look, min: 10, max: 400, step: 5, unit: '%', showIf: (p) => p.fly !== 'off' },
  { key: 'dive', label: 'In Blickrichtung fliegen', kind: 'bool', default: false, showIf: (p) => p.fly !== 'off' },
];
const GROUPS = [...new Set(ACTIONS.map((a) => a.group))];

/** Tasten der drei Werkzeuge für Hinweise */
export const ToolKeys = () => { const [g, r, s] = [useKey('tool.translate'), useKey('tool.rotate'), useKey('tool.scale')]; return <>{g} verschieben, {r} drehen oder {s} skalieren</>; };

export function SettingsDialog() {
  const open = useStore((s) => s.dialog === 'settings'), ref = useRef<HTMLDialogElement>(null);
  useEffect(() => { if (open) ref.current?.showModal(); }, [open]);
  if (!open) return null;
  return (
    <dialog ref={ref} className="help settings" aria-labelledby="settings-title" onClose={() => useStore.getState().set({ dialog: null })} onClick={(e) => { if (e.target === ref.current) ref.current?.close(); }}>
      <div className="help-body"><Body close={() => ref.current?.close()} /></div>
    </dialog>
  );
}

function Body({ close }: { close: () => void }) {
  const settings = useSettings(), { keys } = settings;
  const [wait, setWait] = useState<{ id: ActionId; slot: number } | null>(null), [note, setNote] = useState('');
  useEffect(() => {
    if (!wait) return;
    const stop = (e: Event) => { e.preventDefault(); e.stopPropagation(); };
    const bind = (combo: string) => {
      const { map, taken } = bindKey(useSettings.getState().keys, wait.id, wait.slot, combo);
      change({ keys: map });
      setNote(taken.length ? `${keyLabel(combo)} gehörte zu ${taken.map((t) => `„${actionOf(t)!.label}“`).join(' und ')} und ist dort jetzt frei.` : '');
      setWait(null);
    };
    const down = (e: KeyboardEvent) => {
      stop(e);
      if (e.key === 'Escape') return setWait(null);
      if (isMove(wait.id)) { const k = keyName(e); if (/^(Ctrl|Alt)$/.test(k)) return setNote('Strg und Alt gehören zu Befehlen und gehen hier nicht.'); return k === 'Shift' || isFree(k) ? bind(k) : setNote(`${keyLabel(k)} ist fest vergeben.`); }
      const combo = comboOf(e);
      // Umschalt, Strg und Alt allein: Es folgt noch eine Taste.
      if (/(^|\+)(Ctrl|Shift|Alt)$/.test(combo)) return;
      if (isFree(combo)) bind(combo); else setNote(`${keyLabel(combo)} ist fest vergeben.`);
    };
    window.addEventListener('keydown', down, true);
    window.addEventListener('keyup', stop, true);
    return () => {
      window.removeEventListener('keydown', down, true);
      // Das Loslassen gehört noch zur Auswahl, sonst drückt die Leertaste gleich wieder den Knopf.
      setTimeout(() => window.removeEventListener('keyup', stop, true), 400);
    };
  }, [wait]);
  const row = (a: Action) => {
    const now = keysFor(keys, a.id), own = !!keys[a.id];
    return (
      <div className="key-row" key={a.id}>
        <span>{a.label}</span>
        <span className="keys">
          {[...now, ''].slice(0, Math.max(now.length, 2)).map((k, slot) => {
            const on = wait?.id === a.id && wait.slot === slot;
            return on
              ? <span key={slot} className="waiting" role="status">Taste drücken …{k && <button aria-label={`${keyLabel(k)} entfernen`} title="Ohne Taste" onClick={() => { change({ keys: bindKey(keys, a.id, slot, null).map }); setWait(null); setNote(''); }}><Icon name="close" /></button>}</span>
              : <button key={slot} className="key" data-empty={!k || undefined} aria-label={`${a.label}: ${k ? keyLabel(k) : 'weitere Taste'}`} onClick={() => { setNote(''); setWait({ id: a.id, slot }); }}>{k ? keyLabel(k) : '+'}</button>;
          })}
          <button className="icon-button plain" aria-label={`${a.label} zurücksetzen`} title={`Standard: ${a.keys.map(keyLabel).join(' oder ')}`} style={{ visibility: own ? 'visible' : 'hidden' }} onClick={() => {
            let map = keys;
            a.keys.forEach((k, i) => { map = bindKey(map, a.id, i, k).map; });
            map = { ...map }; delete map[a.id];
            change({ keys: map }); setNote('');
          }}><Icon name="undo" /></button>
        </span>
      </div>
    );
  };
  const values = settings as unknown as Record<string, PropValue>;
  return (
    <>
      <header><h2 id="settings-title">Einstellungen</h2><button onClick={close}>Schließen</button></header>
      <section>
        <h3>Bewegen in der 3D-Ansicht</h3>
        {FLY.filter((f) => !f.showIf || f.showIf(values)).map((f) => <FieldRow key={f.key} field={f} value={values[f.key]} onChange={(v) => change({ [f.key]: v } as Partial<Settings>)} />)}
        <p className="muted">Die Maus dreht, verschiebt und zoomt wie bisher. Wer beim Fliegen mit der Maus zieht, schaut sich um. In der Kamera-Ansicht fliegt die Kamera selbst.</p>
      </section>
      <div className="key-head">
        <h3>Tasten</h3>
        <button disabled={!Object.keys(keys).length} onClick={() => { change({ keys: {} }); setNote(''); setWait(null); }}>Alle zurücksetzen</button>
      </div>
      <p className="muted" role="status">{note || (wait ? 'Jetzt die gewünschte Taste drücken, auch mit Strg, Umschalt oder Alt. Esc bricht ab.' : 'Auf eine Taste klicken und die neue drücken. Mit + kommt eine zweite dazu.')}</p>
      <div className="help-keys">
        {GROUPS.map((g) => <section key={g}><h3>{g}</h3>{ACTIONS.filter((a) => a.group === g).map(row)}</section>)}
      </div>
      <p className="muted">Fest vergeben sind Esc, die Pfeiltasten, Bild auf/ab, Strg+Tab und F11 für das Vollbild.</p>
    </>
  );
}
