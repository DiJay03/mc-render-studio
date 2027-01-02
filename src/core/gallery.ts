import { statesOf, stemOf } from './itemStates';
import type { Tint } from './packBlocks';

/** Auswahl aus einem Texturepack: ein Eintrag je Gegenstand, Pflanze, Block oder Partikel. */
export type Shelf = 'item' | 'plant' | 'block' | 'particle';
export const SHELVES: Record<Shelf, string> = { item: 'Items', plant: 'Pflanzen', block: 'Blöcke', particle: 'Partikel' };
export interface GalleryEntry {
  id: string; label: string; shelf: Shelf;
  /** Bilder: bei Pflanzen von oben nach unten, bei Partikeln nacheinander. */
  textures: string[];
  tint?: Tint;
  stretch?: boolean; hangs?: boolean;
}

const WORDS: Record<string, string> = Object.fromEntries(`acacia Akazien,activator Aktivierungs,allium Sternlauch,amethyst Amethyst,ancient Antik,andesite Andesit,anvil Amboss,apple Apfel,armor Rüstung,arrow Pfeil,ash Asche,axe Axt,azalea Azaleen,azure Porzellan,baked Ofen,ball Ball,bamboo Bambus,banner Banner,barrel Fass,barrier Barriere,basalt Basalt,bars Gitter,beacon Leuchtfeuer,bed Bett,bedrock Grundgestein,bee Bienen,beef Rindfleisch,beehive Bienenstock,beetroot Rote-Bete,beetroots Rote-Bete,bell Glocke,berries Beeren,berry Beeren,big Großer,birch Birken,black Schwarz,blackstone Schwarzstein,blast Schmelz,blaze Lohen,block Block,blue Blau,bluet Sternchen,boat Boot,bone Knochen,book Buch,bookshelf Bücherregal,boots Stiefel,bottle Flasche,bow Bogen,bowl Schüssel,brain Hirn,bread Brot,brewing Brau,brick Ziegel,bricks Ziegel,brown Braun,brush Pinsel,bubble Blasen,bucket Eimer,bulb Lampe,bundle Bündel,bush Busch,cactus Kaktus,cake Kuchen,calcite Kalzit,campfire Lagerfeuer,candle Kerze,carrot Karotten,carrots Karotten,cartography Kartentisch,cauldron Kessel,cave Höhlen,chain Ketten,chainmail Ketten,charcoal Holzkohle,cherry Kirsch,chest Truhe,chestplate Brustplatte,chicken Hühnchen,chiseled Gemeißelt,chorus Chorus,clay Ton,clock Uhr,closed Geschlossen,coal Kohle,coarse Grob,cobbled Bruch,cobblestone Bruchstein,cobweb Spinnennetz,cocoa Kakao,cod Kabeljau,comparator Komparator,compass Kompass,composter Komposter,concrete Beton,cookie Keks,cooked Gebraten,copper Kupfer,coral Korallen,cornflower Kornblume,cracked Rissig,crafting Herstellen,creeper Creeper,crimson Karmesin,critical Kritischer,crossbow Armbrust,crystal Kristall,crystals Kristalle,cut Geschnitten,cyan Türkis,daisy Margerite,dandelion Löwenzahn,dark Dunkel,dead Tot,debris Schutt,deepslate Tiefenschiefer,detector Detektor,diamond Diamant,diorite Diorit,dirt Erde,disc Schallplatte,door Tür,dragon Drachen,dried Getrocknet,drip Tropfen,dripleaf Tropfblatt,dripstone Tropfstein,dust Staub,dye Farbstoff,echo Echo,egg Ei,elytra Elytren,emerald Smaragd,empty Leer,enchanted Verzaubert,enchanting Zauber,end End,ender Ender,explosion Explosion,exposed Angelaufen,eye Auge,eyeblossom Augenblüte,fan Fächer,farmland Ackerboden,feather Feder,fence Zaun,fermented Fermentiert,fern Farn,fire Feuer,firefly Glühwürmchen,firework Feuerwerk,fish Fisch,fishing Angel,flame Flamme,fletching Bogner,flint Feuerstein,flower Blumen,flowering Blühend,flowers Blumen,foot Fuß,frame Rahmen,froglight Froschlicht,front Vorne,fruit Frucht,fungus Pilz,furnace Ofen,gate Tor,ghast Ghast,gilded Golddurchzogen,glass Glas,glazed Glasiert,glint Glitzern,glow Leucht,glowstone Glowstone,goat Ziegen,gold Gold,golden Gold,granite Granit,grass Gras,gravel Kies,gray Grau,green Grün,grindstone Schleifstein,gunpowder Schwarzpulver,hanging Hängend,hay Heu,head Kopf,heart Herz,heavy Schwer,helmet Helm,hit Treffer,hoe Hacke,honey Honig,honeycomb Honigwaben,hopper Trichter,horn Horn,horse Pferde,ice Eis,ink Tinten,iron Eisen,item Item,jack Kürbis,jungle Tropen,kelp Seetang,key Schlüssel,ladder Leiter,lantern Laterne,lapis Lapislazuli,large Groß,lava Lava,lazuli Lazuli,lead Leine,leaf Blatt,leather Leder,leaves Laub,leggings Beinschutz,lever Hebel,lichen Flechten,light Hell,lightning Blitz,lilac Flieder,lily Lilie,lime Hellgrün,lodestone Leitstein,log Stamm,loom Webstuhl,mace Streitkolben,magenta Magenta,magma Magma,mangrove Mangroven,map Karte,melon Melonen,membrane Haut,milk Milch,minecart Lore,moss Moos,mossy Bemoost,mud Schlamm,mushroom Pilz,music Musik,mutton Hammelfleisch,mycelium Myzel,name Namens,nautilus Nautilus,nether Nether,netherite Netherit,netherrack Netherrack,note Noten,nugget Klumpen,nylium Nezel,oak Eichen,observer Beobachter,obsidian Obsidian,on An,open Offen,orange Orange,orchid Orchidee,ore Erz,oxeye Margerite,oxidized Oxidiert,packed Pack,pad Blatt,painting Gemälde,pale Blass,paper Papier,peony Pfingstrose,petals Blütenblätter,phantom Phantom,pickaxe Spitzhacke,pie Kuchen,pink Rosa,piston Kolben,pitcher Kannen,planks Bretter,plant Pflanze,podzol Podsol,pointed Spitz,polished Poliert,poppy Mohn,porkchop Schweinefleisch,portal Portal,potato Kartoffel,potatoes Kartoffeln,potion Trank,potted Topf,powder Pulver,prismarine Prismarin,propagule Keimling,pufferfish Kugelfisch,pumpkin Kürbis,purple Violett,purpur Purpur,quartz Quarz,rabbit Kaninchen,rail Schiene,raw Roh,red Rot,redstone Redstone,reinforced Verstärkt,respawn Seelen,resin Harz,rocket Rakete,rod Stab,roots Wurzeln,rose Rose,rotten Verrottet,saddle Sattel,salmon Lachs,sand Sand,sandstone Sandstein,sapling Setzling,scaffolding Gerüst,scute Hornschild,sculk Sculk,sea See,seagrass Seegras,seeds Samen,shard Scherbe,shears Schere,shell Panzer,shield Schild,short Kurz,shovel Schaufel,shroomlight Pilzlicht,shulker Shulker,sign Schild,skull Schädel,slime Schleim,small Klein,smithing Schmiede,smoke Rauch,smoker Räucherofen,smooth Glatt,snow Schnee,snowball Schneeball,soul Seelen,spark Funken,spawner Spawner,spear Speer,spectral Spektral,spider Spinnen,splash Spritzer,sponge Schwamm,spore Sporen,spruce Fichten,spyglass Fernrohr,stained Gefärbt,star Stern,steak Steak,stem Stiel,stew Suppe,stick Stock,stone Stein,stonecutter Steinsäge,string Faden,stripped Entrindet,sugar Zucker,cane Rohr,sunflower Sonnenblume,suspicious Seltsam,sweet Süß,sword Schwert,table Tisch,tall Hoch,target Ziel,tear Träne,terracotta Keramik,tipped Getränkt,tnt TNT,torch Fackel,torchflower Fackellilie,totem Totem,trapdoor Falltür,trident Dreizack,trim Besatz,template Vorlage,pottery Keramik,sherd Scherbe,pattern Muster,breath Atem,village Dorf,desert Wüsten,desert Wüsten,pyramid Pyramiden,cow Kuh,creaking Knarrer,skeleton Skelett,zombie Zombie,villager Dorfbewohner,pig Schweine,sheep Schaf,wolf Wolf,cat Katzen,command Befehls,in in,hand der-Hand,bubble Blasen,pop Platzen,gust Böe,infested Befall,drips Tropfen,poplar Pappel,plume Fontäne,base Fuß,poof Wolke,geyser Geysir,poof Wolke,tripwire Stolperdraht,tropical Tropen,tube Orgel,tuff Tuff,tulip Tulpe,turtle Schildkröten,twisting Zwirbel,undying Unsterblichkeit,valley Maiglöckchen,vine Ranke,vines Ranken,void Leeren,wall Wand,wart Warzen,warped Wirr,water Wasser,weathered Verwittert,weeping Trauer,wet Nass,wheat Weizen,white Weiß,wild Wild,wildflowers Wildblumen,wind Wind,wither Wither,wooden Holz,wool Wolle,writable Beschreibbar,written Beschrieben,yellow Gelb,sweep Schwung,cluster Haufen,bud Knospe,ingot Barren,spawn Spawn,charge Ladung,rotated Gedreht,bush Busch,firework Feuerwerk,generic Punkte,glitter Glitzer,damage Schaden,angry Wütend,happy Fröhlich,sonic Schall,boom Knall,flash Lichtblitz,vibration Schwingung,shriek Schrei,effect Effekt,spell Zauber`.split(',').map((w) => { const i = w.indexOf(' '); return [w.slice(0, i), w.slice(i + 1)]; }));
/** Vor diesen Wörtern steht im Deutschen die Farbe oder Eigenschaft als eigenes Wort; sonst entsteht ein zusammengesetztes. */
const NAMES: Record<string, string> = { fishing_rod: 'Angel', fishing_rod_cast: 'Angel, ausgeworfen', bow: 'Bogen', shears: 'Schere', flint_and_steel: 'Feuerzeug', ender_pearl: 'Enderperle', ender_eye: 'Enderauge', totem_of_undying: 'Totem der Unsterblichkeit', short_grass: 'Gras', tall_grass: 'Hohes Gras', crafting_table: 'Werkbank' };
export function germanName(id: string): string {
  if (NAMES[id]) return NAMES[id];
  const parts = id.split('_').filter((w) => !/^(of|the|a|o|on)$/.test(w)).map((w) => WORDS[w] ?? (/^\d+$/.test(w) ? w : w[0]?.toUpperCase() + w.slice(1)));
  return parts.reduce((out, w) => (!out ? w : /^\d/.test(w) ? `${out} ${w}` : `${out}-${w}`), '');
}

