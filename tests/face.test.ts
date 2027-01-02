import { describe, expect, it } from 'vitest';
import { buildFace, BUILTIN_EXPRESSIONS, detectFace, drawingOf, expressionOf, eyeCells, FACE_FIELDS, facePreview, frontColors, inkFor, mirrorExpression, paintCells, readExpressions, skinFaceColors, strokeCells } from '../src/core/face';
import { insertCharacter } from '../src/core/character';
import { emptyDoc } from '../src/core/doc';
import { buildPart } from '../src/core/partGeometry';
import { rgb } from '../src/core/pixels';
import { defaultSkin, type SkinPixels } from '../src/core/skin';

const base = Object.fromEntries(FACE_FIELDS.map((f) => [f.key, f.default]));
const props = (over = {}) => ({ ...base, faceOn: true, ...over });
/** Gesicht aus Zeichen, je eins pro Pixel, dazu optional die zweite Schicht. */
function skinOf(pal: Record<string, string>, face: string, over = ''): SkinPixels {
  const s = defaultSkin();
  for (const [u, rows] of [[8, face], [40, over]] as const) for (let y = 0; y < 8; y++) for (let x = 0; x < 8; x++) {
    const ch = rows.split('/')[y]?.[x] ?? '.';
    s.data.set(ch === '.' ? [0, 0, 0, 0] : [...rgb(pal[ch]), 255], ((y + 8) * 64 + u + x) * 4);
  }
  return s;
}
const P = { h: '#5b2f8a', s: '#f0cdb4', w: '#ffffff', e: '#c22e4a', m: '#c98272' };
const PLAIN = 'hhhhhhhh/hhhhhhhh/hssssssh/ssssssss/swessews/ssssssss/ssmmmmss/ssssssss';
const colorsIn = (skin: SkinPixels, over: object, [x0, x1, y0, y1]: number[]) => {
  const f = buildFace(skin, '3d', props(over))!, out = new Set<string>();
  for (let j = 1; j < f.ys.length; j++) for (let i = 1; i < f.xs.length; i++) {
    const x = (f.xs[i] + f.xs[i - 1]) / 2, y = (f.ys[j] + f.ys[j - 1]) / 2;
    if (x > x0 && x < x1 && y > y0 && y < y1) out.add(f.at(x, y).color.map(Math.round).join());
  }
  return out;
};
const BLANK = '.'.repeat(1024);
const css = (h: string) => rgb(h).join();

