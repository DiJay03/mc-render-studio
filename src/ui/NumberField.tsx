import { useLayoutEffect, useRef, useState } from 'react';
import { useStore } from '../core/store';

const show = (n: number) => String(Math.round(n * 1e4) / 1e4).replace('.', ',');

/** Zahlenfeld: Klick zum Tippen (Komma oder Punkt), waagerecht ziehen zum Verändern. Umschalt = fein. */
export function NumberField({ label, value, onChange, step, min = -Infinity, max = Infinity, unit, axis, disabled }: {
  label: string; value: number; onChange: (n: number) => void; step: number;
  min?: number; max?: number; unit?: string; axis?: 'x' | 'y' | 'z'; disabled?: boolean;
}) {
  const [draft, setDraft] = useState<string | null>(null);
  const drag = useRef<{ x: number; value: number; moved: boolean } | null>(null);
  const input = useRef<HTMLInputElement>(null);
  const clamp = (n: number) => Math.min(max, Math.max(min, Math.round(n * 1e5) / 1e5));

  // Sofort markieren, nicht erst im nächsten Bild: Sonst verschwinden schnell getippte Ziffern.
  const editing = draft !== null;
  useLayoutEffect(() => { if (editing) input.current?.select(); }, [editing]);

  const commit = () => {
    if (draft === null) return;
    const n = draft.trim() === '' ? NaN : Number(draft.trim().replace(',', '.'));
    setDraft(null);
    if (Number.isFinite(n) && clamp(n) !== value) onChange(clamp(n));
  };
  const endDrag = () => {
    const d = drag.current;
    drag.current = null;
    if (d?.moved) useStore.getState().endDrag();
    return d;
  };

  return (
    <div className={`num ${draft !== null ? 'editing' : ''}`} data-axis={axis}>
      <input
        ref={input} aria-label={label} inputMode="decimal" disabled={disabled} readOnly={draft === null}
        value={draft ?? show(value)}
        onFocus={() => { if (!drag.current) { setDraft(show(value)); } }}
        onChange={(e) => setDraft(e.target.value)}
        onBlur={commit}
        onKeyDown={(e) => {
          if (e.key === 'Enter') e.currentTarget.blur();
          if (e.key === 'Escape') { setDraft(null); requestAnimationFrame(() => input.current?.blur()); }
          if (e.key === 'ArrowUp' || e.key === 'ArrowDown') {
            e.preventDefault();
            const n = clamp(value + (e.key === 'ArrowUp' ? 1 : -1) * step * (e.shiftKey ? 0.1 : 1));
            onChange(n);
            setDraft(show(n));
          }
        }}
        onPointerDown={(e) => {
          if (draft !== null || disabled || e.button !== 0) return;
          e.preventDefault();
          e.currentTarget.setPointerCapture(e.pointerId);
          drag.current = { x: e.clientX, value, moved: false };
        }}
        onPointerMove={(e) => {
          const d = drag.current;
          if (!d) return;
          const dx = e.clientX - d.x;
          if (!d.moved) {
            if (Math.abs(dx) < 3) return;
            d.moved = true;
            // Ein anderes Feld kann noch einen getippten Wert halten: erst übernehmen, dann ziehen.
            (document.activeElement as HTMLElement | null)?.blur();
            useStore.getState().beginDrag();
          }
          d.x = e.clientX;
          d.value += dx * step * (e.shiftKey ? 0.1 : 1);
          onChange(clamp(d.value));
        }}
        onPointerUp={() => { const d = endDrag(); if (d && !d.moved) input.current?.focus(); }}
        onPointerCancel={endDrag}
      />
      {unit && <span className="unit">{unit}</span>}
    </div>
  );
}
