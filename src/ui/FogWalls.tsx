import { fogColorOf, LOOK_GROUPS, wallColors, WALL_PRESETS, type Look } from '../core/look';
import type { PropValue } from '../core/nodes';
import { useStore } from '../core/store';
import { FieldRow } from './FieldRow';

const FIELDS = LOOK_GROUPS.find((g) => g.label === 'Nebelwände')!.fields;
/** Nebelwände in Stufen. Stehen im Look, sind aber auch bei jedem Bau zur Hand, weil man sie dort braucht. */
export function FogWalls() {
  const look = useStore((s) => s.doc.look), world = useStore((s) => s.doc.world), { apply } = useStore.getState();
  const values = look as unknown as Record<string, PropValue>, change = (v: Partial<Look>, key?: string) => apply((d) => ({ ...d, look: { ...d.look, ...v } }), key), horizon = fogColorOf(world);
  const shown = FIELDS.filter((f) => !f.showIf || f.showIf(values)), row = (f: (typeof FIELDS)[number]) => (
    <FieldRow key={f.key} field={f} name={`Nebelwände ${f.label}`} value={values[f.key]} onChange={(v) => change({ [f.key]: v } as Partial<Look>, `look.${f.key}`)} />
  );
  return (
    <>
      <div className="chips" role="group" aria-label="Nebelwände">
        {WALL_PRESETS.map((p) => <button key={p.name} onClick={() => change({ ...p.value, ...(p.sky && wallColors(horizon ?? '#b9d6e6', p.value.walls!)) })}>{p.name}</button>)}
      </div>
      {row(shown[0])}
      {Array.from({ length: look.walls }, (_, i) => <div className="step" key={i}>{shown.filter((f) => f.key.startsWith(`wall${i + 1}`)).map(row)}</div>)}
      {shown.filter((f) => f.key === 'wallSoft' || f.key === 'wallBlocky' || f.key === 'wallSky').map(row)}
      {look.walls > 0 && horizon && <button className="wide" title="Die Stufen laufen von dunkel zur Farbe des Hintergrunds" onClick={() => change(wallColors(horizon, look.walls))}>Farben vom Hintergrund nehmen</button>}
      <p className="note">Gezählt wird ab der Figur nach hinten. Alles hinter einer Stufe bekommt deren Farbe, jede weitere legt sich darüber.</p>
    </>
  );
}
