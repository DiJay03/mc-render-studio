import { describe, expect, it } from 'vitest';
import { ARMOR_ON, armorSkin, armorTextures, drawnArmor, MATERIALS, SLOTS, wearsArmor, pieceOf, type Material, type Piece } from '../src/core/armor';
import { splitAtJoint } from '../src/core/bend';
import { bonesOf, insertCharacter } from '../src/core/character';
import { emptyDoc, updateNode } from '../src/core/doc';
import { buildPart } from '../src/core/partGeometry';
import { blankImage } from '../src/core/pixels';
import { PARTS } from '../src/core/skin';
import { parseProject, serialize } from '../src/core/project';
import { KEY_PALETTE, paintTrim, paletteOf, PATTERNS, TRIM_MATERIALS, trimTextures, type Pattern, type Trim, type TrimMaterial } from '../src/core/trims';

const piece = (material: Material, legs: boolean, trim: Trim | null = null, tint = material === 'leather' ? '#a06540' : ''): Piece => ({ material, legs, tint, trim });
describe('Rüstung', () => {
  it('neue Figuren tragen keine', () => {
    const { doc, id } = insertCharacter(emptyDoc());
    expect(wearsArmor(doc.nodes[id].props)).toBe(false);
    expect(wearsArmor({ ...doc.nodes[id].props, armorFeet: 'gold' })).toBe(true);
  });
  it('jedes Material hat jedes Teil und steht wie geplant ab', () => {
    for (const m of Object.keys(MATERIALS) as Material[]) for (const part of PARTS) for (const { slot, grow } of ARMOR_ON[part]) {
      const g = buildPart(part, false, 'off', drawnArmor(piece(m, slot === 'armorLegs')), null, null, grow), body = buildPart(part, false, 'off', drawnArmor(piece(m, false)));
      expect(g.getAttribute('position').count, `${m} ${part} ${slot}`).toBeGreaterThan(60);
      g.computeBoundingBox(); body.computeBoundingBox();
      expect(g.boundingBox!.max.z - body.boundingBox!.max.z, `${m} ${part} ${slot}`).toBeCloseTo(grow / 16, 5);
    }
    expect(Object.keys(SLOTS)).toHaveLength(4);
  });
  it('das Gesicht bleibt frei', () => {
    const g = buildPart('head', false, 'off', drawnArmor(piece('iron', false)), null, null, 1).getAttribute('position');
    for (let i = 0; i < g.count; i++) if (g.getZ(i) > 0.3) expect(g.getY(i) > 0.3 || Math.abs(g.getX(i)) > 0.18).toBe(true);
  });
  it('biegt sich an Knie und Ellbogen mit', () => {
    const { doc, id } = insertCharacter(emptyDoc()), bone = bonesOf(doc, id).armR!;
    const node = { ...doc.nodes[bone], props: { ...doc.nodes[bone].props, bend: 80 } }, g = buildPart('armR', false, 'off', drawnArmor(piece('gold', false)), null, null, 0.98), { rest, moved } = splitAtJoint(g, node);
    expect(rest.getAttribute('position').count + moved.getAttribute('position').count).toBe(g.getAttribute('position').count);
    expect(updateNode(doc, bone, { props: node.props }).nodes[bone].props.bend).toBe(80);
  });
  it('Bilder aus Packs: Namen, Lederfarbe, HD und falsche Größen', () => {
    expect(armorTextures('iron', true).map((t) => t.base)).toEqual(['entity/equipment/humanoid_leggings/iron', 'models/armor/iron_layer_2']);
    expect(armorTextures('leather', false)[1]).toEqual({ base: 'models/armor/leather_layer_1', over: 'models/armor/leather_layer_1_overlay' });
    const white = (w: number, h: number) => { const i = blankImage(w, h); i.data.fill(255); return i; };
    const dyed = armorSkin(white(64, 32), null, '#ff0000')!;
    expect([...dyed.data.subarray((20 * 64 + 20) * 4, (20 * 64 + 20) * 4 + 4)]).toEqual([255, 0, 0, 255]);
    expect(armorSkin(white(1024, 512), null, null)!.size).toBe(256);
    expect(armorSkin(white(60, 30), null, null)).toBeNull();
    const mid = buildPart('legL', false, 'off', armorSkin(white(96, 48), null, null)!, null, null, 1).getAttribute('position');
    expect(mid.count).toBe(6 * 2 * (4 * 6 * 18 + 2 * 6 * 6));
    expect([...mid.array].every(Number.isFinite)).toBe(true);
  });
});

