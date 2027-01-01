import type { Look } from './look';
import type { Field, PropValue, SceneNode } from './nodes';

/** Alles, was Außenkontur und Innenkanten ausmacht. Gilt im Look für alles und lässt sich je Objekt ersetzen. */
export type Lines = Pick<Look, 'outline' | 'outlineWidth' | 'outlineLight' | 'outlineTint' | 'outlineColor' | 'contourLight' | 'seam' | 'sunEdges' | 'highlight' | 'highlightWidth' | 'highlightLight' | 'highlightTint' | 'highlightColor'>;
type Props = Record<string, PropValue>;
type LineField = Field & { key: keyof Lines };

const n = (key: keyof Lines, label: string, def: number, max: number, step = 0.01): LineField => ({ key, label, kind: 'number', default: def, min: 0, max, step });
export const LINE_GROUPS: { label: string; fields: LineField[] }[] = [
  { label: 'Außenkontur (dunkle Linien)', fields: [n('outline', 'Stärke', 0.75, 1), n('outlineWidth', 'Dicke', 1.3, 12, 0.05), n('outlineLight', 'Helligkeit', 1, 6), n('outlineTint', 'Eigene Farbe', 0, 1), { key: 'outlineColor', label: 'Farbe', kind: 'color', default: '#000000', showIf: (p) => (p.outlineTint as number) > 0 }, n('contourLight', 'Hell zum Licht', 0, 1), n('seam', 'Nähte der 2. Schicht', 0.35, 1)] },
  { label: 'Innenkanten (helle Linien)', fields: [{ key: 'sunEdges', label: 'Folgen der Sonne', kind: 'bool', default: false }, n('highlight', 'Stärke', 0.7, 1), n('highlightWidth', 'Dicke', 0.75, 12, 0.05), n('highlightLight', 'Helligkeit', 1, 6), n('highlightTint', 'Eigene Farbe', 0, 1), { key: 'highlightColor', label: 'Farbe', kind: 'color', default: '#ffffff', showIf: (p) => (p.highlightTint as number) > 0 }] },
];
const KEYS = LINE_GROUPS.flatMap((g) => g.fields.map((f) => f.key));

/** Am Objekt tragen die Felder einen Vorsatz, denn 3D-Schrift hat schon eine eigene „outline“. */
export const lineKey = (key: string) => `line_${key}`;
/** `look` = nicht selbst eingestellt: Dann gilt das nächste Objekt darüber, sonst der Look. */
export const LINE_MODES = { look: 'Wie Look', none: 'Keine', own: 'Eigene' } as const;
export const OBJECT_LINES: Field[] = [
  { key: 'lines', label: 'Linien', kind: 'choice', default: 'look', options: Object.entries(LINE_MODES).map(([value, label]) => ({ value, label })) },
  ...LINE_GROUPS.flatMap((g) => g.fields.map((f): Field => ({ ...f, key: lineKey(f.key), showIf: (p) => p.lines === 'own' && (!f.showIf || f.showIf(lineProps(p))) }))),
];
export const OBJECT_LINE_KEYS = new Set(OBJECT_LINES.map((f) => f.key));
const lineProps = (p: Props): Props => Object.fromEntries(KEYS.map((k) => [k, p[lineKey(k)]]));

/** Werte zum Eintragen in ein Objekt, damit eigene Linien so beginnen, wie sie gerade aussehen. */
export const toObject = (from: Lines): Props => Object.fromEntries(KEYS.map((k) => [lineKey(k), from[k]]));

const known = new WeakMap<Props, Lines>();
/** Eigene Linien dieser Eigenschaften; gleiche Eigenschaften ergeben dasselbe Objekt. */
function read(p: Props): Lines {
  let l = known.get(p);
  if (!l) known.set(p, (l = { ...(lineProps(p) as unknown as Lines), ...(p.lines === 'none' && { outline: 0, seam: 0, highlight: 0, contourLight: 0 }) }));
  return l;
}
/** Das Objekt, dessen Linien hier gelten: es selbst oder das nächste darüber. null = der Look. */
export function lineOwner(nodes: Record<string, SceneNode>, id: string): SceneNode | null {
  for (let n: SceneNode | undefined = nodes[id]; n; n = n.parent ? nodes[n.parent] : undefined) if (n.props.lines && n.props.lines !== 'look') return n;
  return null;
}
export const linesOf = (owner: SceneNode | null): Lines | null => owner && read(owner.props);
/** Breiteste Linie und ob irgendwo Linien der Sonne folgen. Der Export plant damit seine Kacheln. */
export function lineReach(look: Lines, nodes: Record<string, SceneNode>) {
  const all = [look, ...Object.values(nodes).filter((x) => x.props.lines === 'own').map((x) => read(x.props))];
  return { width: Math.max(...all.map((l) => Math.max(l.outlineWidth, l.highlightWidth))), sunEdges: all.some((l) => l.sunEdges) };
}
