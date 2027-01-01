import type { ClassFiles } from './mobModels';
import { readZip, unzip, type ZipEntry } from './zip';

/** Ein Minecraft-Texturepack (Java Edition). Texturen heißen wie im Spiel, z. B. „block/oak_planks“. */
export interface Pack {
  description: string;
  textures: Map<string, ZipEntry>;
  /** Blockstates, Modelle, Item-Beschreibungen, Schriften, Rüstungen und Biome aller Namensräume, z. B. „minecraft/models/block/stone.json“. */
  files: Map<string, ZipEntry>;
  /** Hat die Textur eine Beschreibung ihrer Animation? Dann zählt nur das erste Bild. */
  animated: Set<string>;
  read: (texture: string) => Promise<Uint8Array | null>;
  json: (path: string) => Promise<unknown>;
  /** Programmcode, nur in der Datei des Spiels selbst */
  code: ClassFiles | null;
}
type Json = Record<string, unknown>;
const isObj = (v: unknown): v is Json => typeof v === 'object' && v !== null && !Array.isArray(v);
/** Formatnummern stehen als Zahl oder als [Haupt, Neben] da. */
const major = (v: unknown): number | null => (typeof v === 'number' ? v : Array.isArray(v) && typeof v[0] === 'number' ? v[0] : null);
function rangeOf(o: Json): [number, number] | null {
  const f = o.formats ?? o.supported_formats;
  const low = major(o.min_format) ?? (isObj(f) ? major(f.min_inclusive) : major(f)), high = major(o.max_format) ?? (isObj(f) ? major(f.max_inclusive) : Array.isArray(f) ? major(f[1]) : major(f));
  return low === null ? null : [low, high ?? low];
}
/** Beschreibungen sind Text mit §-Farbcodes oder verschachtelte Textteile. */
const plain = (v: unknown): string => (typeof v === 'string' ? v.replace(/§./g, '') : Array.isArray(v) ? v.map(plain).join('') : isObj(v) ? plain(v.text ?? '') + plain(v.extra ?? '') : '');

export async function openPack(bytes: Uint8Array): Promise<Pack> {
  const files = readZip(bytes), names = [...files.keys()];
  if (names.some((n) => /(^|\/)textures\/blocks\//.test(n)) && !names.some((n) => /(^|\/)textures\/block\//.test(n)))
    throw new Error(names.some((n) => n.endsWith('manifest.json')) ? 'Das ist ein Pack für die Bedrock Edition. Gebraucht wird eins für die Java Edition.' : 'Das Pack ist für Minecraft 1.12 oder älter. Bitte eine neuere Fassung (ab 1.13) verwenden.');
  // Manche ZIPs enthalten den Pack-Ordner statt seines Inhalts.
  const inner = names.filter((n) => /(^|\/)assets\/minecraft\/textures\//.test(n)).map((n) => n.slice(0, n.search(/(^|\/)assets\/minecraft\/textures\//)).replace(/([^/])$/, '$1/')).sort((a, b) => a.length - b.length)[0];
  if (inner === undefined) throw new Error('Darin sind keine Minecraft-Texturen (der Ordner „assets/minecraft/textures“ fehlt).');
  const meta = files.get(`${inner}pack.mcmeta`);
  let info: Json = {};
  if (meta) try { info = JSON.parse(new TextDecoder().decode(await unzip(bytes, meta)).replace(/^\uFEFF/, '')) as Json; } catch { /* ohne Beschreibung geht es auch */ }
  const pack = isObj(info.pack) ? info.pack : {}, newest = Math.max(rangeOf(pack)?.[1] ?? 0, major(pack.pack_format) ?? 0);
  // Zusatzordner für bestimmte Spielversionen: Es gilt die neueste Version, die das Pack kennt.
  const overlays = isObj(info.overlays) && Array.isArray(info.overlays.entries) ? info.overlays.entries.filter(isObj) : [];
  const roots = [inner, ...overlays.filter((o) => { const r = rangeOf(o); return typeof o.directory === 'string' && r && newest >= r[0] && newest <= r[1]; }).map((o) => `${inner}${o.directory}/`)];
  const textures = new Map<string, ZipEntry>(), data = new Map<string, ZipEntry>(), animated = new Set<string>();
  // Farben der Biome und Rassen der Tiere stehen bei den Spieldaten, nicht bei den Texturen.
  for (const n of names) if (n.startsWith(`${inner}data/`) && /^[^/]+\/(worldgen\/biome|\w+_variant)\/.+\.json$/.test(n.slice(inner.length + 5))) data.set(n.slice(inner.length + 5), files.get(n)!);
  for (const root of roots) {
    const base = `${root}assets/minecraft/textures/`, assets = `${root}assets/`;
    for (const n of names) {
      if (!n.startsWith(assets)) continue;
      if (!n.startsWith(base)) {
        const [, space, kind, rest] = n.slice(assets.length).match(/^([^/]+)\/(blockstates|models|textures|items|equipment|font|lang)\/(.+)$/) ?? [];
        if (kind === 'textures') { if (rest.endsWith('.png')) textures.set(`${space}:${rest.slice(0, -4)}`, files.get(n)!); else if (rest.endsWith('.png.mcmeta')) animated.add(`${space}:${rest.slice(0, -11)}`); }
        else if (kind && rest.endsWith('.json')) data.set(n.slice(assets.length), files.get(n)!);
        continue;
      }
      if (n.endsWith('.png')) textures.set(n.slice(base.length, -4), files.get(n)!);
      else if (n.endsWith('.png.mcmeta')) animated.add(n.slice(base.length, -11));
    }
  }
  return {
    description: plain(pack.description).trim(), textures, files: data, animated,
    code: names.some((n) => n.endsWith('.class')) ? { names: names.filter((n) => n.endsWith('.class')), size: (n) => files.get(n)?.size ?? 0, read: async (n) => { const e = files.get(`${n}.class`); return e ? unzip(bytes, e) : null; } } : null,
    read: async (t) => { const e = textures.get(t); return e ? unzip(bytes, e) : null; },
    // Fehlerhafte Dateien zählen wie fehlende, dann gilt das Pack darunter.
    json: async (path) => { const e = data.get(path); try { return e ? JSON.parse(new TextDecoder().decode(await unzip(bytes, e)).replace(/^\uFEFF/, '')) as unknown : null; } catch { return null; } },
  };
}

/** Verweis auf ein Pack in Projekten: Prüfsumme und Name, damit ein fehlendes Pack benannt werden kann. */
export const packRef = (id: string, name: string) => `${id}|${name.replace(/\|/g, ' ').slice(0, 60)}`;
export const packIdOf = (ref: string) => ref.slice(0, ref.indexOf('|'));
export const packNameOf = (ref: string) => ref.slice(ref.indexOf('|') + 1);
/** Ausdrücklich ohne Texturepack, auch wenn ein Standard-Pack festgelegt ist */
export const NO_PACK = 'none';
export const isPackRef = (v: unknown): v is string => typeof v === 'string' && (v === NO_PACK || /^[0-9a-f]{16}\|.{1,60}$/.test(v));
