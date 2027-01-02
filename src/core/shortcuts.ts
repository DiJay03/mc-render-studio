/** Alles, was sich mit einer Taste auslösen lässt. Die Belegung ändert man in den Einstellungen; hier stehen die Standardtasten. */
export interface Action { id: ActionId; group: string; label: string; keys: string[] }
/** Werden gehalten statt gedrückt und gehen deshalb nur als einzelne Taste. */
export const MOVES = ['fly.forward', 'fly.back', 'fly.left', 'fly.right', 'fly.up', 'fly.down'] as const;
export type Move = (typeof MOVES)[number];
type Plain = 'tool.select' | 'tool.translate' | 'tool.rotate' | 'tool.scale' | 'space' | 'delete' | 'copy' | 'cut' | 'paste' | 'duplicate' | 'group' | 'hide' | 'rename' | 'all' | 'build'
  | 'focus' | 'camera' | 'render' | 'preview' | 'front' | 'side' | 'top' | 'undo' | 'redo' | 'save' | 'saveAs' | 'open' | 'new' | 'close' | 'export' | 'help' | 'settings';
export type ActionId = Move | Plain;

const list = (group: string, all: [ActionId, string, ...string[]][]): Action[] => all.map(([id, label, ...keys]) => ({ id, group, label, keys }));
export const ACTIONS: Action[] = [
  ...list('Durch die Szene fliegen', [
    ['fly.forward', 'Vorwärts', 'W'], ['fly.back', 'Rückwärts', 'S'], ['fly.left', 'Nach links', 'A'], ['fly.right', 'Nach rechts', 'D'], ['fly.up', 'Nach oben', 'Space'], ['fly.down', 'Nach unten', 'Shift'],
  ]),
  ...list('Werkzeuge', [
    ['tool.select', 'Auswählen', 'Q'], ['tool.translate', 'Verschieben', 'G'], ['tool.rotate', 'Drehen', 'R'], ['tool.scale', 'Skalieren', 'E'], ['space', 'Achsen global/lokal', 'L'], ['build', 'Baumodus an/aus', 'B'],
  ]),
  ...list('Bearbeiten', [
    ['undo', 'Rückgängig', 'Ctrl+Z'], ['redo', 'Wiederholen', 'Ctrl+Y', 'Ctrl+Shift+Z'], ['copy', 'Kopieren', 'Ctrl+C'], ['cut', 'Ausschneiden', 'Ctrl+X'], ['paste', 'Einfügen', 'Ctrl+V'], ['duplicate', 'Duplizieren', 'Ctrl+D'], ['group', 'Gruppieren', 'Ctrl+G'], ['delete', 'Löschen', 'Delete', 'Backspace', 'X'],
    ['hide', 'Aus-/Einblenden', 'H'], ['rename', 'Umbenennen', 'F2'], ['all', 'Alles auswählen', 'Ctrl+A'],
  ]),
  ...list('Ansicht', [
    ['focus', 'Auswahl fokussieren', 'F'], ['camera', 'Kamera-Ansicht an/aus', 'C', 'Numpad0'], ['render', 'Render-Vorschau an/aus', 'P'], ['preview', 'Hilfslinien aus/an', 'V'], ['front', 'Von vorne', 'Numpad1'], ['side', 'Von der Seite', 'Numpad3'], ['top', 'Von oben', 'Numpad7'],
  ]),
  ...list('Projekt', [
    ['save', 'Speichern', 'Ctrl+S'], ['saveAs', 'Speichern unter', 'Ctrl+Shift+S'], ['open', 'Öffnen', 'Ctrl+O'], ['new', 'Neues Projekt', 'Ctrl+N'], ['close', 'Projekt schließen', 'Ctrl+W'], ['export', 'Bild exportieren', 'Ctrl+E'],
    ['settings', 'Einstellungen', 'Ctrl+,'], ['help', 'Hilfe', 'F1', '?'],
  ]),
];
export const actionOf = (id: string) => ACTIONS.find((a) => a.id === id);
export const isMove = (id: string): id is Move => id.startsWith('fly.');