const PLANT = /(sapling|_tulip|bluet|orchid|allium|dandelion|poppy|daisy|cornflower|lily_of_the_valley|wither_rose|torchflower|sunflower|lilac|rose_bush|peony|pitcher|fern|grass$|_grass_|bush|_roots$|_sprouts|fungus|mushroom$|vine|kelp|seagrass|sugar_cane|bamboo|wheat|carrots|potatoes|beetroots|nether_wart|_stem$|cobweb|coral(_fan)?$|spore_blossom|dripleaf|petals|wildflowers|leaf_litter|eyeblossom|flowers|pointed_dripstone|amethyst_(cluster|bud)|_amethyst_bud|pickle|cocoa|lily_pad|hanging_moss|propagule|moss_carpet|azalea|chorus_(plant|flower)|fire_0|glow_lichen|sculk_vein|cactus_flower|firefly_bush|dry_grass|sweet_berry)/;
const NOT_PLANT = /(block|_log|crimson_stem|warped_stem|potted|_inside|item|_pot$|(podzol|grass_block|mycelium|dirt_path)|leaves|_side\d?$|_plant_|stem_top|bamboo_(planks|door|trapdoor|fence|mosaic|large|small|single|stalk)|_planks|saddle|dripleaf_(side|stem|tip)|_front$|_back$|_overlay)/;
const HANGS = /^(weeping_vines|cave_vines|vine|hanging_roots|spore_blossom|pale_hanging_moss)/;
/** Spitze und Körper, die zusammen eine beliebig lange Pflanze ergeben. */
const LONG: Record<string, [string, string]> = { twisting_vines: ['twisting_vines', 'twisting_vines_plant'], weeping_vines: ['weeping_vines_plant', 'weeping_vines'], cave_vines: ['cave_vines_plant', 'cave_vines'], cave_vines_lit: ['cave_vines_plant_lit', 'cave_vines_lit'], kelp: ['kelp', 'kelp_plant'], pale_hanging_moss: ['pale_hanging_moss', 'pale_hanging_moss_tip'] };
const SKIP_ITEM = /(_overlay$|_\d\d$|^empty_(armor|slot)|_pulling_\d$|spawn_egg_|_markings$|^broken_|^spyglass_model$|_open_(back|front)$)/;
const tintFor = (n: string): Tint | undefined => (/^(short_grass|grass|tall_grass|fern|large_fern|bush|sugar_cane)/.test(n) ? 'grass' : /^vine$/.test(n) ? 'leaves' : /^lily_pad$/.test(n) ? '#208030' : /^(attached_)?(melon|pumpkin)_stem$/.test(n) ? '#6fae2c' : undefined);

