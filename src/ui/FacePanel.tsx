import { useEffect, useMemo, useRef, useState, type CSSProperties, type PointerEvent } from 'react';
import { updateNode } from '../core/doc';
import { BUILTIN_EXPRESSIONS, COLOR_FIELDS, drawingOf, expressionOf, EYE_FIELDS, eyeCells, lidColor, DRAW_SIZE, faceMapOf, facePreview, frontColors, inkFor, inksOf, mirrorExpression, MOUTH_FIELDS, paintCells, readExpressions, skinFaceColors, strokeCells, type Expression } from '../core/face';
import type { Field, PropValue, SceneNode } from '../core/nodes';
import type { OverlayMode, SkinPixels } from '../core/skin';
import { useStore } from '../core/store';
import { ColorInput, FieldRow, Row } from './FieldRow';
import { PresetList } from './PresetList';
import { Section } from './Section';
import { useSkin } from './skins';

const KINDS = [['w', 'Augenweiß'], ['p', 'Pupille'], ['m', 'Mund'], ['.', 'Nichts']] as const;
const nameOf = (ch: string) => KINDS.find(([c]) => c === ch)![1];
const INKS = [['s', 'Haut', 'faceSkin'], ['w', 'Augenweiß', 'faceWhite'], ['p', 'Pupille', 'faceIris'], ['m', 'Mund', 'faceMouth'], ['h', 'Haare', 'faceHair'], ['l', 'Lid (zu)', 'faceSkin']] as const;
const BRUSHES = [[4, '1'], [2, '½'], [1, '¼']] as const;

function Preview({ skin, overlay, props, size, className }: { skin: SkinPixels; overlay: OverlayMode; props: SceneNode['props']; size: number; className?: string }) {
  const canvas = useRef<HTMLCanvasElement>(null);
  useEffect(() => { canvas.current!.getContext('2d')!.putImageData(new ImageData(facePreview(skin, overlay, props, size), size, size), 0, 0); }, [skin, overlay, props, size]);
  return <canvas ref={canvas} width={size} height={size} className={className} aria-hidden />;
}

