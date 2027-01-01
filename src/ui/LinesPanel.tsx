import { changeLines } from '../core/kinds';
import { LINE_GROUPS, LINE_MODES, lineKey, lineOwner, OBJECT_LINES } from '../core/lines';
import type { SceneNode } from '../core/nodes';
import { useStore } from '../core/store';
import { FieldRow } from './FieldRow';
import { Section } from './Section';

const FIELDS = new Map(OBJECT_LINES.map((f) => [f.key, f]));
/** Außenkontur und helle Innenkanten nur für dieses Objekt und alles, was daran hängt. */
export function LinesPanel({ node, locked }: { node: SceneNode; locked: boolean }) {
  const { apply, setProp } = useStore.getState(), mode = node.props.lines;
  const from = useStore((s) => (mode === 'look' && node.parent ? lineOwner(s.doc.nodes, node.parent)?.name : undefined));
  return (
    <Section title="Linien">
      <div className="mode"><div className="segmented fill" role="group" aria-label="Linien">
        {Object.entries(LINE_MODES).map(([m, label]) => <button key={m} aria-pressed={mode === m} disabled={locked} onClick={() => mode !== m && apply((d) => changeLines(d, node.id, m))}>{label}</button>)}
      </div></div>
      <p className="note">{mode === 'look' ? (from ? `Übernimmt die Linien von „${from}“.` : 'Es gelten die Linien aus „Look“.') : 'Gilt für dieses Objekt und alles, was daran hängt.'}</p>
      {mode === 'own' && LINE_GROUPS.map((g) => (
        <div key={g.label} role="group" aria-label={g.label}>
          <h4 className="sub">{g.label}</h4>
          {g.fields.map((f) => FIELDS.get(lineKey(f.key))!).filter((f) => f.showIf!(node.props)).map((f) => (
            <FieldRow key={f.key} field={f} name={`${g.label} ${f.label} (Objekt)`} value={node.props[f.key]} disabled={locked} onChange={(v) => setProp(node.id, f.key, v)} />
          ))}
        </div>
      ))}
    </Section>
  );
}
