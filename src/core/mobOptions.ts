import type { Mob } from './mobs';
import type { Field, PropValue } from './nodes';

/** Was sich an einem Wesen einstellen lässt. Die Felder zeichnet dieselbe Oberfläche wie bei allen anderen Objekten. */
const opts = (labels: Record<string, string>) => Object.entries(labels).map(([value, label]) => ({ value, label }));
const COLORS: Record<string, string> = { white: 'Weiß', light_gray: 'Hellgrau', gray: 'Grau', black: 'Schwarz', brown: 'Braun', red: 'Rot', orange: 'Orange', yellow: 'Gelb', lime: 'Hellgrün', green: 'Grün', cyan: 'Türkis', light_blue: 'Hellblau', blue: 'Blau', purple: 'Violett', magenta: 'Magenta', pink: 'Rosa' };
const CODES = ['white', 'orange', 'magenta', 'light_blue', 'yellow', 'lime', 'pink', 'gray', 'light_gray', 'cyan', 'purple', 'blue', 'brown', 'green', 'red', 'black'];
const pick = (key: string, label: string, labels: Record<string, string>, showIf?: Field['showIf']): Field => ({ key, label, kind: 'choice', default: Object.keys(labels)[0], options: opts(labels), ...(showIf && { showIf }) });
const tick = (key: string, label: string, def = false): Field => ({ key, label, kind: 'bool', default: def });
const range = (key: string, label: string, def: number, min: number, max: number, step = 1, unit?: string): Field => ({ key, label, kind: 'number', default: def, min, max, step, unit });
const color = (key: string, label: string, def: string, showIf?: Field['showIf']): Field => ({ ...pick(key, label, COLORS, showIf), default: def }) as Field;
const LANDS = { temperate: 'Gemäßigt (Ebene, Wald)', warm: 'Warm (Wüste, Savanne, Dschungel)', cold: 'Kalt (Schnee, Taiga, Berge)' }, climate = pick('kind', 'Biom', LANDS), tame = (p: Record<string, PropValue>) => !!p.tame;
const biomes = pick('kind', 'Biom', { plains: 'Ebene', desert: 'Wüste', jungle: 'Dschungel', savanna: 'Savanne', snow: 'Schnee', swamp: 'Sumpf', taiga: 'Taiga' });
const job = pick('job', 'Beruf', { none: 'Arbeitslos', nitwit: 'Nichtsnutz', armorer: 'Rüstungsschmied', butcher: 'Fleischer', cartographer: 'Kartograf', cleric: 'Geistlicher', farmer: 'Bauer', fisherman: 'Fischer', fletcher: 'Pfeilmacher', leatherworker: 'Gerber', librarian: 'Bibliothekar', mason: 'Maurer', shepherd: 'Schäfer', toolsmith: 'Werkzeugschmied', weaponsmith: 'Waffenschmied' });
const level: Field = { ...pick('level', 'Stufe', { 1: 'Neuling (Stein)', 2: 'Lehrling (Eisen)', 3: 'Geselle (Gold)', 4: 'Experte (Smaragd)', 5: 'Meister (Diamant)' }), showIf: (p) => p.job !== 'none' && p.job !== 'nitwit' } as Field;
const llama = pick('kind', 'Farbe', { creamy: 'Creme', white: 'Weiß', brown: 'Braun', gray: 'Grau' }), chest = tick('chest', 'Trägt Kisten'), saddle = tick('saddle', 'Sattel'), sit = tick('sit', 'Sitzt'), sheared = tick('sheared', 'Geschoren');
const wool = (key: string, label: string): Field => ({ ...pick(key, label, { '': 'Keine', ...COLORS }) }) as Field;
const armorOf = (kind: 'horse' | 'nautilus') => pick('coat', 'Rüstung', { '': 'Keine', [`leather_${kind}_armor`]: 'Leder', [`copper_${kind}_armor`]: 'Kupfer', [`iron_${kind}_armor`]: 'Eisen', [`golden_${kind}_armor`]: 'Gold', [`diamond_${kind}_armor`]: 'Diamant', [`netherite_${kind}_armor`]: 'Netherit' });
const SETS = { '': 'Keine', leather: 'Leder', chainmail: 'Kettenhemd', copper: 'Kupfer', iron: 'Eisen', golden: 'Gold', diamond: 'Diamant', netherite: 'Netherit' };
const armor = (['head', 'chest', 'legs', 'feet'] as const).map((k, i) => pick(`armor.${k}`, ['Helm', 'Brustpanzer', 'Beinschutz', 'Stiefel'][i], SETS));
const PIECE: Record<string, string> = { head: 'helmet', chest: 'chestplate', legs: 'leggings', feet: 'boots' };

