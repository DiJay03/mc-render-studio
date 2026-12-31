import { applyLookPreset, BUILTIN_LOOKS, fogColorOf, FOGS, getLookPreset, LOOK_GROUPS, readLookPreset, type LookPreset } from '../core/look';
import type { PropValue } from '../core/nodes';
import { useStore } from '../core/store';
import { FogWalls } from './FogWalls';
import { Section } from './Section';
import { FieldRow } from './FieldRow';
import type { Preset } from '../core/preset';
import { PresetList } from './PresetList';

const readAll = (data: unknown): Preset<LookPreset>[] => (Array.isArray(data) ? data : []).flatMap((e) => {
  const value = readLookPreset(e?.value);
  return value && typeof e.name === 'string' && e.name.trim() ? [{ name: e.name.trim(), value }] : [];
});

export function LookPanel() {
  const look = useStore((s) => s.doc.look);
  const values = look as unknown as Record<string, PropValue>;
  const { apply } = useStore.getState();
  return (
    <>
      <PresetList
        storageKey="mc-render-studio.looks" what="Look" plural="Looks" builtin={BUILTIN_LOOKS} read={readAll}
        current={() => getLookPreset(useStore.getState().doc)} onApply={(p) => apply((d) => applyLookPreset(d, p))}
      />
      <p className="note">Ein Look enthält auch Umgebungslicht sowie Farbe, Stärke, Weichheit und Strahlen der Sonne. Zu „Wüste“, „Verlies“ und „Unterwasser“ gibt es unter „Umgebung“ den gleichnamigen Hintergrund.</p>
      {LOOK_GROUPS.map((g) => (
        <Section key={g.label} title={g.label}>
          {g.label === 'Nebelwände' ? <FogWalls /> : g.fields.filter((f) => !f.showIf || f.showIf(values)).map((f) => (
            <FieldRow
              key={f.key} field={f} name={`${g.label} ${f.label}`} value={values[f.key]}
              onChange={(v) => apply((d) => ({ ...d, look: { ...d.look, [f.key]: v } }), `look.${f.key}`)}
            />
          ))}
          {g.label === 'Tiefennebel' && (
            <div className="chips" role="group" aria-label="Nebel">
              {FOGS.map((p) => (
                <button key={p.name} title="Stellt Tiefennebel und Dunst ein, die Farbe kommt vom Hintergrund" onClick={() => apply((d) => {
                  const c = p.name === 'Aus' ? null : fogColorOf(d.world);
                  return { ...d, look: { ...d.look, ...p.value, ...(c && { fogColor: c, hazeColor: c }) } };
                })}>{p.name}</button>
              ))}
            </div>
          )}
        </Section>
      ))}
    </>
  );
}