/** Der Block, zu dem ein Seiten- oder Wachstumsbild gehört. */
const blockOf = (n: string) => n.replace(/_(side|top|bottom|front|back|end)(_on|_open|_overlay)?$|_stage_?\d+$/, '') || n;

export function galleryOf(textures: Iterable<string>): GalleryEntry[] {
  const all = new Set(textures), out: GalleryEntry[] = [];
  const add = (shelf: Shelf, id: string, list: string[], more: Partial<GalleryEntry> = {}) => out.push({ id: `${shelf}/${id}`, label: germanName(id), shelf, textures: list, ...more });
  const groups = new Map<string, [number, string][]>();
  const blocks = new Map<string, string[]>();
  const usedInLong = new Set(Object.values(LONG).flat());
  for (const [id, [top, bottom]] of Object.entries(LONG)) if (all.has(`block/${top}`) && all.has(`block/${bottom}`)) add('plant', id, [`block/${top}`, `block/${bottom}`], { stretch: true, hangs: HANGS.test(id) });
  for (const t of all) {
    const [folder, n, deeper] = t.split('/');
    if (deeper) continue;
    if (folder === 'item') {
      // Gespannte Bögen, Uhrstellungen und Ähnliches sind Zustände eines Gegenstands und stehen nicht einzeln in der Auswahl.
      const stem = stemOf(n), states = stem === n ? [] : statesOf(stem, (x) => all.has(x));
      if (states.some((s) => s.textures.includes(t))) { if (states[0].textures[0] === t) add('item', stem, [t]); } else if (!SKIP_ITEM.test(n)) add('item', n, [t]);
    }
    else if (folder === 'particle') {
      const [, base, number] = n.match(/^(.*?)_?(\d+)$/) ?? [null, n, '0'];
      if (/^sga_/.test(n)) (groups.get('enchanting') ?? groups.set('enchanting', []).get('enchanting')!).push([n.charCodeAt(4), t]);
      else (groups.get(base!) ?? groups.set(base!, []).get(base!)!).push([Number(number), t]);
    } else if (folder === 'block') {
      if (PLANT.test(n) && !NOT_PLANT.test(n)) {
        if (n.endsWith('_bottom') && all.has(`block/${n.slice(0, -7)}_top`)) continue;
        const low = n.endsWith('_top') ? `block/${n.slice(0, -4)}_bottom` : '';
        if (usedInLong.has(n)) continue;
        if (low && all.has(low)) add('plant', n.slice(0, -4), [n === 'sunflower_top' && all.has('block/sunflower_front') ? 'block/sunflower_front' : t, low], { tint: tintFor(n.slice(0, -4)) });
        else add('plant', n, [t], { tint: tintFor(n), stretch: /^(sugar_cane|vine)$/.test(n) || undefined, hangs: HANGS.test(n) || undefined });
      }
      // Fackeln, Laternen und Ähnliches trägt man auch in der Hand.
      if (/torch$/.test(n) && !all.has(`item/${n}`)) add('item', n, [t]);
      const base = blockOf(n);
      (blocks.get(base) ?? blocks.set(base, []).get(base)!).push(n);
    }
  }
  // Ein Eintrag je Block, gezeigt wird seine Vorderseite.
  for (const [base, list] of blocks) {
    const face = [`${base}_front`, `${base}_side`, base].find((n) => list.includes(n)) ?? list.sort().at(-1)!;
    add('block', base, [`block/${face}`], { tint: tintFor(base) });
  }
  for (const [base, list] of groups) add('particle', base, list.sort((a, b) => a[0] - b[0]).slice(0, 26).map((e) => e[1]));
  return out.sort((a, b) => a.label.localeCompare(b.label, 'de', { numeric: true }));
}
export const matches = (e: GalleryEntry, query: string) => query.toLowerCase().split(/[\s_-]+/).every((w) => e.label.toLowerCase().includes(w) || e.id.includes(w));
/** Bestes Bild für eine Effektart: die Namen aus EFFECTS, das erste vorhandene gilt. */
export function suggest(entries: GalleryEntry[], names: string | undefined): GalleryEntry | null {
  for (const n of names?.split(',') ?? []) {
    const base = n.startsWith('sga_') ? 'enchanting' : n;
    const e = entries.find((x) => x.id === `particle/${base}`) ?? entries.find((x) => x.id.startsWith(`particle/${base}`)) ?? entries.find((x) => x.shelf === 'particle' && x.id.includes(base));
    if (e) return e;
  }
  return null;
}