const OPTIONS: Record<string, Field[]> = {
  cow: [climate], pig: [climate, saddle], chicken: [climate], frog: [climate], zombie_nautilus: [pick('kind', 'Biom', { temperate: 'Gemäßigt (normal)', warm: 'Warm (mit Korallen)' }), saddle, armorOf('nautilus')], nautilus: [saddle, armorOf('nautilus')],
  sheep: [color('color', 'Wolle', 'white'), sheared], bogged: [sheared, ...armor],
  wolf: [pick('kind', 'Rasse', { pale: 'Blass (Taiga)', woods: 'Waldwolf (Wald)', ashen: 'Aschgrau (verschneite Taiga)', black: 'Schwarz (Kiefern-Urtaiga)', chestnut: 'Kastanie (Fichten-Urtaiga)', rusty: 'Rostrot (lichter Dschungel)', snowy: 'Schneeweiß (Hain)', spotted: 'Gefleckt (Savannenhochebene)', striped: 'Gestreift (bewaldete Tafelberge)' }), sit, tick('tame', 'Zahm'), color('color', 'Halsband', 'red', tame), { ...tick('angry', 'Wütend'), showIf: (p) => !p.tame }, pick('coat', 'Rüstung', { '': 'Keine', wolf_armor: 'Wolfsrüstung' })],
  cat: [pick('kind', 'Rasse', { tabby: 'Getigert', black: 'Smoking', all_black: 'Schwarz', red: 'Rot', siamese: 'Siam', british_shorthair: 'Britisch Kurzhaar', calico: 'Glückskatze', persian: 'Perser', ragdoll: 'Ragdoll', white: 'Weiß', jellie: 'Jellie' }), sit, tick('tame', 'Zahm'), color('color', 'Halsband', 'red', tame)],
  axolotl: [pick('kind', 'Farbe', { lucy: 'Rosa', wild: 'Braun', gold: 'Gold', cyan: 'Türkis', blue: 'Blau (selten)' })], parrot: [pick('kind', 'Farbe', { red_blue: 'Rot', blue: 'Blau', green: 'Grün', yellow_blue: 'Türkis', grey: 'Grau' }), sit],
  llama: [llama, chest, wool('carpet', 'Teppich')], trader_llama: [llama, chest], donkey: [chest, saddle], mule: [chest, saddle],
  horse: [pick('kind', 'Farbe', { brown: 'Braun', white: 'Weiß', creamy: 'Creme', chestnut: 'Kastanie', black: 'Schwarz', gray: 'Grau', darkbrown: 'Dunkelbraun' }), pick('marks', 'Abzeichen', { '': 'Keine', white: 'Strümpfe und Blesse', whitefield: 'Große Flecken', whitedots: 'Weiße Punkte', blackdots: 'Schwarze Punkte' }), saddle, armorOf('horse')],
  skeleton_horse: [saddle], zombie_horse: [saddle, armorOf('horse')], camel: [sit, saddle], camel_husk: [sit, saddle], strider: [tick('cold', 'Friert (nicht in Lava)'), saddle], creeper: [tick('charged', 'Geladen (Blitz)')], wither: [tick('shield', 'Schutzschild')], creaking: [tick('awake', 'Augen leuchten')], happy_ghast: [wool('harness', 'Geschirr')],
  rabbit: [pick('kind', 'Fell', { brown: 'Braun', white: 'Weiß (Schneebiome)', black: 'Schwarz', white_splotched: 'Schwarz-weiß', gold: 'Gold (Wüste)', salt: 'Salz und Pfeffer', caerbannog: 'Killerkaninchen', toast: 'Toast' })],
  fox: [pick('kind', 'Fell', { '': 'Rot (Taiga)', snow: 'Weiß (Schneebiome)' }), sit, tick('sleep', 'Schläft')], mooshroom: [pick('kind', 'Farbe', { red: 'Rot', brown: 'Braun' })],
  panda: [pick('kind', 'Wesen', { normal: 'Normal', brown: 'Braun', lazy: 'Faul', worried: 'Ängstlich', playful: 'Verspielt', weak: 'Schwach', aggressive: 'Aggressiv' })],
  tropical_fish: [pick('fish.shape', 'Muster', Object.fromEntries(['Kob', 'Sonnenstreif', 'Schnüffler', 'Flitzer', 'Salzling', 'Fleckling', 'Flosser', 'Streifling', 'Glitzerling', 'Blockfisch', 'Betty', 'Lehmfisch'].map((n, i) => [String(i), n]))), color('fish.base', 'Körper', 'orange'), color('fish.over', 'Musterfarbe', 'white')],
  villager: [biomes, job, level], zombie_villager: [biomes, job, level, ...armor], shulker: [pick('color', 'Farbe', { '': 'Natur', ...COLORS }), range('peek', 'Geöffnet', 0, 0, 1, 0.01)],
  slime: [range('size', 'Größe', 2, 1, 8)], magma_cube: [range('size', 'Größe', 2, 1, 8)], sulfur_cube: [range('size', 'Größe', 2, 1, 8)], phantom: [range('size', 'Größe', 0, 0, 20)], pufferfish: [pick('size', 'Aufgebläht', { 2: 'Ganz', 1: 'Halb', 0: 'Gar nicht' })],
  salmon: [pick('kind', 'Größe', { medium: 'Mittel', small: 'Klein', large: 'Groß' })], bee: [tick('nectar', 'Hat Nektar'), tick('angry', 'Wütend'), tick('stung', 'Ohne Stachel')],
  goat: [tick('left', 'Linkes Horn', true), tick('right', 'Rechtes Horn', true)], snow_golem: [tick('pumpkin', 'Kürbis', true)], iron_golem: [pick('health', 'Risse', { 100: 'Keine', 70: 'Wenige', 45: 'Mittel', 20: 'Viele' })], copper_golem: [pick('kind', 'Kupfer', { '': 'Neu', exposed: 'Angelaufen', weathered: 'Verwittert', oxidized: 'Oxidiert' })],
  armadillo: [tick('hide', 'Eingerollt')], bat: [tick('rest', 'Hängt')], turtle: [tick('egg', 'Trägt Eier')], end_crystal: [tick('base', 'Sockel', true)], cushion: [color('color', 'Farbe', 'red')],
  enderman: [pick('block', 'Trägt', { '': 'Nichts', grass_block: 'Grasblock', dirt: 'Erde', sand: 'Sand', pumpkin: 'Kürbis', melon: 'Melone', tnt: 'TNT', cactus: 'Kaktus', red_mushroom: 'Pilz', poppy: 'Mohn' })],
  boat: [pick('wood', 'Holz', { oak: 'Eiche', spruce: 'Fichte', birch: 'Birke', jungle: 'Tropenholz', acacia: 'Akazie', dark_oak: 'Schwarzeiche', mangrove: 'Mangrove', cherry: 'Kirsche', pale_oak: 'Blasseiche', poplar: 'Pappel', bamboo: 'Bambusfloß' }), tick('chest', 'Mit Kiste')],
};
for (const id of ['zombie', 'husk', 'drowned', 'frostbite', 'skeleton', 'stray', 'parched', 'wither_skeleton', 'piglin', 'piglin_brute', 'zombified_piglin']) OPTIONS[id] = armor;
const YOUNG = new Set('cow pig chicken sheep wolf cat horse donkey mule camel llama trader_llama goat rabbit fox panda polar_bear mooshroom ocelot bee armadillo sniffer axolotl dolphin turtle squid glow_squid nautilus villager zombie drowned frostbite husk zombie_villager skeleton_horse zombie_horse piglin zombified_piglin hoglin zoglin strider happy_ghast'.split(' '));
const STILL = /^(boat|.*minecart|end_crystal|tnt|trident|arrow|spectral_arrow|leash_knot|cushion|evoker_fangs)$/;
/** Felder für das Aussehen. */
export const looksOf = (id: string): Field[] => [...(YOUNG.has(id) ? [tick('baby', 'Jungtier')] : []), ...(OPTIONS[id] ?? [])];
/** Felder für die Bewegung. `named` = die Datei verrät, wie sich das Tier bewegt (ab Minecraft 26). */
export const movesOf = (id: string, named: boolean): Field[] => (STILL.test(id) ? [] : [range('walk', 'Gehen', 0, 0, 1, 0.01), { ...range('step', 'Schritt', 0, 0, 20, 0.05), showIf: (p: Record<string, PropValue>) => (p.walk as number) > 0 } as Field, ...(named ? [range('time', 'Zeitpunkt', 1, 1, 200, 0.5)] : [])]);

