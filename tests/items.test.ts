import { describe, expect, it } from 'vitest';
import { Vector3 } from 'three';
import { attachTo, placeItem, regrip } from '../src/core/attach';
import { bonesOf, insertCharacter } from '../src/core/character';
import { boundsOf, emptyDoc, insertNode, updateNode, worldMatrix, type Doc } from '../src/core/doc';
import { BUILTIN_ITEMS, buildItem, builtinItem, gripOf, guessHold, normalizeItem } from '../src/core/items';
import { buildText, textBox, textStyle } from '../src/core/lettering';
import { createNode } from '../src/core/nodes';
import { alphaAt, blankImage, buildPixels, type PixelImage } from '../src/core/pixels';
import { parseProject, serialize } from '../src/core/project';

const same = (a: PixelImage, b: PixelImage) => { expect([a.width, a.height]).toEqual([b.width, b.height]); expect([...a.data]).toEqual([...b.data]); };
const enlarge = (i: PixelImage, k: number) => {
  const out = blankImage(i.width * k, i.height * k);
  for (let y = 0; y < out.height; y++) for (let x = 0; x < out.width; x++) {
    const p = (Math.floor(y / k) * i.width + Math.floor(x / k)) * 4;
    out.data.set(i.data.subarray(p, p + 4), (y * out.width + x) * 4);
  }
  return out;
};

describe('Items', () => {
  it('gibt Pixeln Dicke: geschlossen, nach außen gerichtet, ohne Wände im Inneren', () => {
    const image = blankImage(2, 1);
    image.data.fill(255);
    const g = buildPixels([{ image, px: 1, origin: [0, 0], back: 0, front: 1 }]);
    // Ein Quader aus zwei Würfeln: 10 statt 12 Quadrate.
    expect(g.getAttribute('position').count).toBe(10 * 6);
    const p = g.getAttribute('position').array, n = g.getAttribute('normal').array;
    let volume = 0;
    for (let i = 0; i < p.length; i += 9) {
      const [a, b, c] = [0, 3, 6].map((o) => new Vector3(p[i + o], p[i + o + 1], p[i + o + 2]));
      volume += a.dot(b.clone().cross(c)) / 6;
      expect(b.clone().sub(a).cross(c.clone().sub(a)).normalize().dot(new Vector3(n[i], n[i + 1], n[i + 2]))).toBeCloseTo(1);
    }
    expect(volume).toBeCloseTo(2);
  });
  it('macht vergrößerte Bilder wieder klein und nimmt von Animationen das erste Bild', () => {
    const sword = builtinItem('sword', '#4fc7cf');
    same(normalizeItem(sword), sword);
    for (const k of [2, 5, 10]) same(normalizeItem(enlarge(sword, k)), sword);
    const strip = blankImage(16, 64);
    strip.data.set(sword.data);
    same(normalizeItem(strip), sword);
    const plain = blankImage(16, 16);
    plain.data.fill(200);
    expect(normalizeItem(plain).width).toBe(16);
  });
  it('erkennt den Griff aller Vorlagen selbst', () => {
    for (const [name, b] of Object.entries(BUILTIN_ITEMS)) {
      const image = builtinItem(name, '#ff8800');
      expect([name, guessHold(image)]).toEqual([name, b.hold]);
      const [x, y] = gripOf(image, b.hold);
      expect(alphaAt(image, Math.floor(x), 15 - Math.floor(y))).toBeGreaterThan(0);
      expect(buildItem(image, b.hold, 1).getAttribute('position').count).toBeGreaterThan(100);
    }
  });
  it('legt Werkzeuge mit der Spitze nach vorn in die Hand, das zweite in die andere', () => {
    const { doc, id } = insertCharacter(emptyDoc()), bones = bonesOf(doc, id);
    const [a, b] = [createNode('item'), createNode('item')];
    const held = placeItem(placeItem(doc, a, id), b, id);
    expect([held.nodes[a.id].parent, held.nodes[b.id].parent]).toEqual([bones.armR, bones.armL]);
    expect(held.nodes[b.id].name).toBe('Item 2');
    const dir = (d: Doc, v: [number, number, number]) => new Vector3(...v).transformDirection(worldMatrix(d, a.id));
    expect(dir(held, [1, 1, 0]).z).toBeCloseTo(1, 3);
    expect(Math.abs(dir(held, [0, 0, 1]).x)).toBeCloseTo(1, 3);
    expect(dir(held, [-1, 1, 0]).y).toBeCloseTo(-1, 3);
    const back = attachTo(held, a.id, id, 'back');
    expect(dir(back, [1, 1, 0]).y).toBeLessThan(-0.7);
    expect(dir(back, [0, 0, 1]).z).toBeCloseTo(-1, 3);
    // Anderer Griff: gerade Dinge stehen aufrecht, wenn der Arm nach vorn zeigt.
    const straight = regrip(updateNode(held, a.id, { props: { ...a.props, hold: 'straight' } }), a.id);
    expect(dir(straight, [0, 1, 0]).z).toBeCloseTo(1, 3);
    // Ohne Figur bleibt es frei stehen.
    expect(placeItem(doc, a, null).nodes[a.id].parent).toBeNull();
    expect(parseProject(serialize(held))).toEqual(held);
  });
});