/** Gesichtsausdruck einer Figur. Farben und Lage von Augen und Mund kommen aus ihrem Skin. */
export function FacePanel({ figure, locked }: { figure: SceneNode; locked: boolean }) {
  const { apply, setProp, beginDrag, endDrag } = useStore.getState();
  const skin = useSkin(useStore((s) => s.doc.assets[figure.props.skin as string]?.data));
  const [kind, setKind] = useState<string | null>(null);
  const [picked, setInk] = useState<string>('m');
  const [brush, setBrush] = useState(2);
  const last = useRef<[number, number] | null>(null);
  const p = figure.props, on = !!p.faceOn, overlay = p.overlay as OverlayMode;
  const colors = useMemo(() => frontColors(skin, overlay !== 'off'), [skin, overlay]);
  const map = useMemo(() => faceMapOf(p, colors), [p.faceMap, colors]);
  const found = useMemo(() => skinFaceColors(skin, overlay !== 'off', map), [skin, overlay, map]);
  const now = () => useStore.getState().doc.nodes[figure.id].props;
  const patch = (props: Record<string, PropValue>) => apply((d) => updateNode(d, figure.id, { props: { ...d.nodes[figure.id].props, ...props } }));
  const change = (f: Field, v: PropValue) => (f.key === 'faceOwn' && v ? patch({ ...found, faceOwn: true }) : setProp(figure.id, f.key, v));
  const rows = (title: string, fields: Field[]) => (
    <Section title={title}>
      {fields.filter((f) => !f.showIf || f.showIf(p)).map((f) => <FieldRow key={f.key} field={f} name={`${title}: ${f.label}`} value={p[f.key]} disabled={locked} onChange={(v) => change(f, v)} />)}
    </Section>
  );
  // Kleine Bilder zeigen jeden Ausdruck mit dem Skin dieser Figur.
  const looks = [p.faceMap, ...COLOR_FIELDS.map((f) => p[f.key])];
  const icon = useMemo(() => (e: Expression) => <Icon key="icon" {...{ skin, overlay, look: p, expression: e }} />, [skin, overlay, ...looks]);

  const paint = (e: PointerEvent<HTMLDivElement>) => {
    const r = e.currentTarget.getBoundingClientRect(), across = DRAW_SIZE / brush;
    const to: [number, number] = [Math.floor(((e.clientX - r.left) / r.width) * across), Math.floor(((e.clientY - r.top) / r.height) * across)];
    const cells = strokeCells(last.current ?? to, to, brush);
    last.current = to;
    const next = paintCells(drawingOf(now()), cells, e.buttons & 2 ? '.' : ink);
    if (next !== now().faceDraw) setProp(figure.id, 'faceDraw', next);
  };
  const own = inksOf(p), slot = /^[A-Z]$/.test(picked) ? picked.charCodeAt(0) - 65 : -1;
  // Ein anderes Preset kann weniger eigene Farben haben.
  const ink = slot >= own.length ? 'm' : picked;
  const suggested = (c: string) => { const key = INKS.find(([k]) => k === c)?.[2]; const tone = key ? (p.faceOwn ? p[key] as string : found[key]) : ''; return c === 'l' ? lidColor(tone) : tone; };
  const pickColor = (c: string) => {
    const place = inkFor(now(), c, ink);
    if (!place) return alert('Es sind schon 26 eigene Farben im Gesicht. Bitte eine davon weiterverwenden.');
    setProp(figure.id, 'faceInks', place.faceInks);
    setInk(place.ch);
  };
  const drawing = drawingOf(p), eyes = ([0, 1] as const).map((side) => eyeCells(map, side)), shut = eyes.map((cells) => cells.length > 0 && cells.every((i) => drawing[i] === 'l'));
  const close = (sides: number[]) => {
    const all = sides.every((s) => shut[s]);
    patch({ faceDraw: sides.reduce((d, s) => paintCells(d || drawingOf({}), all ? eyes[s].filter((i) => d[i] === 'l') : eyes[s], all ? '.' : 'l'), drawing) });
  };
  const stop = () => { if (last.current) { last.current = null; endDrag(); } };

  return (
    <>
      <PresetList<Expression>
        storageKey="mc-render-studio.expressions" what="Mimik" plural="Mimiken" locked={locked} builtin={BUILTIN_EXPRESSIONS} read={readExpressions} icon={icon}
        current={() => expressionOf(now())} onApply={(e) => patch({ ...e, faceOn: true })}
        extra={<button disabled={locked || !on} onClick={() => patch(mirrorExpression(now()))}>Mimik spiegeln</button>}
      />
      {!on && <Section title="Eigene Mimik"><div className="actions"><button disabled={locked} onClick={() => patch({ faceOn: true })}>Eigene Mimik erstellen</button></div></Section>}
      {on && <>
        <Section title="Eigene Mimik">
          <p className="note">Farbe wählen und ins Gesicht malen. Die Farben sind Vorschläge aus dem Skin, unter „Farbe“ geht jede andere. Rechte Maustaste radiert. Fertig? Oben „Mimik speichern“.</p>
          <div className="face-paint" data-off={locked || undefined} role="img" aria-label="Gesicht bemalen" style={{ '--cell': `${(brush / DRAW_SIZE) * 100}%` } as CSSProperties} onContextMenu={(e) => e.preventDefault()}
            onPointerDown={(e) => { if (locked) return; e.currentTarget.setPointerCapture(e.pointerId); beginDrag(); paint(e); }}
            onPointerMove={(e) => { if (last.current) paint(e); }} onPointerUp={stop} onPointerCancel={stop} onLostPointerCapture={stop}>
            <Preview skin={skin} overlay={overlay} props={p} size={128} />
          </div>
          <Row label="Pinsel (Pixel)"><div className="segmented fill" role="group" aria-label="Pinsel">
            {BRUSHES.map(([n, label]) => <button key={n} aria-label={`Pinsel ${label} Pixel`} aria-pressed={brush === n} disabled={locked} onClick={() => setBrush(n)}>{label}</button>)}
          </div></Row>
          <div className="chips inks">
            {INKS.map(([c, label]) => <button key={c} aria-pressed={ink === c} disabled={locked} onClick={() => setInk(c)}><i className="ink" style={{ background: suggested(c) }} />{label}</button>)}
            <button aria-pressed={ink === '.'} disabled={locked} onClick={() => setInk('.')}>Radierer</button>
          </div>
          <Row label="Auge zu"><div className="segmented fill" role="group" aria-label="Augen schließen">
            {([['Links', [0]], ['Beide', [0, 1]], ['Rechts', [1]]] as const).map(([label, sides]) => <button key={label} title="Malt ein geschlossenes Lid über das Auge, noch ein Klick öffnet es. Links und rechts wie im Bild." aria-label={`Auge zu: ${label}`} aria-pressed={sides.every((s) => shut[s])} disabled={locked || sides.some((s) => !eyes[s].length)} onClick={() => close([...sides])}>{label}</button>)}
          </div></Row>
          {ink !== '.' && <Row label="Farbe"><ColorInput label="Malfarbe" value={suggested(ink) || own[slot]} disabled={locked} onChange={pickColor} /></Row>}
          {own.length > 0 && <div className="chips swatches" role="group" aria-label="Eigene Malfarben">
            {own.map((c, i) => { const ch = String.fromCharCode(65 + i); return <button key={ch} aria-pressed={ink === ch} aria-label={`Eigene Farbe ${c.toUpperCase()}`} title={c.toUpperCase()} disabled={locked} onClick={() => setInk(ch)}><i className="ink" style={{ background: c }} /></button>; })}
          </div>}
          <div className="actions">
            <button disabled={locked || !p.faceDraw} onClick={() => patch({ faceDraw: '' })}>Gemaltes löschen</button>
            <button disabled={locked} onClick={() => patch({ faceOn: false })}>Mimik ausschalten</button>
          </div>
        </Section>
        {rows('Augen', EYE_FIELDS)}
        {rows('Mund', MOUTH_FIELDS)}
        {rows('Gesichtsfarben', COLOR_FIELDS)}
        <Section title="Augen und Mund im Skin">
          <p className="note">Selbst erkannt. Stimmt etwas nicht: unten wählen, was es ist, dann die Pixel im Gesicht anklicken.</p>
          <div className="face-map" role="group" aria-label="Gesichtspixel">
            {[...map].map((ch, i) => (
              <button key={i} disabled={locked || !kind} data-kind={ch === '.' ? undefined : ch} aria-label={`Spalte ${(i % 8) + 1}, Zeile ${(i >> 3) + 1}: ${nameOf(ch)}`} title={nameOf(ch)}
                style={{ background: `rgb(${colors[i].map(Math.round).join()})` }} onClick={() => kind && patch({ faceMap: map.slice(0, i) + kind + map.slice(i + 1) })} />
            ))}
          </div>
          <div className="chips">{KINDS.map(([c, label]) => <button key={c} data-kind={c} aria-pressed={kind === c} disabled={locked} onClick={() => setKind(kind === c ? null : c)}>{label}</button>)}</div>
          <div className="actions"><button disabled={locked || !p.faceMap} onClick={() => patch({ faceMap: '' })}>Neu erkennen</button></div>
        </Section>
      </>}
    </>
  );
}

function Icon({ skin, overlay, look, expression }: { skin: SkinPixels; overlay: OverlayMode; look: SceneNode['props']; expression: Expression }) {
  const props = useMemo(() => ({ ...look, ...expression, faceOn: true }), [look, expression]);
  return <Preview skin={skin} overlay={overlay} props={props} size={32} className="face-icon" />;
}