type KeyLike = Pick<KeyboardEvent, 'key' | 'code' | 'ctrlKey' | 'metaKey' | 'altKey' | 'shiftKey'>;
const MODIFIER: Record<string, string> = { Control: 'Ctrl', Meta: 'Ctrl', Shift: 'Shift', Alt: 'Alt', AltGraph: 'Alt' };
/** Name der Taste ohne Strg, Umschalt und Alt. Buchstaben gelten so, wie sie auf der Tastatur stehen, der Ziffernblock auch ohne NumLock. */
export function keyName(e: Pick<KeyLike, 'key' | 'code'>): string {
  if (MODIFIER[e.key]) return MODIFIER[e.key];
  if (/^Numpad/.test(e.code)) return e.code;
  if (/^Digit\d$/.test(e.code)) return e.code.slice(5);
  if (e.key === ' ') return 'Space';
  const letter = e.key.length === 1 ? e.key.toUpperCase() : '';
  // Andere Schriften: Dort zählt der Platz der Taste.
  if (/^Key[A-Z]$/.test(e.code) && !/^[A-ZÄÖÜ]$/.test(letter)) return e.code.slice(3);
  return letter || e.key;
}
/** Tastenkombination wie „Ctrl+Shift+S“. Bei Zeichen wie „?“ steckt Umschalt schon im Zeichen. */
export function comboOf(e: KeyLike): string {
  const key = keyName(e), named = key.length > 1 || /[A-ZÄÖÜ0-9]/.test(key);
  return [(e.ctrlKey || e.metaKey) && key !== 'Ctrl' && 'Ctrl', e.altKey && key !== 'Alt' && 'Alt', e.shiftKey && named && key !== 'Shift' && 'Shift', key].filter(Boolean).join('+');
}
/** Esc bricht immer ab, Tab wechselt das Feld, die Pfeiltasten schieben. */
export const isFree = (combo: string) => !/(^|\+)(Escape|Tab|Dead|Process|Unidentified|CapsLock|NumLock|OS|Ctrl|Alt|Arrow\w+|F5|F11|F12|PageUp|PageDown)$/.test(combo) && combo !== '';

const NAMES: Record<string, string> = { Ctrl: 'Strg', Shift: 'Umschalt', Alt: 'Alt', Space: 'Leertaste', Delete: 'Entf', Backspace: 'Rücktaste', Enter: 'Eingabe', Insert: 'Einfg', Home: 'Pos1', End: 'Ende', NumpadAdd: 'Ziffernblock +', NumpadSubtract: 'Ziffernblock −', NumpadMultiply: 'Ziffernblock ×', NumpadDivide: 'Ziffernblock ÷', NumpadDecimal: 'Ziffernblock ,', NumpadEnter: 'Ziffernblock Eingabe' };
export const keyLabel = (combo: string): string => (combo.endsWith('++') ? [...combo.slice(0, -2).split('+'), '+'] : combo === '+' ? ['+'] : combo.split('+')).map((k) => NAMES[k] ?? k.replace(/^Numpad(\d)$/, 'Ziffernblock $1')).join('+');

/** Eigene Belegungen; was fehlt, hat die Standardtasten. */
export type KeyMap = Partial<Record<ActionId, string[]>>;
export const keysFor = (map: KeyMap, id: ActionId): string[] => map[id] ?? actionOf(id)!.keys;
export const actionFor = (map: KeyMap, combo: string): ActionId | undefined => ACTIONS.find((a) => !isMove(a.id) && keysFor(map, a.id).includes(combo))?.id;
export const moveFor = (map: KeyMap, key: string): Move | undefined => MOVES.find((m) => keysFor(map, m).includes(key));
/** Belegt eine Taste neu. Eine Taste hat nur eine Aufgabe: Wer sie vorher hatte, verliert sie. */
export function bindKey(map: KeyMap, id: ActionId, slot: number, combo: string | null): { map: KeyMap; taken: ActionId[] } {
  const next: KeyMap = { ...map }, taken: ActionId[] = [], keys = [...keysFor(map, id)];
  if (combo) for (const a of ACTIONS) if (a.id !== id && keysFor(map, a.id).includes(combo)) { next[a.id] = keysFor(map, a.id).filter((k) => k !== combo); taken.push(a.id); }
  if (combo) keys[Math.min(slot, keys.length)] = combo; else keys.splice(slot, 1);
  next[id] = [...new Set(keys)];
  return { map: tidy(next), taken };
}
/** Merkt sich nur, was vom Standard abweicht. */
const tidy = (map: KeyMap): KeyMap => Object.fromEntries(Object.entries(map).filter(([id, k]) => k!.join('\n') !== actionOf(id)?.keys.join('\n')));
/** Prüft gespeicherte Belegungen. */
export function readKeys(v: unknown): KeyMap {
  if (typeof v !== 'object' || v === null) return {};
  return tidy(Object.fromEntries(Object.entries(v).filter(([id, k]) => actionOf(id) && Array.isArray(k) && k.length < 6 && k.every((x) => typeof x === 'string' && x.length < 40 && (isMove(id) ? !x.includes('+') || x === '+' : isFree(x))))));
}

