import { useEffect, useMemo, useRef, useState, type CSSProperties, type PointerEvent } from 'react';
import { updateNode } from '../core/doc';
import { inkFor, inksOf, lidColor, strokeIn } from '../core/face';
import { buildMobFace, cellColors, drawingIn, drawKey, eyeFields, faceOn, markSpot, MOB_BROWS, MOB_COLORS, MOB_EXPRESSIONS, MOB_EYES, MOB_MOUTH, mobColorProps, mobColors, mobExpression, mirrorMobFace, readMobExpressions, spotsIn, withDrawing, type MobFace } from '../core/mobFace';
import { headJoint, VIEWS, type Head, type View } from '../core/mobHead';
import type { Field, PropValue, SceneNode } from '../core/nodes';
import { useStore } from '../core/store';
import { ColorInput, FieldRow, Row } from './FieldRow';
import { useHead } from './mobFaces';
import { PresetList } from './PresetList';
import { Section } from './Section';

const KINDS = [['w', 'Augenweiß'], ['p', 'Pupille'], ['b', 'Braue'], ['m', 'Mund'], ['.', 'Nichts']] as const;
const INKS = [['s', 'Haut', 'faceSkin'], ['w', 'Augenweiß', 'faceWhite'], ['p', 'Pupille', 'faceIris'], ['m', 'Mund', 'faceMouth'], ['h', 'Brauen', 'faceHair'], ['l', 'Lid (zu)', 'faceSkin']] as const;
const BRUSHES = [[4, '1'], [2, '½'], [1, '¼']] as const;
const SIDES: Record<View, [string, string]> = { right: ['Rechts', 'Rechte Seite'], front: ['Vorn', 'Vorn'], left: ['Links', 'Linke Seite'] };
const NONE: MobFace = {};

function Preview({ head, kind, face, view, className }: { head: Head; kind: string; face: MobFace; view: View; className?: string }) {
  const canvas = useRef<HTMLCanvasElement>(null), [w, h] = head.size[view].map((n) => n * head.fine);
  useEffect(() => { const { data } = buildMobFace(head, kind, face, view).views[view]; canvas.current!.getContext('2d')!.putImageData(new ImageData(data as Uint8ClampedArray<ArrayBuffer>, w, h), 0, 0); }, [head, kind, face, view, w, h]);
  return <canvas ref={canvas} width={w} height={h} className={className} aria-hidden />;
}