describe('Besatz und Lederfarbe', () => {
  const all = Object.keys(PATTERNS) as Pattern[], materials = Object.keys(TRIM_MATERIALS) as TrimMaterial[];
  const diff = (a: Uint8ClampedArray, b: Uint8ClampedArray) => { let n = 0; for (let i = 0; i < a.length; i += 4) if (a[i] !== b[i] || a[i + 1] !== b[i + 1] || a[i + 2] !== b[i + 2]) n++; return n; };
  it('18 Muster aus 11 Materialien, jedes anders und auf jedem Material zu sehen', () => {
    expect([all.length, materials.length]).toEqual([18, 11]);
    for (const legs of [false, true]) {
      const plain = drawnArmor(piece('iron', legs)), made = all.map((pattern) => drawnArmor(piece('iron', legs, { pattern, material: 'gold' })));
      made.forEach((m, i) => {
        expect(diff(m.data, plain.data), all[i]).toBeGreaterThan(40);
        for (let n = 3; n < m.data.length; n += 4) if (m.data[n] !== plain.data[n]) throw new Error(`${all[i]} ragt über die Rüstung hinaus`);
        for (const other of made.slice(0, i)) expect(diff(m.data, other.data)).toBeGreaterThan(20);
      });
      for (const m of Object.keys(MATERIALS) as Material[]) for (const material of materials)
        expect(diff(drawnArmor(piece(m, legs, { pattern: 'sentry', material })).data, drawnArmor(piece(m, legs)).data), `${m} ${material}`).toBeGreaterThan(40);
    }
  });
  it('tauscht die Graustufen eines Packs und lässt Fremdfarben stehen', () => {
    const i = blankImage(3, 1);
    i.data.set([224, 224, 224, 255, 0, 0, 0, 255, 200, 20, 20, 255]);
    const gold = paletteOf('gold'), out = paintTrim(i, KEY_PALETTE, gold).data;
    expect([...out.slice(0, 3)]).toEqual(gold[0]);
    expect([...out.slice(4, 7)]).toEqual(gold[7]);
    expect([...out.slice(8, 12)]).toEqual([200, 20, 20, 255]);
    expect(trimTextures('vex', true)).toEqual(['trims/entity/humanoid_leggings/vex', 'trims/models/armor/vex_leggings']);
  });
  it('quadratischer Besatz passt auf halbhohe Bilder und umgekehrt', () => {
    const white = (w: number, h: number) => { const i = blankImage(w, h); i.data.fill(255); return i; }, trim = blankImage(64, 64);
    trim.data.set([9, 8, 7, 255], (20 * 64 + 20) * 4);
    for (const h of [32, 64]) expect([...armorSkin(white(64, h), null, null, trim)!.data.slice((20 * 64 + 20) * 4, (20 * 64 + 20) * 4 + 3)]).toEqual([9, 8, 7]);
  });
  it('jedes Teil hat eigene Farbe und eigenen Besatz, alte Projekte behalten ihre Lederfarbe', () => {
    const { doc, id } = insertCharacter(emptyDoc());
    const now = updateNode(doc, id, { props: { ...doc.nodes[id].props, armorHead: 'leather', armorFeet: 'leather', armorHeadColor: '#b02e26', armorFeetTrim: 'flow', armorFeetTrimMaterial: 'resin' } });
    expect(parseProject(serialize(now))).toEqual(now);
    expect(pieceOf(now.nodes[id].props, 'armorHead')).toEqual({ material: 'leather', legs: false, tint: '#b02e26', trim: null });
    expect(pieceOf(now.nodes[id].props, 'armorFeet').trim).toEqual({ pattern: 'flow', material: 'resin' });
    const old = JSON.parse(serialize(now));
    for (const k of Object.keys(old.nodes[id].props)) if (/^armor.+(Color|Trim|TrimMaterial)$/.test(k)) delete old.nodes[id].props[k];
    old.nodes[id].props.armorColor = '#123456';
    const back = parseProject(JSON.stringify(old)).nodes[id].props;
    expect([back.armorHeadColor, back.armorFeetColor, back.armorFeetTrim]).toEqual(['#123456', '#123456', 'none']);
  });
});