/** Aufbau der Hilfe: {name} wird durch die Tasten der Aktion ersetzt, der Rest ist fest. */
const HELP: { group: string; keys: [string, string][] }[] = [
  { group: 'Ansicht', keys: [
    ['Links ziehen / Rechts ziehen / Mausrad', 'Ansicht drehen / verschieben / zoomen'], ['{fly.forward}, {fly.left}, {fly.back}, {fly.right}', 'Durch die Szene fliegen, beim Ziehen dreht sich der Blick'], ['{fly.up}, {fly.down}', 'Nach oben, nach unten fliegen'],
    ['{focus}', 'Auswahl fokussieren'], ['{camera}', 'Kamera-Ansicht an/aus'], ['{render}', 'Render-Vorschau an/aus'], ['{preview}', 'Hilfslinien aus/an'], ['{front}, {side}, {top}', 'Vorne, Seite, Oben'],
  ] },
  { group: 'Auswählen und bewegen', keys: [
    ['Klick, Umschalt+Klick', 'Auswählen, Auswahl erweitern'], ['Rechtsklick', 'Menü mit allem, was mit dem Objekt geht'], ['{all}, Esc', 'Alles auswählen, Auswahl aufheben'], ['{tool.select}, {tool.translate}, {tool.rotate}, {tool.scale}', 'Auswählen, Verschieben, Drehen, Skalieren'],
    ['Pfeiltasten, Bild auf/ab', 'Auswahl um einen Einrast-Schritt schieben'], ['{space}', 'Achsen global/lokal'], ['Strg halten', 'Einrasten kurz umkehren'],
  ] },
  { group: 'Blöcke bauen', keys: [['{build}', 'Baumodus an/aus'], ['Klick', 'Block setzen, entfernen oder ersetzen'], ['Umschalt+Klick', 'Block entfernen']] },
  { group: 'Bearbeiten', keys: [['{undo}, {redo}', 'Rückgängig, Wiederholen'], ['{copy}, {cut}, {paste}', 'Kopieren, Ausschneiden, Einfügen, auch in ein anderes Projekt'], ['{duplicate}, {group}, {delete}', 'Duplizieren, Gruppieren, Löschen'], ['{hide}, {rename}', 'Aus-/Einblenden, Umbenennen']] },
  { group: 'Projekt', keys: [
    ['{save}, {saveAs}, {open}', 'Speichern, Speichern unter, Öffnen'], ['{new}, {close}', 'Neues Projekt, Projekt schließen'], ['Strg+Tab, Strg+Umschalt+Tab', 'Nächstes, voriges Projekt'], ['{export}', 'Bild exportieren'], ['{settings}', 'Einstellungen und eigene Tasten'], ['{help}', 'Hilfe'],
  ] },
];
/** Alle Kürzel für die Hilfe im Programm. Die Tabelle in der README zeigt die Standardtasten, ein Test vergleicht beide. */
export const helpKeys = (map: KeyMap = {}) => HELP.map((g) => ({ ...g, keys: g.keys.map(([k, text]): [string, string] => [k.replace(/\{([\w.]+)\}/g, (_, id: ActionId) => {
  const keys = keysFor(map, id);
  // Bei mehreren Aktionen in einer Zeile reicht die erste Taste.
  return (/\}.*\{|Esc/.test(k) ? keys.slice(0, 1) : keys).map(keyLabel).join(' oder ') || 'nicht belegt';
}), text]) }));
