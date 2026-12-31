import { useEffect, useState, type PointerEvent } from 'react';

/** Gespeicherte Größen von Seitenleiste und Szene-Liste. */
export function useSize(key: string, def: number): [number, (n: number) => void] {
  const [size, set] = useState(() => { const v = Number(localStorage.getItem(`mc-render-studio.${key}`)); return v > 0 ? v : def; });
  useEffect(() => { try { localStorage.setItem(`mc-render-studio.${key}`, String(Math.round(size))); } catch { /* nur Komfort */ } }, [key, size]);
  return [size, set];
}
/** Griff zum Ziehen. `value` liefert aus der Mausposition die neue Größe, Doppelklick stellt sie zurück. */
export function Splitter({ label, vertical, size, min, max, def, value, onChange }: { label: string; vertical: boolean; size: number; min: number; max: number; def: number; value: (e: PointerEvent) => number; onChange: (n: number) => void }) {
  const clamp = (n: number) => Math.round(Math.min(max, Math.max(min, n)));
  return (
    <div
      className="splitter" role="separator" tabIndex={0} aria-label={label} aria-orientation={vertical ? 'vertical' : 'horizontal'} aria-valuenow={Math.round(size)} aria-valuemin={min} aria-valuemax={Math.round(max)} title="Ziehen zum Verändern, Doppelklick stellt zurück"
      onPointerDown={(e) => { if (e.button === 0) { e.preventDefault(); e.currentTarget.setPointerCapture(e.pointerId); } }}
      onPointerMove={(e) => { if (e.currentTarget.hasPointerCapture(e.pointerId)) onChange(clamp(value(e))); }}
      onDoubleClick={() => onChange(def)}
      onKeyDown={(e) => {
        const by = vertical ? { ArrowLeft: 20, ArrowRight: -20 }[e.key] : { ArrowUp: -20, ArrowDown: 20 }[e.key];
        if (by) { e.preventDefault(); e.stopPropagation(); onChange(clamp(size + by)); }
      }}
    />
  );
}
