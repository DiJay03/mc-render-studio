import { formOf, materialOf, originOfCell, cellAt, cellKey, type Cells } from './blocks';
import { translate } from './minecraft';
import { originOf, parseOrigin, type Props } from './packBlocks';

/** Eigenschaften eines Blocks im Spiel, die sein Aussehen ändern. */
export type StateOptions = Record<string, string[]>;
const FACINGS = ['north', 'east', 'south', 'west'], TURNS = Array.from({ length: 16 }, (_, i) => String(i));
/** Truhen, Schilder, Banner und Köpfe zeichnet das Spiel selbst, ihre Zustände stehen in keiner Datei. */
export function addHidden(id: string, props: Props, options: StateOptions): StateOptions {
  const out = { ...options }, own = /(chest|_bed|_head|_skull|_sign|_banner|shulker_box)$/.test(id);
  if (own && !out.facing && !out.rotation) {
    if (/(chest|_bed|shulker_box)$|_wall_|^wall_/.test(id)) out.facing = id.endsWith('shulker_box') ? ['up', 'down', ...FACINGS] : FACINGS; else out.rotation = TURNS;
  }
  if (/^(?!ender).*chest$/.test(id)) out.type = ['single', 'left', 'right'];
  if (props.waterlogged) out.waterlogged = ['false', 'true'];
  return out;
}

const PAIRED = /^(open|hinge|facing|powered)$/;
/** Ändert eine Eigenschaft eines Blocks. Türen bestehen aus zwei Blöcken, beide Hälften wechseln zusammen. */
export function changeState(cells: Cells, key: string, prop: string, value: string): Cells {
  const cell = cells[key], origin = cell && originOfCell(cell);
  if (!origin) return cells;
  const [id, props] = parseOrigin(origin), out = { ...cells }, [x, y, z] = cellAt(key);
  const write = (k: string, old: string, p: Props) => {
    const next = { ...p, [prop]: value }, { block, known } = translate(id.replace('/', ':'), next);
    out[k] = `${block && known ? materialOf(block) : materialOf(old)}|${block ? formOf(block) : formOf(old)}|${originOf(id, next)}`;
  };
  write(key, cell, props);
  if (/_door$/.test(id) && PAIRED.test(prop)) {
    const k = cellKey([x, y + (props.half === 'upper' ? -1 : 1), z]), other = cells[k], from = other && originOfCell(other);
    if (from) { const [name, p] = parseOrigin(from); if (name === id && p.half !== props.half) write(k, other, p); }
  }
  return out;
}

const NAMES: Record<string, string> = {
  facing: 'Richtung', half: 'Hälfte', lit: 'Leuchtet', open: 'Offen', powered: 'Mit Strom', age: 'Wachstum', axis: 'Ausrichtung', type: 'Art', shape: 'Form', hinge: 'Scharnier', rotation: 'Drehung', waterlogged: 'Im Wasser', snowy: 'Verschneit', layers: 'Schichten', level: 'Füllstand', power: 'Stromstärke',
  north: 'Norden', south: 'Süden', east: 'Osten', west: 'Westen', up: 'Oben', down: 'Unten', face: 'Befestigt an', attached: 'Eingehakt', extended: 'Ausgefahren', bites: 'Gegessene Stücke', moisture: 'Feuchte', eggs: 'Eier', hatch: 'Risse im Ei', candles: 'Kerzen', pickles: 'Gurken', charges: 'Ladung', stage: 'Stufe',
  part: 'Teil', occupied: 'Belegt', has_book: 'Mit Buch', has_record: 'Mit Platte', has_bottle_0: 'Flasche 1', has_bottle_1: 'Flasche 2', has_bottle_2: 'Flasche 3', eye: 'Mit Enderauge', delay: 'Verzögerung', mode: 'Modus', locked: 'Gesperrt', attachment: 'Aufhängung', hanging: 'Hängt', in_wall: 'In Mauer', triggered: 'Ausgelöst', berries: 'Mit Beeren',
  tilt: 'Neigung', thickness: 'Dicke', vertical_direction: 'Richtung', leaves: 'Blätter', bottom: 'Mit Boden', honey_level: 'Honig', flower_amount: 'Blüten', segment_amount: 'Menge', orientation: 'Ausrichtung', crafting: 'Stellt her', dusted: 'Freigelegt', sculk_sensor_phase: 'Zustand', bloom: 'Blüht', can_summon: 'Kann rufen', shrieking: 'Schreit', trial_spawner_state: 'Zustand', vault_state: 'Zustand', ominous: 'Unheilvoll', tip: 'Spitze', cracked: 'Gesprungen', natural: 'Natürlich', creaking_heart_state: 'Zustand', enabled: 'Aktiv', signal_fire: 'Signalfeuer', disarmed: 'Entschärft', conditional: 'Bedingt', inverted: 'Umgekehrt',
};
const VALUES: Record<string, string> = {
  true: 'Ja', false: 'Nein', north: 'Norden', south: 'Süden', east: 'Osten', west: 'Westen', up: 'Oben', down: 'Unten', top: 'Oben', bottom: 'Unten', double: 'Doppelt', upper: 'Obere Hälfte', lower: 'Untere Hälfte', left: 'Links', right: 'Rechts', single: 'Einzeln', x: 'Ost–West', y: 'Senkrecht', z: 'Nord–Süd', none: 'Nein', low: 'Niedrig', tall: 'Hoch', side: 'Seitlich',
  straight: 'Gerade', inner_left: 'Innenecke links', inner_right: 'Innenecke rechts', outer_left: 'Außenecke links', outer_right: 'Außenecke rechts', floor: 'Boden', wall: 'Wand', ceiling: 'Decke', single_wall: 'Eine Wand', double_wall: 'Zwei Wände', head: 'Kopfende', foot: 'Fußende', normal: 'Normal', sticky: 'Klebrig', compare: 'Vergleichen', subtract: 'Abziehen', partial: 'Halb', full: 'Ganz', unstable: 'Wackelt', small: 'Klein', large: 'Groß',
  ascending_north: 'Steigt nach Norden', ascending_south: 'Steigt nach Süden', ascending_east: 'Steigt nach Osten', ascending_west: 'Steigt nach Westen', north_south: 'Nord–Süd', east_west: 'Ost–West', south_east: 'Kurve Süd–Ost', south_west: 'Kurve Süd–West', north_west: 'Kurve Nord–West', north_east: 'Kurve Nord–Ost', inactive: 'Aus', active: 'An', cooldown: 'Ruht', frustum: 'Schmal', middle: 'Mitte', base: 'Fuß', tip: 'Spitze', tip_merge: 'Zusammengewachsen', ejecting: 'Wirft aus', unlocking: 'Öffnet', waiting_for_players: 'Wartet', ejecting_reward: 'Wirft aus', waiting_for_reward_ejection: 'Fertig',
};
const word = (v: string) => { const t = v.replace(/_/g, ' '); return t[0]?.toUpperCase() + t.slice(1); };
export const stateLabel = (prop: string) => NAMES[prop] ?? word(prop);
export const valueLabel = (v: string) => VALUES[v] ?? word(v);
