import { ASPECTS, clampSide, hasAspect, MAX_SIDE, MIN_SIDE, SIZES, withAspect, withShortSide, type Output } from '../core/output';
import { useStore } from '../core/store';
import { NumberField } from './NumberField';

/** Seitenverhältnis und Auflösung des fertigen Bildes. */
export function FormatFields() {
  const output = useStore((s) => s.doc.output);
  const set = (patch: Partial<Output>, key?: string) => useStore.getState().apply((d) => ({ ...d, output: { ...d.output, ...patch } }), key);
  const short = Math.min(output.width, output.height);
  return (
    <>
      <div className="chips" role="group" aria-label="Seitenverhältnis">
        {ASPECTS.map((a) => <button key={a.name} aria-pressed={hasAspect(output, a.ratio)} onClick={() => set(withAspect(output, a.ratio))}>{a.name}</button>)}
      </div>
      <div className="chips" role="group" aria-label="Auflösung">
        {SIZES.map((s) => <button key={s.name} aria-pressed={short === s.short} onClick={() => set(withShortSide(output, s.short))}>{s.name}</button>)}
      </div>
      <div className="size">
        <NumberField label="Breite" value={output.width} min={MIN_SIDE} max={MAX_SIDE} step={1} unit="px" onChange={(n) => set({ width: clampSide(n) }, 'output.width')} />
        <span>×</span>
        <NumberField label="Höhe" value={output.height} min={MIN_SIDE} max={MAX_SIDE} step={1} unit="px" onChange={(n) => set({ height: clampSide(n) }, 'output.height')} />
      </div>
    </>
  );
}
