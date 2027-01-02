import { useState, type ReactNode } from 'react';
import type { Field, PropValue } from '../core/nodes';
import { useStore } from '../core/store';
import { NumberField } from './NumberField';

export const Row = ({ label, children, wide = false }: { label: string; children: ReactNode; wide?: boolean }) => (
  <div className="row" data-wide={wide || undefined}><span className="row-label" title={label}>{label}</span><div className="row-value">{children}</div></div>
);

/** Farbfeld zum Anklicken, daneben der Farbwert zum Eintippen. */
export function ColorInput({ label, value, onChange, disabled }: { label: string; value: string; onChange: (v: string) => void; disabled?: boolean }) {
  const [draft, setDraft] = useState<string | null>(null);
  const commit = () => {
    const m = draft?.trim().match(/^#?([0-9a-f]{6}|[0-9a-f]{3})$/i)?.[1].toLowerCase();
    setDraft(null);
    if (m) { const hex = `#${m.length === 3 ? [...m].map((c) => c + c).join('') : m}`; if (hex !== value) onChange(hex); }
  };
  return (
    <div className="color">
      <input type="color" aria-label={label} value={value} disabled={disabled} onChange={(e) => onChange(e.target.value)} />
      <input
        type="text" className="hex" aria-label={`${label} Farbwert`} spellCheck={false} maxLength={7} disabled={disabled} value={draft ?? value.toUpperCase()}
        onFocus={(e) => { setDraft(value.toUpperCase()); e.currentTarget.select(); }} onChange={(e) => setDraft(e.target.value)} onBlur={commit}
        onKeyDown={(e) => { if (e.key === 'Enter') e.currentTarget.blur(); if (e.key === 'Escape') { setDraft(null); const el = e.currentTarget; requestAnimationFrame(() => el.blur()); } }}
      />
    </div>
  );
}

const TICKS = 1000;
/** Große Bereiche teilt der Regler ungleich auf: Kleine Werte bekommen viel Weg, damit sie sich genau treffen lassen. */
export function sliderScale(min: number, max: number, def: number, step: number, even = false) {
  const range = max - min, part = (def - min) / range;
  const power = even || min < 0 || range / step <= 200 && part >= 0.1 ? 1 : Math.min(5, Math.max(1, part > 0 ? Math.log(part) / Math.log(0.4) : 2.5));
  return {
    toSlider: (v: number) => Math.round(Math.pow(Math.min(1, Math.max(0, (v - min) / range)), 1 / power) * TICKS),
    toValue: (t: number) => Math.min(max, Math.max(min, Math.round((min + Math.pow(t / TICKS, power) * range) / step) * step)),
  };
}

export function NumberRow({ field: f, value, name, disabled, onChange }: { field: Extract<Field, { kind: 'number' }>; value: number; name: string; disabled: boolean; onChange: (v: number) => void }) {
  const { beginDrag, endDrag } = useStore.getState(), scale = sliderScale(f.min, f.max, f.default, f.step, f.even), at = scale.toSlider(value);
  return (
    <div className="number-row">
      <input
        type="range" aria-label={`${name} Regler`} title="Doppelklick: Standardwert" min={0} max={TICKS} step={1} value={at} disabled={disabled} style={{ '--at': `${at / (TICKS / 100)}%` } as React.CSSProperties}
        onPointerDown={beginDrag} onPointerUp={endDrag} onPointerCancel={endDrag} onLostPointerCapture={endDrag} onDoubleClick={() => onChange(f.default)}
        onKeyDown={(e) => {
          const by = { ArrowRight: 1, ArrowUp: 1, ArrowLeft: -1, ArrowDown: -1 }[e.key];
          if (by) { e.preventDefault(); onChange(Math.min(f.max, Math.max(f.min, Math.round((value + by * f.step * (e.shiftKey ? 10 : 1)) * 1e5) / 1e5))); }
        }}
        onChange={(e) => onChange(Math.round(scale.toValue(Number(e.target.value)) * 1e5) / 1e5)}
      />
      <NumberField label={name} value={value} min={f.min} max={f.max} step={f.step} unit={f.unit} disabled={disabled} onChange={onChange} />
    </div>
  );
}

/** Bedienelement zu einer Feldbeschreibung. Bilder brauchen eigene Auswahl und kommen als `children`. */
export function FieldRow({ field: f, value: v, name = f.label, disabled = false, onChange, children }: {
  field: Field; value: PropValue; name?: string; disabled?: boolean; onChange: (v: PropValue) => void; children?: ReactNode;
}) {
  return (
    <Row label={f.label} wide={f.kind === 'asset' || f.kind === 'pack'}>
      {f.kind === 'number' && <NumberRow field={f} value={v as number} name={name} disabled={disabled} onChange={onChange} />}
      {f.kind === 'color' && <ColorInput label={name} value={v as string} disabled={disabled} onChange={onChange} />}
      {f.kind === 'text' && <textarea aria-label={name} rows={Math.min(5, Math.max(2, (v as string).split('\n').length))} maxLength={f.max} value={v as string} disabled={disabled} spellCheck={false} onChange={(e) => onChange(e.target.value)} />}
      {f.kind === 'bool' && <input type="checkbox" className="switch" aria-label={name} checked={v as boolean} disabled={disabled} onChange={(e) => onChange(e.target.checked)} />}
      {f.kind === 'choice' && (f.options.length === 2 && f.key === 'shape' ? (
        <div className="segmented fill" role="group" aria-label={name}>
          {f.options.map((o) => <button key={o.value} aria-pressed={o.value === v} disabled={disabled} title={o.label} onClick={() => onChange(o.value)}>{o.value === 'flat' ? 'Flach (2D)' : '3D'}</button>)}
        </div>
      ) : (
        <select aria-label={name} value={String(v)} disabled={disabled} onChange={(e) => onChange(f.options.find((o) => String(o.value) === e.target.value)!.value)}>
          {f.options.map((o) => <option key={o.value} value={String(o.value)}>{o.label}</option>)}
        </select>
      ))}
      {children}
    </Row>
  );
}
