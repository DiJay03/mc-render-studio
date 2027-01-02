import { create } from 'zustand';
import { keyLabel, keysFor, readKeys, type ActionId, type KeyMap } from './shortcuts';

/** Einstellungen des Programms. Sie gelten für alle Projekte und bleiben auf diesem Rechner. */
export interface Settings {
  keys: KeyMap;
  /** Fliegen: immer, nur bei gehaltener rechter Maustaste oder gar nicht */
  fly: 'always' | 'mouse' | 'off';
  /** Blöcke pro Sekunde */
  speed: number;
  /** Empfindlichkeit beim Umsehen in Prozent */
  look: number;
  /** Vorwärts folgt dem Blick auch nach oben und unten, sonst bleibt die Höhe wie im Kreativmodus gleich. */
  dive: boolean;
}
export const STANDARD: Settings = { keys: {}, fly: 'always', speed: 8, look: 100, dive: false };
const KEY = 'mc-render-studio.settings';
export function readSettings(v: unknown): Settings {
  const o = (typeof v === 'object' && v !== null ? v : {}) as Record<string, unknown>, num = (x: unknown, lo: number, hi: number, def: number) => (typeof x === 'number' && Number.isFinite(x) ? Math.min(hi, Math.max(lo, x)) : def);
  return { keys: readKeys(o.keys), fly: (['always', 'mouse', 'off'] as const).find((f) => f === o.fly) ?? 'always', speed: num(o.speed, 1, 60, STANDARD.speed), look: num(o.look, 10, 400, STANDARD.look), dive: o.dive === true };
}
export const useSettings = create<Settings>()(() => { try { return readSettings(JSON.parse(localStorage.getItem(KEY) ?? 'null')); } catch { return STANDARD; } });
export function change(patch: Partial<Settings>) {
  useSettings.setState(patch);
  try { localStorage.setItem(KEY, JSON.stringify(useSettings.getState())); } catch { /* gilt dann nur bis zum Beenden */ }
}
/** Für Hinweise an Knöpfen: „Drehen (R)“. Ohne Taste bleibt nur der Text. */
export function useHint(): (text: string, id: ActionId, more?: string) => string {
  const keys = useSettings((s) => s.keys);
  return (text, id, more = '') => { const inside = [keysFor(keys, id)[0], more].filter(Boolean).map((k, i) => (i || !keysFor(keys, id)[0] ? k : keyLabel(k))).join(', '); return inside ? `${text} (${inside})` : text; };
}
/** Taste einer Aktion für Hinweistexte */
export const useKey = (id: ActionId) => useSettings((s) => { const [k] = keysFor(s.keys, id); return k ? keyLabel(k) : '–'; });
