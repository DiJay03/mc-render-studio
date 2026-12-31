import { describe, expect, it } from 'vitest';
import { ARMOR_ON, armorSkin, armorTextures, drawnArmor, MATERIALS, SLOTS, wearsArmor, type Material } from '../src/core/armor';
import { splitAtJoint } from '../src/core/bend';
import { bonesOf, insertCharacter } from '../src/core/character';
import { emptyDoc, updateNode } from '../src/core/doc';
import { buildPart } from '../src/core/partGeometry';
import { blankImage } from '../src/core/pixels';
import { PARTS } from '../src/core/skin';

const TINT = '#a06540';
describe('Rüstung', () => {
  it('neue Figuren tragen keine', () => {
    const { doc, id } = insertCharacter(emptyDoc());
    expect(wearsArmor(doc.nodes[id].props)).toBe(false);
    expect(wearsArmor({ ...doc.nodes[id].props, armorFeet: 'gold' })).toBe(true);
  });
  it('jedes Material hat jedes Teil und steht wie geplant ab', () => {
    for (const m of Object.keys(MATERIALS) as Material[]) for (const part of PARTS) for (const { slot, grow } of ARMOR_ON[part]) {
      const g = buildPart(part, false, 'off', drawnArmor(m, slot === 'armorLegs', TINT), null, null, grow), body = buildPart(part, false, 'off', drawnArmor(m, false, TINT));
      expect(g.getAttribute('position').count, `${m} ${part} ${slot}`).toBeGreaterThan(60);
      g.computeBoundingBox(); body.computeBoundingBox();
      expect(g.boundingBox!.max.z - body.boundingBox!.max.z, `${m} ${part} ${slot}`).toBeCloseTo(grow / 16, 5);
    }
    expect(Object.keys(SLOTS)).toHaveLength(4);
  });
  it('das Gesicht bleibt frei', () => {
    const g = buildPart('head', false, 'off', drawnArmor('iron', false, TINT), null, null, 1).getAttribute('position');
    for (let i = 0; i < g.count; i++) if (g.getZ(i) > 0.3) expect(g.getY(i) > 0.3 || Math.abs(g.getX(i)) > 0.18).toBe(true);
  });
  it('biegt sich an Knie und Ellbogen mit', () => {
    const { doc, id } = insertCharacter(emptyDoc()), bone = bonesOf(doc, id).armR!;
    const node = { ...doc.nodes[bone], props: { ...doc.nodes[bone].props, bend: 80 } }, g = buildPart('armR', false, 'off', drawnArmor('gold', false, TINT), null, null, 0.98), { rest, moved } = splitAtJoint(g, node);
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