describe('Mimik', () => {
  it('geschlossene Augen: Lid in dunklerer Haut mit Wimpern an der Unterkante', () => {
    const skin = skinOf(P, PLAIN), map = detectFace(frontColors(skin, true)), cells = eyeCells(map, 0);
    expect(cells).toHaveLength(32);
    const faceDraw = paintCells(drawingOf({}), cells, 'l'), f = buildFace(skin, '3d', props({ faceDraw }))!;
    const [lid, lash, skinTone, open] = [f.at(1.5, 4.3), f.at(1.5, 4.9), f.at(3.5, 4.3), f.at(6.5, 4.5)].map((c) => c.color.reduce((a, b) => a + b));
    expect(lash).toBeLessThan(lid);
    expect(lid).toBeLessThan(skinTone);
    expect(open).toBe(255 * 3);
    // Spiegeln, Speichern und Radieren gehen wie bei jeder anderen Farbe.
    expect(mirrorExpression(props({ faceDraw })).faceDraw).toBe(paintCells(drawingOf({}), eyeCells(map, 1), 'l'));
    expect(readExpressions([{ name: 'x', value: { faceDraw } }])[0].value.faceDraw).toBe(faceDraw);
    expect(paintCells(faceDraw, cells, '.')).toBe('');
  });
  it('findet Augen und Mund', () => {
    expect(detectFace(frontColors(defaultSkin(), true)).match(/.{8}/g)!.slice(4)).toEqual(['.wp..pw.', '........', '..mmmm..', '........']);
    expect(detectFace(frontColors(skinOf(P, PLAIN), true)).slice(32, 40)).toBe('.wp..pw.');
  });
  it('zwei Pixel hohe Augen und Augen ohne Weiß', () => {
    const tall = detectFace(frontColors(skinOf(P, 'hhhhhhhh/hhhhhhhh/hssssssh/ssssssss/swessews/swessews/ssssssss/sssmmsss'), true));
    expect([tall.slice(32, 40), tall.slice(40, 48)]).toEqual(['.wp..pw.', '.wp..pw.']);
    const dots = detectFace(frontColors(skinOf({ ...P, e: '#101010' }, 'hhhhhhhh/hhhhhhhh/ssssssss/ssssssss/ssessess/ssessess/ssssssss/ssssssss'), true));
    expect(dots.replace(/\./g, '')).toBe('pppp');
  });
  // Aus den Standbildern des Videos gemessen, in halben Pixeln ab Spalte 1 und Zeile 4. o = Augenweiß, x = Pupille, m = Mund
  const V = { h: '#3a3531', s: '#e8bf85', w: '#e9e6e2', e: '#38353a', m: '#b0754a' }, VIDEO = 'hhhhhhhh/hhhhhhhh/hhhhhhhh/hhhhhhhh/swessews/ssssssss/sssmmsss/ssssssss';
  const EYES = { open: ['ooxx....xxoo', 'ooxx....xxoo'], half: ['............', 'ooxx....xxoo'], left: ['oooo....oooo', 'xxoo....xxoo'], down: ['oooo....oooo', 'ooxx....xxoo'] };
  const NO = '............', M = '....mmmm....';
  const FRAMES: Record<string, string[]> = {
    Neutral: [...EYES.open, NO, NO, M, NO, NO, NO],
    Schmunzeln: [...EYES.half, NO, NO, '........m...', M, NO, NO],
    Skeptisch: ['........oooo', 'ooxx....ooxx', NO, M, NO, NO, NO, NO],
    Erstaunt: [...EYES.left, NO, M, M, M, M, NO],
    Abwartend: [...EYES.left, NO, NO, '...mmmmmm...', NO, NO, NO],
    'Blick nach unten': [...EYES.down, NO, M, NO, NO, NO, NO],
    Reden: [...EYES.open, NO, NO, M, M, M, NO],
  };
  it('die Ausdrücke entsprechen den Standbildern', () => {
    const names: Record<string, string> = { [css(V.w)]: 'o', [css(V.e)]: 'x', [css(V.m)]: 'm', [css(V.s)]: '.' };
    for (const { name, value } of BUILTIN_EXPRESSIONS) {
      if (!FRAMES[name]) continue;
      const f = buildFace(skinOf(V, VIDEO), '3d', props(value))!;
      expect(Array.from({ length: 8 }, (_, y) => Array.from({ length: 12 }, (_, x) => names[f.at(1.25 + x / 2, 4.25 + y / 2).color.map(Math.round).join()]).join('')), name).toEqual(FRAMES[name]);
    }
    const whistle = buildFace(skinOf(V, VIDEO), '3d', props(BUILTIN_EXPRESSIONS.find((p) => p.name === 'Pfeifen')!.value))!, spot = (x: number, y: number) => css(V.m) === whistle.at(x, y).color.map(Math.round).join();
    expect([spot(3.3, 6.75), spot(3.7, 6.75), spot(3.2, 6.75), spot(3.8, 6.75), spot(3.5, 6.45), spot(3.5, 7.05)]).toEqual([true, true, false, false, false, false]);
  });
  it('geschlossene Augen haben den Hautton, offene Farben verschwinden', () => {
    const open = colorsIn(skinOf(P, PLAIN), {}, [1, 3, 4, 5]), shut = colorsIn(skinOf(P, PLAIN), { shutR: 100 }, [1, 3, 4, 5]);
    expect(open.has(css(P.e))).toBe(true);
    expect([...shut]).toEqual([css(P.s)]);
    expect(colorsIn(skinOf(P, PLAIN), { shutR: 100 }, [5, 7, 4, 5]).has(css(P.e))).toBe(true);
  });
  it('malen geht vor, radieren holt das Gesicht zurück', () => {
    const cells = strokeCells([2, 8], [2, 8], 2), drawn = paintCells(BLANK, cells, 'm'), f = buildFace(skinOf(P, PLAIN), '3d', props({ faceDraw: drawn }))!;
    expect(f.at(1.25, 4.25).color.map(Math.round)).toEqual(rgb(P.m));
    expect(f.at(1.75, 4.25).color.map(Math.round)).toEqual(rgb(P.w));
    expect(paintCells(drawn, cells, '.')).toBe('');
  });
  it('Gemaltes liegt auch über Haaren der zweiten Schicht', () => {
    const skin = skinOf(P, PLAIN, 'hhhhhhhh/hhhhhhhh/hhhhhhhh/hhhhhhhh'), at = { faceDraw: paintCells(BLANK, strokeCells([5, 2], [5, 2], 2), 'p') };
    expect(buildFace(skin, '3d', props())!.raised).toHaveLength(0);
    expect(buildFace(skin, '3d', props(at))!.raised).toMatchObject([{ x0: 2.5, x1: 3, y0: 1, y1: 1.25 }, { x0: 2.5, x1: 3, y0: 1.25, y1: 1.5 }]);
    expect([...facePreview(skin, '3d', props(at), 16).subarray((2 * 16 + 5) * 4, (2 * 16 + 5) * 4 + 3)]).toEqual(rgb(P.e));
  });
  it('viertel Pixel, eigene Farben und ältere Zeichnungen', () => {
    const skin = skinOf(P, PLAIN), one = paintCells(BLANK, strokeCells([9, 20], [9, 20], 1), 'A'), f = buildFace(skin, '3d', props({ faceDraw: one, faceInks: '#123456' }))!;
    expect(f.at(2.3, 5.1).color).toEqual(rgb('#123456'));
    expect(f.at(2.55, 5.1).color.map(Math.round)).toEqual(rgb(P.s));
    expect(strokeCells([0, 0], [3, 1], 1)).toHaveLength(4);
    expect(strokeCells([7, 7], [7, 7], 4)).toHaveLength(16);
    const old = buildFace(skin, '3d', props({ faceDraw: paintCells('.'.repeat(256), [8 * 16 + 2], 'm') }))!;
    expect([1.1, 1.4, 1.6].map((x) => old.at(x, 4.4).color.map(Math.round).join() === css(P.m))).toEqual([true, true, false]);
  });
  it('eigene Malfarben: Gemaltes behält seine, freie Plätze werden wiederverwendet', () => {
    const a = inkFor(props(), '#111111', 'm')!, b = inkFor(props({ faceInks: a.faceInks }), '#222222', a.ch)!;
    expect([a, b]).toEqual([{ ch: 'A', faceInks: '#111111' }, { ch: 'A', faceInks: '#222222' }]);
    const used = props({ faceInks: '#111111', faceDraw: paintCells(BLANK, [5], 'A') });
    expect(inkFor(used, '#222222', 'A')).toEqual({ ch: 'B', faceInks: '#111111,#222222' });
    expect(inkFor(used, '#111111', 'm')!.ch).toBe('A');
    const full = Array.from({ length: 26 }, (_, i) => `#0000${(i + 16).toString(16)}`).join();
    expect(inkFor(props({ faceInks: full, faceDraw: paintCells(BLANK, [0], 'A') }), '#ffffff', 'm')!.ch).toBe('B');
  });
  it('alle fertigen Ausdrücke unterscheiden sich', () => {
    const skin = skinOf(V, VIDEO), looks = BUILTIN_EXPRESSIONS.map((e) => facePreview(skin, '3d', props(e.value), 32).join());
    expect(BUILTIN_EXPRESSIONS).toHaveLength(25);
    expect(new Set(looks).size).toBe(25);
  });
  it('eigene Farben beginnen mit denen aus dem Skin', () => {
    const skin = skinOf(P, PLAIN);
    expect(skinFaceColors(skin, true, detectFace(frontColors(skin, true)))).toMatchObject({ faceIris: P.e, faceWhite: P.w, faceSkin: P.s, faceMouth: P.m, faceHair: P.h });
    expect(colorsIn(skin, { faceOwn: true, faceIris: '#00ff00' }, [1, 3, 4, 5]).has('0,255,0')).toBe(true);
  });
  it('von Hand markierte Pixel gehen vor', () => {
    const faceMap = '.'.repeat(24) + '..p..p..' + '.'.repeat(32), f = buildFace(skinOf(P, PLAIN), '3d', props({ faceMap }))!;
    expect(f.hidden.filter(Boolean)).toHaveLength(2);
    expect(buildFace(skinOf(P, PLAIN), '3d', props({ faceMap: 'kaputt' }))!.hidden[33]).toBe(true);
  });
  it('jeder Ausdruck füllt genau die Vorderseite, ohne Lücke und Überlappung', () => {
    const skin = defaultSkin();
    for (const { name, value } of BUILTIN_EXPRESSIONS) for (const extra of [{}, { mouthUp: -1.5, mouthWide: 6, mouthTall: 3, mouthSide: 2, cornerR: 'down', cornerL: 'down' }]) {
      const pos = buildPart('head', false, 'off', skin, null, buildFace(skin, 'off', props({ ...value, ...extra }))).getAttribute('position').array;
      let area = 0;
      for (let i = 0; i < pos.length; i += 9) if ([2, 5, 8].every((n) => Math.abs(pos[i + n] - 0.25) < 1e-6)) area += Math.abs((pos[i + 3] - pos[i]) * (pos[i + 7] - pos[i + 1]) - (pos[i + 6] - pos[i]) * (pos[i + 4] - pos[i + 1])) / 2;
      expect(area, name).toBeCloseTo(0.25, 4);
      expect(pos.every(Number.isFinite), name).toBe(true);
    }
  });
  it('spiegeln und wieder zurück, fremde Dateien werden geprüft', () => {
    const smirk = { ...BUILTIN_EXPRESSIONS.find((p) => p.name === 'Schmunzeln')!.value, shutR: 100, lookX: 50, faceDraw: paintCells(BLANK, [0], 'm') };
    expect(mirrorExpression(smirk)).toMatchObject({ shutL: 100, shutR: 50, lookX: -50, cornerR: 'up', cornerL: 'none', faceDraw: paintCells(BLANK, [31], 'm') });
    expect(mirrorExpression(mirrorExpression(smirk))).toEqual(smirk);
    expect(readExpressions([{ name: 'A', value: { shutR: 999, mouthOn: 'ja', cornerL: 'quer', faceDraw: 'xx', faceInks: 'rot' } }, { name: 'B', value: {} }, null, { name: 'C' }])).toEqual([{ name: 'A', value: { ...expressionOf(base), shutR: 100 } }]);
    expect(readExpressions(JSON.parse(JSON.stringify([{ name: 'S', value: smirk }])))[0].value).toEqual(smirk);
  });
  it('neue Figuren starten ohne Mimik', () => {
    const { doc, id } = insertCharacter(emptyDoc());
    expect(doc.nodes[id].props.faceOn).toBe(false);
    expect(buildFace(defaultSkin(), '3d', doc.nodes[id].props)).toBeNull();
  });
});
