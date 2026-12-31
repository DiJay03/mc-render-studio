import { attachTo, SLOTS, type Slot } from '../core/attach';
import { canMovePivot, centerPivot } from '../core/bbmodel';
import { characterOf } from '../core/character';
import { isInside, moveNodes } from '../core/doc';
import type { SceneNode } from '../core/nodes';
import { Section } from './Section';
import { useStore } from '../core/store';

/** Drehpunkt und Befestigung für alles, was kein Körperteil ist. */
export function ModelPanel({ node, locked }: { node: SceneNode; locked: boolean }) {
  const doc = useStore((s) => s.doc);
  const pivotMode = useStore((s) => s.pivotMode);
  const single = useStore((s) => s.selection.length === 1);
  const { apply, set } = useStore.getState();
  const figures = Object.values(doc.nodes).filter((n) => n.type === 'character' && !isInside(doc, n.id, node.id));
  const parent = node.parent ? doc.nodes[node.parent] : null;
  const owner = parent?.type === 'bone' ? characterOf(doc, parent.id) : null;
  const slot = (Object.keys(SLOTS) as Slot[]).find((s) => SLOTS[s].part === parent?.props.part);
  const value = !parent ? '' : owner && slot ? `${owner.id}:${slot}` : 'other';

  const attach = (v: string) => {
    const at = v.lastIndexOf(':');
    apply((d) => (v ? attachTo(d, node.id, v.slice(0, at), v.slice(at + 1) as Slot) : moveNodes(d, [node.id], null)));
  };
  return (
    <>
      {canMovePivot(node) && (
        <Section title="Drehpunkt">
          <div className="actions">
            <button aria-pressed={pivotMode} disabled={locked || !single} onClick={() => set({ pivotMode: !pivotMode })}>Verschieben</button>
            <button disabled={locked} onClick={() => apply((d) => centerPivot(d, node.id))}>In die Mitte</button>
          </div>
          {pivotMode && <p className="note">Der Gizmo bewegt jetzt nur den Drehpunkt.</p>}
        </Section>
      )}
      {(figures.length > 0 || parent) && (
        <Section title="Befestigen">
          <div className="row">
            <span className="row-label">Hängt an</span>
            <div className="row-value">
              <select aria-label="Befestigen an" value={value} disabled={locked} onChange={(e) => attach(e.target.value)}>
                <option value="">Nichts (frei)</option>
                {value === 'other' && <option value="other" disabled>{parent!.name}</option>}
                {figures.map((f) => (
                  <optgroup key={f.id} label={f.name}>
                    {(Object.keys(SLOTS) as Slot[]).map((s) => <option key={s} value={`${f.id}:${s}`}>{SLOTS[s].label}</option>)}
                  </optgroup>
                ))}
              </select>
            </div>
          </div>
        </Section>
      )}
    </>
  );
}