/** Gesichtsausdruck eines Tieres. Wo Augen, Brauen und Mund sitzen, kommt aus core/mobFace.ts. */
export function MobFacePanel({ mob, locked }: { mob: SceneNode; locked: boolean }) {
  const { apply, beginDrag, endDrag } = useStore.getState(), head = useHead(mob.id), kind = mob.mob!.look.id, p = mob.mob!.face ?? NONE, on = faceOn(p);
  const spots = useMemo(() => head && spotsIn(head, kind, p), [head, kind, p.mapSize, p.mapFront, p.mapRight, p.mapLeft]);
  const found = useMemo(() => head && spots && mobColorProps(mobColors(head, spots)), [head, spots]);
  const sided = !!spots && !/[wp]/.test(spots.map.front) && /[wp]/.test(spots.map.right);
  const [chosen, setView] = useState<View | null>(null), view = chosen ?? (sided ? 'right' : 'front');
  const [picked, setInk] = useState('m'), [brush, setBrush] = useState(2), [mark, setMark] = useState<string | null>(null), last = useRef<[number, number] | null>(null);
  useEffect(() => setView(null), [mob.id]);
  const colors = useMemo(() => head && cellColors(head, view), [head, view]);
  const looks = MOB_COLORS.map((f) => p[f.key]).join();
  const icon = useMemo(() => (e: MobFace) => (head ? <Icon key="icon" {...{ head, kind, look: p, expression: e, view: sided ? 'right' : 'front' }} /> : null), [head, kind, spots, sided, looks]);
  if (!head || !spots || !found) return null;

  const now = (): MobFace => useStore.getState().doc.nodes[mob.id].mob!.face ?? NONE;
  const patch = (face: MobFace, key?: string) => apply((d) => updateNode(d, mob.id, { mob: { ...d.nodes[mob.id].mob!, face: { ...d.nodes[mob.id].mob!.face, ...face } } }), key && `${mob.id}.face.${key}`);
  const change = (f: Field, v: PropValue) => patch(f.key === 'faceOwn' && v ? { ...found, ...Object.fromEntries(MOB_COLORS.filter((c) => c.kind === 'color' && p[c.key]).map((c) => [c.key, p[c.key]])), faceOwn: true } : { [f.key]: v }, f.key);
  const browed = VIEWS.some((v) => spots.map[v].includes('b')), eyed = VIEWS.some((v) => /[wp]/.test(spots.map[v]));
  const rows = (title: string, fields: Field[]) => (
    <Section title={title}>{fields.filter((f) => (!f.showIf || f.showIf(p)) && !(f.key === 'browOn' && browed) && !(title === 'Brauen' && f.key !== 'browOn' && !browed && !p.browOn)).map((f) => <FieldRow key={f.key} field={f} name={`${title}: ${f.label}`} value={p[f.key] ?? f.default} disabled={locked} onChange={(v) => change(f, v)} />)}</Section>
  );
  const [W, H] = head.size[view], across = W * 4, down = H * 4;
  const own = inksOf(p), slot = /^[A-Z]$/.test(picked) ? picked.charCodeAt(0) - 65 : -1, ink = slot >= own.length ? 'm' : picked;
  const suggested = (c: string) => { const key = INKS.find(([k]) => k === c)?.[2], tone = key ? ((p.faceOwn ? p[key] : found[key]) as string) : ''; return c === 'l' ? lidColor(tone) : tone; };
  const painted = (face: MobFace, v: View, cells: number[], ch: string) => { const out = [...drawingIn(head, v, face)]; for (const i of cells) if (i < out.length) out[i] = ch; return withDrawing(head, face, v, out.join('')); };
  const paint = (e: PointerEvent<HTMLDivElement>) => {
    const r = e.currentTarget.getBoundingClientRect(), to: [number, number] = [Math.floor(((e.clientX - r.left) / r.width) * (across / brush)), Math.floor(((e.clientY - r.top) / r.height) * (down / brush))];
    const cells = strokeIn(last.current ?? to, to, brush, across, down);
    last.current = to;
    const next = painted(now(), view, cells, e.buttons & 2 ? '.' : ink);
    if (next[drawKey(view)] !== (now()[drawKey(view)] ?? '')) patch(next, 'draw');
  };
  const stop = () => { if (last.current) { last.current = null; endDrag(); } };
  const pickColor = (c: string) => {
    // Alle drei Ansichten teilen sich die eigenen Farben.
    const place = inkFor(now(), c, ink, VIEWS.map((v) => drawingIn(head, v, now())).join(''));
    if (!place) return alert('Es sind schon 26 eigene Farben im Gesicht. Bitte eine davon weiterverwenden.');
    patch({ faceInks: place.faceInks }, 'faceInks');
    setInk(place.ch);
  };
  /** Augen links und rechts im Bild. Bei Tieren mit Augen an der Seite sind das die beiden Kopfseiten. */
  const eyes = ([0, 1] as const).map((h): [View, number[]][] => { const side: View = h ? 'left' : 'right'; return [['front', eyeFields(head, spots.map.front, 'front', h)], [side, eyeFields(head, spots.map[side], side)]]; });
  const shut = eyes.map((list) => list.some(([, c]) => c.length > 0) && list.every(([v, c]) => { const d = drawingIn(head, v, p); return c.every((i) => d[i] === 'l'); }));
  const close = (sides: number[]) => { const all = sides.every((s) => shut[s]); let face = now(); for (const s of sides) for (const [v, c] of eyes[s]) face = { ...face, ...painted(face, v, all ? c.filter((i) => drawingIn(head, v, face)[i] === 'l') : c, all ? '.' : 'l') }; patch(face); };
  const views = <div className="segmented fill" role="group" aria-label="Kopfseite">{VIEWS.map((v) => <button key={v} aria-pressed={view === v} aria-label={SIDES[v][1]} title={SIDES[v][1]} onClick={() => setView(v)}>{SIDES[v][0]}</button>)}</div>;
  const box = { '--cell-x': `${(brush / across) * 100}%`, '--cell-y': `${(brush / down) * 100}%`, aspectRatio: `${W} / ${H}`, maxWidth: `${Math.min(260, (260 * W) / H)}px` } as CSSProperties;

  return (
    <>
      <PresetList<MobFace>
        storageKey="mc-render-studio.mobexpressions" what="Mimik" plural="Mimiken" locked={locked} builtin={MOB_EXPRESSIONS} read={readMobExpressions} icon={icon}
        current={() => mobExpression(now())} onApply={(e) => patch({ ...e, on: true })}
        extra={<button disabled={locked || !on} onClick={() => patch(mirrorMobFace(now()))}>Mimik spiegeln</button>}
      />
      {!on && <Section title="Eigene Mimik"><div className="actions"><button disabled={locked} onClick={() => patch({ on: true })}>Eigene Mimik erstellen</button></div></Section>}
      {on && <>
        {!eyed && <p className="note">An diesem Kopf sind keine Augen zu erkennen. Du kannst sie malen oder ganz unten die Pixel selbst markieren.</p>}
        {eyed && rows('Augen', MOB_EYES)}
        {(eyed || browed) && rows('Brauen', MOB_BROWS)}
        {rows('Mund', MOB_MOUTH)}
        {rows('Gesichtsfarben', MOB_COLORS)}
        <Section title="Eigene Mimik">
          <p className="note">Farbe wählen und ins Gesicht malen. Rechte Maustaste radiert. Fertig? Oben „Mimik speichern“.</p>
          <Row label="Ansicht">{views}</Row>
          <div className="face-paint mob" data-off={locked || undefined} role="img" aria-label="Gesicht bemalen" style={box} onContextMenu={(e) => e.preventDefault()}
            onPointerDown={(e) => { if (locked) return; e.currentTarget.setPointerCapture(e.pointerId); beginDrag(); paint(e); }}
            onPointerMove={(e) => { if (last.current) paint(e); }} onPointerUp={stop} onPointerCancel={stop} onLostPointerCapture={stop}>
            <Preview head={head} kind={kind} face={p} view={view} />
          </div>
          <Row label="Pinsel (Pixel)"><div className="segmented fill" role="group" aria-label="Pinsel">
            {BRUSHES.map(([n, label]) => <button key={n} aria-label={`Pinsel ${label} Pixel`} aria-pressed={brush === n} disabled={locked} onClick={() => setBrush(n)}>{label}</button>)}
          </div></Row>
          <div className="chips inks">
            {INKS.map(([c, label]) => <button key={c} aria-pressed={ink === c} disabled={locked} onClick={() => setInk(c)}><i className="ink" style={{ background: suggested(c) }} />{label}</button>)}
            <button aria-pressed={ink === '.'} disabled={locked} onClick={() => setInk('.')}>Radierer</button>
          </div>
          {eyed && <Row label="Auge zu"><div className="segmented fill" role="group" aria-label="Augen schließen">
            {([['Links', [0]], ['Beide', [0, 1]], ['Rechts', [1]]] as const).map(([label, sides]) => <button key={label} title="Malt ein geschlossenes Lid über das Auge, noch ein Klick öffnet es. Links und rechts wie im Bild." aria-label={`Auge zu: ${label}`} aria-pressed={sides.every((s) => shut[s])} disabled={locked || sides.some((s) => !eyes[s].some(([, c]) => c.length))} onClick={() => close([...sides])}>{label}</button>)}
          </div></Row>}
          {ink !== '.' && <Row label="Farbe"><ColorInput label="Malfarbe" value={suggested(ink) || own[slot]} disabled={locked} onChange={pickColor} /></Row>}
          {own.length > 0 && <div className="chips swatches" role="group" aria-label="Eigene Malfarben">
            {own.map((c, i) => { const ch = String.fromCharCode(65 + i); return <button key={ch} aria-pressed={ink === ch} aria-label={`Eigene Farbe ${c.toUpperCase()}`} title={c.toUpperCase()} disabled={locked} onClick={() => setInk(ch)}><i className="ink" style={{ background: c }} /></button>; })}
          </div>}
          <div className="actions">
            <button disabled={locked || !/[^.]/.test(VIEWS.map((v) => drawingIn(head, v, p)).join(''))} onClick={() => patch({ drawFront: '', drawRight: '', drawLeft: '' })}>Gemaltes löschen</button>
            <button disabled={locked} onClick={() => patch({ on: false })}>Mimik ausschalten</button>
          </div>
        </Section>
        <Section title="Augen und Mund am Kopf">
          <p className="note">Stimmt etwas nicht: unten wählen, was es ist, dann die Pixel anklicken.</p>
          <Row label="Ansicht">{views}</Row>
          <div className="face-map mob" role="group" aria-label="Gesichtspixel" style={{ gridTemplateColumns: `repeat(${W}, 1fr)`, aspectRatio: `${W} / ${H}`, maxWidth: box.maxWidth }}>
            {[...spots.map[view]].map((ch, i) => { const name = KINDS.find(([c]) => c === ch)![1]; return (
              <button key={i} disabled={locked || !mark} data-kind={ch === '.' ? undefined : ch} aria-label={`Spalte ${(i % W) + 1}, Zeile ${Math.floor(i / W) + 1}: ${name}`} title={name}
                style={{ background: colors?.[i] ? `rgb(${colors[i]!.map(Math.round).join()})` : 'transparent' }} onClick={() => mark && patch(markSpot(head, spots, view, i, mark))} />
            ); })}
          </div>
          <div className="chips">{KINDS.map(([c, label]) => <button key={c} data-kind={c} aria-pressed={mark === c} disabled={locked} onClick={() => setMark(mark === c ? null : c)}>{label}</button>)}</div>
          <div className="actions"><button disabled={locked || !p.mapSize} onClick={() => patch({ mapFront: '', mapRight: '', mapLeft: '', mapSize: '' })}>Neu erkennen</button></div>
        </Section>
      </>}
    </>
  );
}

function Icon({ head, kind, look, expression, view }: { head: Head; kind: string; look: MobFace; expression: MobFace; view: View }) {
  const face = useMemo(() => ({ ...look, ...expression, on: true }), [look, expression]);
  return <Preview head={head} kind={kind} face={face} view={view} className="face-icon" />;
}

/** Zeigt die Mimik beim ganzen Tier und bei seinem Kopf. */
export function MobFaceFor({ mob, part, locked }: { mob: SceneNode; part: string | null; locked: boolean }) {
  const show = useStore((s) => !part || headJoint(s.doc, mob.id)?.id === part);
  return show ? <MobFacePanel key={mob.id} mob={mob} locked={locked} /> : null;
}
