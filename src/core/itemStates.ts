/** Zustände eines Items, für die das Spiel eigene Bilder hat, zum Beispiel ein gespannter Bogen. */
export interface ItemState { /** Alle Bilder, das unterste zuerst, mit „+“ verbunden */ key: string; textures: string[]; label: string }

/** Endungen, die denselben Gegenstand in einem anderen Zustand zeigen. Auch Packs und Mods halten sich meist daran. */
const ENDINGS: [string, string][] = [
  ['arrow', 'Geladen mit Pfeil'], ['firework', 'Geladen mit Rakete'], ['cast', 'Ausgeworfen'], ['filled', 'Gefüllt'], ['in_hand', 'In der Hand'], ['broken', 'Kaputt'],
  ['blocking', 'Abwehren'], ['throwing', 'Werfen'], ['charged', 'Aufgeladen'], ['loaded', 'Geladen'], ['using', 'In Benutzung'], ['active', 'Aktiv'],
];
const MEMBER = new RegExp(`_(standby|pulling_\\d|\\d\\d|open_back|open_front|${ENDINGS.map((e) => e[0]).join('|')})$`);
/** Name des Gegenstands ohne den Zustand. */
export const stemOf = (name: string) => (name.startsWith('broken_') ? name.slice(7) : name.replace(MEMBER, ''));
const PULL = ['Leicht gespannt', 'Halb gespannt', 'Voll gespannt'];

/** Alle Zustände eines Items, der gewöhnliche zuerst. Leer, wenn es das Item nicht gibt. */
export function statesOf(name: string, has: (texture: string) => boolean): ItemState[] {
  const out: ItemState[] = [], t = (end: string) => `item/${name}${end}`;
  const add = (label: string, ...textures: string[]) => { if (textures.every(has)) out.push({ key: textures.join('+'), textures, label }); };
  const numbered = has(t('_00'));
  if (has(t(''))) add('Normal', t('')); else if (has(t('_standby'))) add('Normal', t('_standby')); else if (!numbered) return [];
  const pulls: string[] = [];
  while (has(t(`_pulling_${pulls.length}`))) pulls.push(t(`_pulling_${pulls.length}`));
  pulls.forEach((p, i) => add(pulls.length === 3 ? PULL[i] : `Gespannt ${i + 1} von ${pulls.length}`, p));
  for (const [end, label] of ENDINGS) add(label, t(`_${end}`));
  add('Kaputt', `item/broken_${name}`);
  // Das offene Bündel besteht aus einer hinteren und einer vorderen Hälfte.
  add('Offen', t('_open_back'), t('_open_front'));
  if (numbered) for (let i = 0; i < 100 && has(t(`_${String(i).padStart(2, '0')}`)); i++) add(name === 'light' ? `Helligkeit ${i}` : `Stellung ${i + 1}`, t(`_${String(i).padStart(2, '0')}`));
  return out;
}
/** Wachstumsstufen: gleicher Name, andere Nummer. */
export const stageOf = (id: string): [string, number] | null => { const m = id.match(/^(.+)_stage_?(\d+)$/); return m && [m[1], Number(m[2])]; };
