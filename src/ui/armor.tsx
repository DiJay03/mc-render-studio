import { useEffect, useRef, useState } from 'react';
import { ARMOR_FIELDS, armorImage, armorSkin, armorTextures, colorKey, drawnArmor, drawnTrim, DYES, fitsArmor, LEATHER, MATERIALS, pieceKey, pieceOf, SLOTS, trimKey, trimMaterialKey, wearsArmor, type Piece, type Slot } from '../core/armor';
import { updateNode } from '../core/doc';
import type { SceneNode } from '../core/nodes';
import type { PixelImage } from '../core/pixels';
import { PART_DEFS, pixelAt, type Part, type SkinPixels } from '../core/skin';
import { useStore } from '../core/store';
import { KEY_PALETTE, KEY_TEXTURES, paintTrim, paletteOf, paletteTextures, PATTERNS, readPalette, TRIM_MATERIALS, trimColor, trimTextures, type Pattern, type TrimMaterial } from '../core/trims';
import { contentChanged } from '../render/stage';
import { ColorInput, FieldRow, Row } from './FieldRow';
import { PackChoice } from './ImagePickers';
import { usePackList, usePacks, type OpenPack } from './packs';
import { Section } from './Section';

const SLOT_KEYS = Object.keys(SLOTS) as Slot[];
const first = async (pack: OpenPack, names: string[]) => { const name = names.find(pack.has); return name ? pack.image(name) : null; };
/** Besatz aus dem Pack in seinen eigenen Farben, sonst die eigene Zeichnung. */
async function packTrim(pack: OpenPack, piece: Piece): Promise<PixelImage | null> {
  const { trim, legs, material } = piece;
  if (!trim) return null;
  const image = await first(pack, trimTextures(trim.pattern, legs));
  if (!image || !fitsArmor(image)) return drawnTrim(piece);
  const same = trim.material === material, keys = await first(pack, KEY_TEXTURES);
  const colors = await first(pack, [...(same ? paletteTextures(`${material}_darker`) : []), ...paletteTextures(trim.material)]);
  return paintTrim(image, keys ? readPalette(keys) : KEY_PALETTE, colors ? readPalette(colors) : paletteOf(trim.material, same));
}
const made = new WeakMap<OpenPack, Map<string, Promise<SkinPixels | null>>>();
function fromPack(pack: OpenPack, piece: Piece): Promise<SkinPixels | null> {
  const cache = made.get(pack) ?? new Map<string, Promise<SkinPixels | null>>(), key = pieceKey(piece);
  made.set(pack, cache);
  let p = cache.get(key);
  if (!p) {
    p = (async () => {
      const { material, legs, tint } = piece, found = armorTextures(material, legs).find((t) => pack.has(t.base)), image = found && (await pack.image(found.base)), trim = await packTrim(pack, piece);
      const own = image && armorSkin(image, found.over ? await pack.image(found.over) : null, tint || null, trim);
      return own || armorSkin(armorImage(material, legs), null, tint || null, trim);
    })();
    cache.set(key, p);
    if (cache.size > 120) cache.delete(cache.keys().next().value!);
  }
  return p;
}
/** Bild eines Rüstungsteils; null, solange das Texturepack lädt. Fehlt es darin, gilt die eigene Zeichnung. */
export function useArmorSkin(ref: string, piece: Piece): SkinPixels | null {
  const packs = usePackList(ref), key = pieceKey(piece), [state, set] = useState<{ packs: OpenPack[]; piece: Piece; skin: SkinPixels | null }>();
  useEffect(() => {
    if (!packs?.length) return;
    let alive = true;
    void (async () => {
      let skin: SkinPixels | null = null;
      for (const p of packs) if ((skin = await fromPack(p, piece).catch(() => null))) break;
      if (alive) { set({ packs, piece, skin }); contentChanged(); }
    })();
    return () => { alive = false; };
  }, [packs, key]);
  if (!packs) return null;
  if (!packs.length) return drawnArmor(piece);
  // Beim Ziehen an der Lederfarbe bleibt das letzte Bild stehen, bis das neue fertig ist.
  return state?.packs === packs && state.piece.material === piece.material && state.piece.legs === piece.legs ? state.skin ?? drawnArmor(piece) : null;
}

/** Vorderansicht des Teils, an dem man das Muster am besten erkennt. */
const VIEWS: Record<Slot, [Part, number, number][]> = { armorHead: [['head', 0, 0]], armorBody: [['armR', 0, 0], ['body', 4, 0], ['armL', 12, 0]], armorLegs: [['body', 0, -7], ['legR', 0, 5], ['legL', 4, 5]], armorFeet: [['legR', 0, -6], ['legL', 4, -6]] };
const FRAME: Record<Slot, [number, number]> = { armorHead: [8, 8], armorBody: [16, 12], armorLegs: [8, 17], armorFeet: [8, 6] };
function TrimIcon({ pack, slot, piece }: { pack: string; slot: Slot; piece: Piece }) {
  const canvas = useRef<HTMLCanvasElement>(null), skin = useArmorSkin(pack, piece);
  useEffect(() => {
    const el = canvas.current!, [w, h] = FRAME[slot], k = (skin?.size ?? 64) / 64, side = Math.max(w, h) * k;
    Object.assign(el, { width: side, height: side });
    if (!skin) return;
    const image = new ImageData(side, side), ox = Math.floor((side - w * k) / 2), oy = Math.floor((side - h * k) / 2);
    for (const [part, px, py] of VIEWS[slot]) {
      const { size, uv } = PART_DEFS[part], cells = size.map((s) => s * k) as typeof size;
      for (let y = 0; y < cells[1]; y++) for (let x = 0; x < cells[0]; x++) {
        const [u, v] = pixelAt({ axis: 2, dir: 1 }, [x, y, cells[2] - 1], cells, [uv[0] * k, uv[1] * k]), i = (v * skin.size + u) * 4;
        const tx = ox + px * k + x, ty = oy + py * k + cells[1] - 1 - y;
        if (skin.data[i + 3] && tx >= 0 && ty >= 0 && tx < side && ty < side) image.data.set(skin.data.subarray(i, i + 4), (ty * side + tx) * 4);
      }
    }
    el.getContext('2d')!.putImageData(image, 0, 0);
  }, [skin, slot]);
  return <canvas ref={canvas} aria-hidden />;
}