const text = (i: { id: string } | undefined) => i?.id.replace(/^minecraft:/, '') ?? '';
export function getOption(m: Mob, f: Field): PropValue {
  const v = m.v ?? {}, code = Number(v.code ?? 0), [a, b] = f.key.split('.');
  const raw = ((): PropValue | undefined => {
    if (f.key === 'baby') return !!m.baby;
    if (f.key === 'saddle') return !!m.wear?.saddle;
    if (f.key === 'coat') return text(m.wear?.coat);
    if (f.key === 'carpet' || f.key === 'harness') return text(m.wear?.coat).replace(/_(carpet|harness)$/, '');
    if (f.key === 'block') return m.block ?? '';
    if (a === 'armor') return text(m.wear?.[b as 'head']).replace(/_[a-z]+$/, '');
    if (b === 'shape') return String((code & 255) * 6 + ((code >> 8) & 255));
    if (a === 'fish') return CODES[(code >> (b === 'base' ? 16 : 24)) & 255] ?? 'white';
    return f.kind === 'bool' ? (v[f.key] === undefined ? undefined : !!v[f.key]) : f.kind === 'choice' && v[f.key] !== undefined ? String(v[f.key]) : v[f.key];
  })();
  return raw === undefined || (f.kind === 'choice' && !f.options.some((o) => o.value === raw)) ? f.default : raw;
}
export function setOption(m: Mob, f: Field, value: PropValue): Mob {
  const v = { ...m.v }, wear = { ...m.wear }, [a, b] = f.key.split('.'), put = (slot: keyof typeof wear, id: string) => { if (id) wear[slot] = { id }; else delete wear[slot]; }, out: Mob = { ...m };
  if (f.key === 'baby') { if (value) out.baby = true; else delete out.baby; }
  else if (f.key === 'saddle') put('saddle', value ? 'saddle' : '');
  else if (f.key === 'coat') put('coat', String(value));
  else if (f.key === 'carpet' || f.key === 'harness') put('coat', value ? `${value}_${f.key}` : '');
  else if (f.key === 'block') { if (value) out.block = String(value); else delete out.block; }
  else if (a === 'armor') put(b as 'head', value ? `${value}_${PIECE[b]}` : '');
  else if (a === 'fish') {
    const code = Number(v.code ?? 0), n = Number(value), at = { shape: 0, base: 16, over: 24 }[b]!;
    v.code = b === 'shape' ? (code & ~0xffff) | (n >= 6 ? 1 : 0) | (n % 6 << 8) : (code & ~(255 << at)) | (CODES.indexOf(String(value)) << at);
  } else v[f.key] = typeof value === 'boolean' ? Number(value) : value;
  delete out.v; delete out.wear;
  return { ...out, ...(Object.keys(v).length && { v }), ...(Object.keys(wear).length && { wear }) };
}
/** So kommt ein Wesen in die Szene. */
export function newMob(id: string): Mob {
  let m: Mob = { kind: 'mob', at: [0, 0, 0], id, /* Drachen laufen im Spiel rückwärts */ yaw: id === 'ender_dragon' ? 180 : 0 };
  for (const f of looksOf(id)) if (f.default !== false && f.default !== '') m = setOption(m, f, f.default);
  return m;
}
export const valuesOf = (m: Mob, fields: Field[]): Record<string, PropValue> => Object.fromEntries(fields.map((f) => [f.key, getOption(m, f)]));

/** Das Feld, nach dem sich die Arten eines Wesens unterscheiden: Biom, Rasse, Farbe, Holz … */
export const kindsOf = (id: string): Extract<Field, { kind: 'choice' }> | undefined => looksOf(id).find((f): f is Extract<Field, { kind: 'choice' }> => f.kind === 'choice' && /^(kind|wood|color|fish\.shape|size|health|block)$/.test(f.key) && f.options.length > 1);
export const canBeYoung = (id: string) => YOUNG.has(id);
