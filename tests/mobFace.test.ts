import { describe, expect, it } from 'vitest';
import { BUILTIN_EXPRESSIONS } from '../src/core/face';
import { updateNode, type Doc } from '../src/core/doc';
import { buildMobFace, drawingIn, eyeFields, markSpot, MOB_EXPRESSIONS, mirrorMobFace, readMobFace, spotsIn, withDrawing, type MobFace } from '../src/core/mobFace';
import { readHead, VIEWS } from '../src/core/mobHead';
import { putMob } from '../src/core/mobRig';
import { createNode, type CubeData, type Vec3 } from '../src/core/nodes';
import { blankImage, type PixelImage } from '../src/core/pixels';

const SKIN = [180, 120, 100], GREEN = [0, 150, 0], WHITE = [255, 255, 255], BROW = [50, 30, 20], NOSE = [120, 70, 50];
/** Kopf 8 × 10 in einer Farbe, mit Braue, Augen und Mund wie ein Dorfbewohner, dazu eine Nase davor. */
function villager(kind = 'villager', more: { lit?: boolean } = {}) {
  const head = blankImage(8, 10), nose = blankImage(2, 4), glow = blankImage(8, 10), images: Record<string, PixelImage> = { head, nose, glow };
  const set = (i: PixelImage, x: number, y: number, c: number[]) => i.data.set([...c, 255], (y * i.width + x) * 4);
  for (let y = 0; y < 10; y++) for (let x = 0; x < 8; x++) set(head, x, y, SKIN);
  for (let x = 1; x < 7; x++) set(head, x, 5, BROW);
  for (const [x, c] of [[1, WHITE], [2, GREEN], [5, GREEN], [6, WHITE]] as const) set(more.lit ? glow : head, x, 6, c);
  for (let i = 0; i < 8; i++) set(nose, i % 2, i >> 1, NOSE);
  const cube = (key: string, asset: string, min: Vec3, max: Vec3, lit = false) => ({ ...createNode('cube', { name: key, props: lit ? { glow: 1 } : {} }), rig: { key, rest: [[0, 0, 0], [0, 0, 0], [1, 1, 1]] as [Vec3, Vec3, Vec3] }, cube: { min, max, faces: { south: { asset, uv: [0, 0, 1, 1], turn: 0 } } } as CubeData });
  const root = createNode('model', { name: 'T', mob: { look: { kind: 'mob', id: kind } as never, pack: '', parts: [] } }), group = (key: string) => ({ ...createNode('group', { name: key }), rig: { key, rest: [[0, 0, 0], [0, 0, 0], [1, 1, 1]] as [Vec3, Vec3, Vec3] } });
  const h = group('head'), n = group('head/nose'), a = cube('head#skin0', 'head', [-4, 0, -4], [4, 10, 4]), b = cube('head/nose#skin0', 'nose', [-1, -1, 4], [1, 3, 6]), g = cube('head#eyes0', 'glow', [-4, 0, -4], [4, 10, 4], true);
  const list = [root, h, n, a, b, ...(more.lit ? [g] : [])], link = (p: typeof root, kids: { id: string }[]) => { p.children = kids.map((k) => k.id); for (const k of kids) (k as typeof root).parent = p.id; };
  link(root, [h]); link(h, more.lit ? [a, g, n] : [a, n]); link(n, [b]);
  const doc = { nodes: Object.fromEntries(list.map((q) => [q.id, q])), roots: [root.id], assets: {} } as unknown as Doc;
  return { doc, root: root.id, face: a.id, glowId: g.id, noseId: b.id, head: readHead(doc, root.id, (id) => images[id])!, images };
}
const at = (i: PixelImage, x: number, y: number) => [...i.data.slice((Math.floor(y * i.height) * i.width + Math.floor(x * i.width)) * 4).slice(0, 4)];
const px = (i: PixelImage, x: number, y: number) => at(i, x / 8, y / 10);

describe('Kopf lesen', () => {
  it('kennt Größe und Nase und findet Brauen und Augen', () => {
    const { head } = villager();
    expect(head.size.front).toEqual([8, 10]);
    expect(head.faces.front.map((f) => f.nose)).toEqual([true, false]);
    const { map } = spotsIn(head, 'villager');
    expect(map.front.slice(40, 48)).toBe('.bbbbbb.');
    expect(map.front.slice(48, 56)).toBe('.wp..pw.');
  });
  it('sucht die Augen, wenn ein Kopf nicht in der Liste steht', () => expect([...spotsIn(villager('unbekannt').head, 'unbekannt').map.front].filter((c) => c === 'p' || c === 'w').length).toBeGreaterThanOrEqual(2));
  it('hängt nicht von der Haltung ab', () => {
    const v = villager(), id = v.doc.nodes[v.root].children[0], moved = updateNode(v.doc, id, { rotation: [30, 50, 0] });
    expect(readHead(moved, v.root, (a) => v.images[a])!.size).toEqual(v.head.size);
  });
});