describe('3D-Schrift', () => {
  const style = (over = {}) => textStyle({ ...createNode('text').props, ...over });
  const alphabet = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789.,!?:-+/\'"&♥';
  it('jedes Zeichen sieht anders aus, in beiden Schriften', () => {
    const shape = (text: string, font: string) => { const g = buildText(style({ text, font }))!; return [...g.getAttribute('position').array].join(); };
    // Null und O sowie 5 und S dürfen sich in der wuchtigen Schrift ähneln, sonst nichts.
    expect(new Set([...alphabet].map((c) => shape(c, 'block'))).size).toBeGreaterThanOrEqual(alphabet.length - 1);
    const all = `${alphabet}abcdefghijklmnopqrstuvwxyzß;()=_*#%@$<>[]|~^€•★`;
    expect(new Set([...all].map((c) => shape(c, 'classic'))).size).toBe(all.length);
  });
  it('Umlaute stehen höher als der Grundbuchstabe, ß wird groß zu SS', () => {
    const top = (text: string, font: string) => textBox(style({ text, font })).max[1];
    for (const font of ['block', 'classic']) expect(top('Ü', font)).toBeGreaterThan(top('U', font));
    expect(textBox(style({ text: 'ß' }))).toEqual(textBox(style({ text: 'SS' })));
  });
  it('Hülle passt genau zur Geometrie, auch mit Zeilen und Umrandung', () => {
    for (const over of [{}, { text: 'Grüße\nan alle gj', font: 'classic', align: 'left' }, { text: 'EINS\nZWEI!', outline: 2, depth: 6, align: 'right' }]) {
      const g = buildText(style(over))!, b = textBox(style(over));
      g.computeBoundingBox();
      for (const i of [0, 1, 2]) {
        expect(g.boundingBox!.min.getComponent(i)).toBeCloseTo(b.min[i], i === 2 ? 1 : 4);
        expect(g.boundingBox!.max.getComponent(i)).toBeCloseTo(b.max[i], i === 2 ? 1 : 4);
      }
    }
    expect(boundsOf(insertNode(emptyDoc(), createNode('text', { id: 't', position: [0, 0, 0], scale: [1, 1, 1] })), ['t'], worldMatrix(emptyDoc(), null))!.max.y).toBeCloseTo(1);
  });
  it('leerer Text und Leerzeichen sind erlaubt', () => {
    expect(buildText(style({ text: '' }))).toBeNull();
    expect(buildText(style({ text: ' \n ' }))).toBeNull();
    const d = insertNode(emptyDoc(), createNode('text', { props: { text: 'a\nb' } }));
    expect(parseProject(serialize(d))).toEqual(d);
  });
});