export function ArmorPanel({ figure, locked }: { figure: SceneNode; locked: boolean }) {
  const active = usePacks((s) => s.active), p = figure.props, [target, setTarget] = useState<Slot | 'all'>('all');
  // Wer zum ersten Mal etwas anzieht, bekommt die Bilder des aktiven Texturepacks.
  const wear = (props: SceneNode['props'], drag = '') => useStore.getState().apply((d) => { const now = d.nodes[figure.id].props; return updateNode(d, figure.id, { props: { ...now, ...(!wearsArmor(now) && active && { armorPack: active }), ...props } }); }, drag && `${figure.id}.${drag}`);
  const all = (m: string) => wear(Object.fromEntries(SLOT_KEYS.map((s) => [s, m])));
  const worn = SLOT_KEYS.filter((s) => p[s] !== 'none'), at = target !== 'all' && worn.includes(target) ? target : 'all', chosen = at === 'all' ? worn : [at];
  const leather = chosen.filter((s) => p[s] === 'leather'), sample = at === 'all' ? (worn.includes('armorBody') ? 'armorBody' : worn[0]) : at;
  /** Gemeinsamer Wert der gewählten Teile, sonst null. */
  const shared = (of: (s: Slot) => string, slots = chosen) => (slots.length && slots.every((s) => p[of(s)] === p[of(slots[0])]) ? (p[of(slots[0])] as string) : null);
  const put = (of: (s: Slot) => string, value: string, slots = chosen, drag = '') => wear(Object.fromEntries(slots.map((s) => [of(s), value])), drag);
  const pattern = shared(trimKey), dye = shared(colorKey, leather), trimmed = chosen.some((s) => p[trimKey(s)] !== 'none'), pack = ARMOR_FIELDS.find((f) => f.key === 'armorPack')!;
  return (
    <Section title="Rüstung">
      <div className="chips" role="group" aria-label="Ganze Rüstung">
        {[['none', 'Ausziehen'] as const, ...Object.entries(MATERIALS)].map(([m, label]) => <button key={m} disabled={locked} aria-pressed={m !== 'none' && SLOT_KEYS.every((s) => p[s] === m)} onClick={() => all(m)}>{label}</button>)}
      </div>
      {ARMOR_FIELDS.filter((f) => f.key in SLOTS).map((f) => <FieldRow key={f.key} field={f} name={`Rüstung: ${f.label}`} value={p[f.key]} disabled={locked} onChange={(v) => wear({ [f.key]: v })} />)}
      {sample && <>
        <FieldRow field={pack} value={p.armorPack} disabled={locked} onChange={() => {}}><PackChoice node={figure} disabled={locked} prop="armorPack" /></FieldRow>
        <h4 className="sub">Besatz und Farbe</h4>
        <div className="chips" role="group" aria-label="Besatz und Farbe für">
          {(['all', ...worn] as const).map((s) => <button key={s} aria-pressed={at === s} onClick={() => setTarget(s)}>{s === 'all' ? 'Alle Teile' : SLOTS[s]}</button>)}
        </div>
        {leather.length > 0 && <div role="group" aria-label="Lederfarbe">
          <Row label="Lederfarbe"><ColorInput label="Lederfarbe" value={dye ?? (p[colorKey(leather[0])] as string)} disabled={locked} onChange={(v) => put(colorKey, v, leather, 'leather')} /></Row>
          <div className="chips swatches">
            {[[LEATHER, 'Ungefärbt'], ...DYES].map(([c, label]) => <button key={c} aria-label={`Leder ${label}`} title={label} aria-pressed={dye === c} disabled={locked} onClick={() => put(colorKey, c, leather)}><i className="ink" style={{ background: c }} /></button>)}
          </div>
        </div>}
        <div className="trims" role="group" aria-label="Besatz-Muster">
          <button aria-pressed={pattern === 'none'} disabled={locked} onClick={() => put(trimKey, 'none')}>Ohne</button>
          {(Object.keys(PATTERNS) as Pattern[]).map((t) => (
            <button key={t} title={PATTERNS[t]} aria-label={`Besatz ${PATTERNS[t]}`} aria-pressed={pattern === t} disabled={locked} onClick={() => put(trimKey, t)}>
              <TrimIcon pack={p.armorPack as string} slot={sample} piece={{ ...pieceOf(p, sample), trim: { pattern: t, material: p[trimMaterialKey(sample)] as TrimMaterial } }} />
            </button>
          ))}
        </div>
        {trimmed && <>
          <p className="note">Muster: {pattern && pattern !== 'none' ? PATTERNS[pattern as Pattern] : 'je Teil verschieden'}</p>
          <div className="chips inks" role="group" aria-label="Besatz-Material">
            {(Object.keys(TRIM_MATERIALS) as TrimMaterial[]).map((m) => <button key={m} aria-pressed={shared(trimMaterialKey) === m} disabled={locked} onClick={() => put(trimMaterialKey, m)}><i className="ink" style={{ background: trimColor(m) }} />{TRIM_MATERIALS[m]}</button>)}
          </div>
        </>}
      </>}
    </Section>
  );
}