describe('Mimik zeichnen', () => {
  const draw = (face: MobFace, v = villager()) => buildMobFace(v.head, 'villager', { ...face, on: true }).faces.get(v.face)!.south!;
  it('neutral sieht aus wie vorher', () => {
    const v = villager(), i = draw({}, v), old = v.images.head;
    for (let y = 0; y < 10; y++) for (let x = 0; x < 8; x++) expect(px(i, x + 0.5, y + 0.5)).toEqual(px(old, x + 0.5, y + 0.5));
  });
  it('bewegt Blick, Lid und Braue', () => {
    expect(px(draw({ lookX: -100 }), 1.5, 6.5).slice(0, 3)).toEqual(GREEN);
    expect(px(draw({ squint: -100 }), 6.5, 6.5).slice(0, 3)).toEqual(GREEN);
    const shut = draw({ shutR: 100 });
    expect(px(shut, 1.5, 6.3).slice(0, 3)).not.toEqual(WHITE);
    expect(px(shut, 6.5, 6.3).slice(0, 3)).toEqual(WHITE);
    const up = draw({ browR: 1 });
    expect(px(up, 1.5, 4.5).slice(0, 3)).toEqual(BROW);
    expect(px(up, 1.5, 5.5).slice(0, 3)).toEqual(SKIN);
    expect(px(up, 6.5, 5.5).slice(0, 3)).toEqual(BROW);
    // Größere Augen schieben die Braue vor sich her.
    const big = draw({ eyeTall: 1 });
    expect(px(big, 1.5, 5.5).slice(0, 3)).toEqual(WHITE);
    expect(px(big, 1.5, 4.5).slice(0, 3)).toEqual(BROW);
  });
  it('zeichnet den Mund hinter die Nase, Gemaltes darauf', () => {
    const v = villager(), art = buildMobFace(v.head, 'villager', { on: true, mouthOn: true, mouthWide: 5, mouthTall: 1.5, teeth: 'both' });
    expect(art.faces.has(v.noseId)).toBe(false);
    expect(at(art.views.front, 0.5, 0.85).slice(0, 3)).toEqual(NOSE);
    const text = 'p'.repeat(32 * 40), over = buildMobFace(v.head, 'villager', { on: true, ...withDrawing(v.head, {}, 'front', text) });
    expect(over.faces.has(v.noseId)).toBe(true);
  });
  it('leuchtende Augen bleiben auf ihrer Schicht und gehen beim Schließen aus', () => {
    const v = villager('villager', { lit: true }), look = buildMobFace(v.head, 'villager', { on: true, lookX: -100 }).faces.get(v.glowId)!.south!, shut = buildMobFace(v.head, 'villager', { on: true, shutR: 100, shutL: 100 }).faces.get(v.glowId)!.south!;
    expect(px(look, 1.5, 6.5)).toEqual([...GREEN, 255]);
    expect(px(shut, 1.5, 6.5)[3]).toBe(0);
  });
  it('Gemaltes passt sich anderen Köpfen an und lässt sich spiegeln', () => {
    const { head } = villager(), text = `p${'.'.repeat(32 * 40 - 1)}`, p = withDrawing(head, {}, 'front', text);
    expect(drawingIn(head, 'front', p)).toBe(text);
    expect((mirrorMobFace(p).drawFront as string).indexOf('p')).toBe(31);
    expect(drawingIn({ ...head, size: { ...head.size, front: [6, 6] } }, 'front', p)).toHaveLength(24 * 24);
  });
  it('von Hand markierte Pixel gelten nur für diesen Kopf', () => {
    const { head } = villager(), p = markSpot(head, spotsIn(head, 'villager'), 'front', 0, 'p');
    expect(spotsIn(head, 'villager', p).map.front[0]).toBe('p');
    expect(spotsIn({ ...head, size: { ...head.size, right: [7, 10] } }, 'villager', p).map.front[0]).toBe('.');
    expect(eyeFields(head, spotsIn(head, 'villager').map.front, 'front', 0)).toHaveLength(32);
  });
});

describe('Speichern', () => {
  it('prüft fremde Daten', () => {
    expect(readMobFace({ on: true, lookX: 900, teeth: 'viele', drawFront: '<b>', faceIris: '#00FF00', mist: 1 })).toEqual({ on: true, lookX: 100, faceIris: '#00ff00' });
    expect(readMobFace('x')).toBeNull();
    for (const e of MOB_EXPRESSIONS) expect(readMobFace(e.value), e.name).toMatchObject(Object.fromEntries(Object.entries(e.value).filter(([, v]) => v !== '')));
  });
  it('bleibt beim Umbau des Tieres', () => {
    const v = villager(), doc = updateNode(v.doc, v.root, { mob: { ...v.doc.nodes[v.root].mob!, face: { on: true, lookX: 50 } } });
    const again = putMob(doc, doc.nodes[v.root].mob!.look, '', [], () => '', { id: v.root });
    expect(again.doc.nodes[v.root].mob!.face).toEqual({ on: true, lookX: 50 });
  });
  it('die Vorlagen der Figuren bleiben, wie sie sind', () => { expect(BUILTIN_EXPRESSIONS).toHaveLength(25); expect(VIEWS).toHaveLength(3); });
});
