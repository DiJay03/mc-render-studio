import { describe, expect, it } from 'vitest';
import { buildFace, BUILTIN_EXPRESSIONS, detectFace, expressionOf, FACE_FIELDS, frontColors, mirrorExpression, readExpressions, skinFaceColors } from '../src/core/face';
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
const css = (h: string) => rgb(h).join();

describe('Mimik', () => {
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
  it('neutral sieht aus wie der Skin', () => {
    const skin = defaultSkin(), f = buildFace(skin, 'off', props())!;
    for (let y = 0; y < 8; y++) for (let x = 0; x < 8; x++) expect(f.at(x + 0.5, y + 0.5).color).toEqual([...skin.data.subarray(((y + 8) * 64 + 8 + x) * 4, ((y + 8) * 64 + 8 + x) * 4 + 3)]);
  });
  it('geschlossene Augen haben den Hautton, offene Farben verschwinden', () => {
    const open = colorsIn(skinOf(P, PLAIN), {}, [1, 3, 4, 5]), shut = colorsIn(skinOf(P, PLAIN), { lidR: 100 }, [1, 3, 4, 5]);
    expect(open.has(css(P.e))).toBe(true);
    expect(shut.has(css(P.s))).toBe(true);
    expect(shut.has(css(P.e)) || shut.has(css(P.w))).toBe(false);
    expect(colorsIn(skinOf(P, PLAIN), { lidR: 100 }, [5, 7, 4, 5]).has(css(P.e))).toBe(true);
  });
  it('Blick verschiebt die Pupille nur im Auge', () => {
    const skin = skinOf(P, PLAIN), look = (r: number[]) => colorsIn(skin, { gazeX: -100 }, r).has(css(P.e));
    expect([look([1, 2, 4, 5]), look([2, 3, 4, 5]), look([5, 6, 4, 5]), look([0, 1, 4, 5])]).toEqual([true, false, true, false]);
  });
  it('Brauen haben die Haarfarbe und kommen vor Haare der zweiten Schicht', () => {
    const plain = buildFace(skinOf(P, PLAIN), '3d', props({ browOn: true }))!, fringe = buildFace(skinOf(P, PLAIN, 'hhhhhhhh/hhhhhhhh/hhhhhhhh/hhhhhhhh'), '3d', props({ browOn: true }))!;
    expect(plain.raised).toHaveLength(0);
    expect(fringe.raised).toHaveLength(8);
    expect(fringe.raised[0].color.map(Math.round)).toEqual(rgb(P.h).map((v) => Math.round(v * 0.72)));
  });
  it('eigene Farben beginnen mit denen aus dem Skin', () => {
    const c = frontColors(skinOf(P, PLAIN), true);
    expect(skinFaceColors(c, detectFace(c))).toMatchObject({ faceIris: P.e, faceWhite: P.w, faceSkin: P.s, faceMouth: P.m });
    expect(colorsIn(skinOf(P, PLAIN), { faceOwn: true, faceIris: '#00ff00' }, [1, 3, 4, 5]).has('0,255,0')).toBe(true);
  });
  it('von Hand markierte Pixel gehen vor', () => {
    const faceMap = '.'.repeat(24) + '..p..p..' + '.'.repeat(32), f = buildFace(skinOf(P, PLAIN), '3d', props({ faceMap }))!;
    expect(f.hidden.filter(Boolean)).toHaveLength(2);
    expect(buildFace(skinOf(P, PLAIN), '3d', props({ faceMap: 'kaputt' }))!.hidden[33]).toBe(true);
  });
  it('jeder Ausdruck füllt genau die Vorderseite, ohne Lücke und Überlappung', () => {
    const skin = defaultSkin();
    for (const { name, value } of BUILTIN_EXPRESSIONS) for (const extra of [{}, { eyeSize: 200, browR: 100, browL: 100, mouthY: -100, mouthW: 200 }]) {
      const pos = buildPart('head', false, 'off', skin, null, buildFace(skin, 'off', props({ ...value, ...extra }))).getAttribute('position').array;
      let area = 0;
      for (let i = 0; i < pos.length; i += 9) if ([2, 5, 8].every((n) => Math.abs(pos[i + n] - 0.25) < 1e-6)) area += Math.abs((pos[i + 3] - pos[i]) * (pos[i + 7] - pos[i + 1]) - (pos[i + 6] - pos[i]) * (pos[i + 4] - pos[i + 1])) / 2;
      expect(area, name).toBeCloseTo(0.25, 4);
      expect(pos.every(Number.isFinite), name).toBe(true);
    }
  });
  it('spiegeln und wieder zurück, fremde Dateien werden geprüft', () => {
    const wink = BUILTIN_EXPRESSIONS.find((p) => p.name === 'Zwinkern')!.value;
    expect(mirrorExpression(wink)).toMatchObject({ lidR: 100, lidL: 0, mouthTilt: -45 });
    expect(mirrorExpression(mirrorExpression(wink))).toEqual(wink);
    expect(readExpressions([{ name: 'A', value: { lidR: 999, browOn: 'ja' } }, { name: 'B', value: {} }, null, { name: 'C' }])).toEqual([{ name: 'A', value: { ...expressionOf(base), lidR: 100 } }]);
  });
  it('neue Figuren starten ohne Mimik', () => {
    const { doc, id } = insertCharacter(emptyDoc());
    expect(doc.nodes[id].props.faceOn).toBe(false);
    expect(buildFace(defaultSkin(), '3d', doc.nodes[id].props)).toBeNull();
  });
});
