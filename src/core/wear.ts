import { hex, type Item } from './gameItems';
import type { PixelImage } from './pixels';
import type { Env } from './shapes';
import { KEY_TEXTURES, paintTrim, paletteTextures, readPalette } from './trims';

/** Was ein Entity trägt: Rüstung, Sättel, Decken und Geschirre. */
export type Wear = 'head' | 'chest' | 'legs' | 'feet' | 'main' | 'off';
const MADE_OF: Record<string, string> = { golden: 'gold', turtle: 'turtle_scute' };
const SLOT_FILE: Record<string, [string, string]> = { head: ['humanoid', 'layer_1'], chest: ['humanoid', 'layer_1'], legs: ['humanoid_leggings', 'layer_2'], feet: ['humanoid', 'layer_1'] };
const spaced = (s: string, path: string) => { const k = s.indexOf(':'), n = k < 0 ? 'minecraft' : s.slice(0, k); return `${n === 'minecraft' ? '' : `${n}:`}${path}${s.slice(k + 1)}`; };

/** Bilder, die das Spiel für diese Ausrüstung in diesem Ordner nennt, z. B. „horse_body“. */
export async function assetLayers(env: Env, asset: string, folder: string, dye?: `#${string}`): Promise<PixelImage[]> {
  const i = asset.indexOf(':'), ns = i < 0 ? 'minecraft' : asset.slice(0, i), name = asset.slice(i + 1), out: PixelImage[] = [];
  const [info] = [...(await env.json(`${ns}/equipment/${name}.json`)), ...(await env.json(`${ns}/models/equipment/${name}.json`))] as { layers?: Record<string, { texture?: string; dyeable?: { color_when_undyed?: number } }[]> }[];
  const layers = info?.layers?.[folder];
  for (const l of Array.isArray(layers) ? layers : []) {
    const plain = l.dyeable?.color_when_undyed;
    if (l.dyeable && !dye && plain === undefined) continue;
    const image = await env.face({ tex: spaced(String(l.texture), `entity/equipment/${folder}/`), ...(l.dyeable && { tint: dye ?? hex(plain!) }) });
    if (image) out.push(image);
  }
  return out;
}
/** Bilder einer getragenen Rüstung, null = das Item ist keine. */
export async function armorLayers(env: Env, item: Item, slot: 'head' | 'chest' | 'legs' | 'feet', baby = false): Promise<PixelImage[] | null> {
  const made = item.id.replace(/^.*:/, '').match(/^(\w+?)_(helmet|chestplate|leggings|boots)$/)?.[1];
  if (!item.asset && !made) return null;
  const asset = item.asset ?? MADE_OF[made!] ?? made!, name = asset.slice(asset.indexOf(':') + 1), [usual, old] = SLOT_FILE[slot], dye = item.color !== undefined ? hex(item.color) : undefined;
  let folder = baby ? 'humanoid_baby' : usual, out = await assetLayers(env, asset, folder, dye);
  if (baby && !out.length) out = await assetLayers(env, asset, (folder = usual), dye);
  if (!out.length) {
    const file = made === 'turtle' ? 'turtle' : name, leather = name === 'leather';
    for (const [tex, tint] of [[`models/armor/${file}_${old}`, leather ? dye ?? ('#a06540' as const) : undefined], ...(leather ? [[`models/armor/${file}_${old}_overlay`, undefined] as const] : [])] as const) { const image = env.has(tex) ? await env.face({ tex, ...(tint && { tint }) }) : null; if (image) out.push(image); }
  }
  if (item.trim && out.length) {
    const [stuff, pattern] = item.trim, find = async (names: string[]) => { const t = names.find(env.has); return t ? env.face({ tex: t }) : null; }, same = stuff === name;
    const [mask, keys, colors] = await Promise.all([find([`trims/entity/${folder}/${pattern}`, `trims/models/armor/${pattern}${slot === 'legs' ? '_leggings' : ''}`]), find(KEY_TEXTURES), find([...(same ? paletteTextures(`${stuff}_darker`) : []), ...paletteTextures(stuff)])]);
    if (mask && keys && colors) out.push(paintTrim(mask, readPalette(keys), readPalette(colors)));
  }
  return out.length ? out : null;
}
