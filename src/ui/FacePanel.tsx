import { useMemo, useState } from 'react';
import { updateNode } from '../core/doc';
import { BROW_FIELDS, BUILTIN_EXPRESSIONS, COLOR_FIELDS, expressionOf, EYE_FIELDS, faceMapOf, frontColors, mirrorExpression, MOUTH_FIELDS, readExpressions, skinFaceColors, type Expression } from '../core/face';
import type { Field, PropValue, SceneNode } from '../core/nodes';
import { useStore } from '../core/store';
import { FieldRow } from './FieldRow';
import { PresetList } from './PresetList';
import { Section } from './Section';
import { useSkin } from './skins';

const BRUSHES = [['w', 'Augenweiß'], ['p', 'Pupille'], ['m', 'Mund'], ['b', 'Braue'], ['.', 'Nichts']] as const;
const nameOf = (ch: string) => BRUSHES.find(([c]) => c === ch)![1];

/** Gesichtsausdruck einer Figur. Farben und Lage von Augen und Mund kommen aus ihrem Skin. */
export function FacePanel({ figure, locked }: { figure: SceneNode; locked: boolean }) {
  const { apply, setProp } = useStore.getState();
  const skin = useSkin(useStore((s) => s.doc.assets[figure.props.skin as string]?.data));
  const [brush, setBrush] = useState<string | null>(null);
  const p = figure.props, on = !!p.faceOn;
  const colors = useMemo(() => frontColors(skin, p.overlay !== 'off'), [skin, p.overlay]);
  const map = useMemo(() => faceMapOf(p, colors), [p.faceMap, colors]);
  const patch = (props: Record<string, PropValue>) => apply((d) => updateNode(d, figure.id, { props: { ...d.nodes[figure.id].props, ...props } }));
  const change = (f: Field, v: PropValue) => (f.key === 'faceOwn' && v ? patch({ ...skinFaceColors(colors, map), faceOwn: true }) : setProp(figure.id, f.key, v));
  const rows = (title: string, fields: Field[]) => (
    <Section title={title}>
      {fields.filter((f) => !f.showIf || f.showIf(p)).map((f) => <FieldRow key={f.key} field={f} name={`${title}: ${f.label}`} value={p[f.key]} disabled={locked} onChange={(v) => change(f, v)} />)}
    </Section>
  );
  return (
    <>
      <PresetList<Expression>
        storageKey="mc-render-studio.expressions" what="Mimik" plural="Mimiken" locked={locked} builtin={BUILTIN_EXPRESSIONS} read={readExpressions}
        current={() => expressionOf(useStore.getState().doc.nodes[figure.id].props)} onApply={(e) => patch({ ...e, faceOn: true })}
        extra={<button disabled={locked || !on} onClick={() => patch(mirrorExpression(useStore.getState().doc.nodes[figure.id].props))}>Mimik spiegeln</button>}
      />
      {on && <>
        {rows('Augen', EYE_FIELDS)}
        {rows('Brauen', BROW_FIELDS)}
        {rows('Mund und Wangen', MOUTH_FIELDS)}
        {rows('Gesichtsfarben', COLOR_FIELDS)}
        <Section title="Augen und Mund im Skin">
          <p className="note">Selbst erkannt. Stimmt etwas nicht: unten wählen, was es ist, dann die Pixel im Gesicht anklicken.</p>
          <div className="face-map" role="group" aria-label="Gesichtspixel">
            {[...map].map((ch, i) => (
              <button key={i} disabled={locked || !brush} data-kind={ch === '.' ? undefined : ch} aria-label={`Spalte ${(i % 8) + 1}, Zeile ${(i >> 3) + 1}: ${nameOf(ch)}`} title={nameOf(ch)}
                style={{ background: `rgb(${colors[i].map(Math.round).join()})` }} onClick={() => brush && patch({ faceMap: map.slice(0, i) + brush + map.slice(i + 1) })} />
            ))}
          </div>
          <div className="chips">{BRUSHES.map(([c, label]) => <button key={c} data-kind={c} aria-pressed={brush === c} disabled={locked} onClick={() => setBrush(brush === c ? null : c)}>{label}</button>)}</div>
          <div className="actions">
            <button disabled={locked || !p.faceMap} onClick={() => patch({ faceMap: '' })}>Neu erkennen</button>
            <button disabled={locked} onClick={() => patch({ faceOn: false })}>Mimik ausschalten</button>
          </div>
        </Section>
      </>}
    </>
  );
}
