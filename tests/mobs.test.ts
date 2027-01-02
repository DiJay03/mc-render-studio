import { describe, expect, it } from 'vitest';
import classes from './fixtures/java/mini.json';
import { JList, Machine } from '../src/core/jvm';
import { findPart, follow, layerPanels, type Layer, type MobModels, type Part } from '../src/core/mobModels';
import { restPose } from '../src/core/mobRest';
import type { Mob } from '../src/core/mobs';
import { ModelBook } from '../src/core/models';
import type { NbtObject } from '../src/core/nbt';
import { blankImage, type PixelImage } from '../src/core/pixels';
import { Pose, type Env, type Panel } from '../src/core/shapes';
import { drawThing, readEntity, readThings, skinsOf } from '../src/core/things';

/* Eigenes kleines Java-Programm: fixtures/java/Mini.java, übersetzt mit „javac --release 17“ */
const bytes = (name: string) => { const c = (classes as Record<string, string>)[name]; return c ? Uint8Array.from(atob(c), (b) => b.charCodeAt(0)) : null; };
const mini = () => new Machine(async (name) => bytes(name));
const run = (name: string, desc: string, ...args: (number | string)[]) => mini().call('Mini', name, desc, args);

describe('Java lesen', () => {
  it('rechnet Schleifen, Sprünge und Objekte', async () => {
    expect(await run('loop', '(I)I', 10)).toBe(37);
    expect(await run('shape', '()F')).toBe(2.25);
    expect(await run('object', '()I')).toBe(9);
    expect([await run('choose', '(Ljava/lang/String;)I', 'kuh'), await run('choose', '(Ljava/lang/String;)I', 'x')]).toEqual([7, -1]);
  });
  it('kennt Aufzählungen, Listen und Funktionen', async () => {
    expect(String(await run('text', '(F)Ljava/lang/String;', 0.5))).toBe('korn#8/0.5');
    expect(await run('streams', '()I')).toBe(35);
    expect((await run('names', '()Ljava/util/List;') as JList).a).toEqual(['huhn2', 'kuh3']);
    expect(Array.from(await run('grid', '()[I') as never)).toEqual([2, 7, 2, 2]);
    expect(Array.from(await run('filled', '()[Ljava/lang/String;') as never)).toEqual(['t0', 't1', 't2']);
  });
  it('bricht endlose Programme ab und kommt nicht an den Rechner heran', async () => {
    await expect(run('endless', '()V')).rejects.toThrow();
    const m = mini(), home = await m.call('Mini', 'secret', '()Ljava/lang/String;', []);
    expect(typeof home).not.toBe('string'); expect(m.missing.has('java/lang/System.getProperty')).toBe(true);
  }, 60000);
});

const filled = (w: number, h: number) => { const i = blankImage(w, h); i.data.fill(255); return i; };
const part = (more: Partial<Part> = {}): Part => ({ at: [0, 0, 0], rot: [0, 0, 0], scale: [1, 1, 1], cubes: [], kids: {}, ...more });
const cube = (at: number[], size: number[]) => ({ at, size, grow: [0, 0, 0], uv: [0, 0], per: [1, 1], mirror: false });
const beast: Layer = { w: 64, h: 32, root: part({ kids: { body: part({ at: [0, 12, 0], cubes: [cube([-4, 0, -8], [8, 12, 16])] }), head: part({ at: [0, 12, -8], cubes: [cube([-2, -4, -4], [4, 4, 4])] }) } }) };
const bounds = (list: Panel[]) => [0, 1, 2].map((i) => { const v = list.flatMap((q) => [0, 3, 6, 9].map((k) => q.p[k + i])); return [Math.min(...v), Math.max(...v)].map((n) => +n.toFixed(2)); });

describe('Formen', () => {
  it('macht aus jedem Quader sechs Flächen und folgt der Haltung', () => {
    expect(layerPanels(beast, filled(64, 32), new Pose())).toHaveLength(12);
    expect(layerPanels(beast, filled(64, 32), new Pose(), { only: /^head$/ })).toHaveLength(6);
    const posed = part({ kids: { ...beast.root.kids, head: { ...beast.root.kids.head, at: [0, 20, -8], rot: [1, 0, 0] } } }), worn = follow(beast.root, beast.root, posed);
    expect(findPart(worn, 'head')!.part).toMatchObject({ at: [0, 20, -8], rot: [1, 0, 0] }); expect(findPart(worn, 'schwanz')).toBeNull();
  });
  it('stellt ältere Versionen passend hin', () => {
    const wolf = part({ kids: { body: part({ at: [0, 14, 2], rot: [1.57, 0, 0] }) } }), dragon = part({ kids: { neck: part({ cubes: [cube([0, 0, 0], [1, 1, 1])] }) } });
    restPose('wolf', wolf, { sit: 1 }, false); expect(wolf.kids.body.at).toEqual([0, 18, 0]);
    restPose('ender_dragon', dragon, {}, false); expect(Object.keys(dragon.kids)).toHaveLength(17); expect(dragon.kids.tail11.at[2]).toBeGreaterThan(160);
  });
});

const read = (d: object) => readEntity(d as NbtObject, [0, 0, 0]) as Mob | null;
describe('Tiere aus der Karte', () => {
  it('liest Farbe, Alter und Ausrüstung in alter und neuer Schreibweise', () => {
    expect(read({ id: 'minecraft:sheep', Color: 14, Sheared: 1, Age: -500, Rotation: [90, 0] })).toMatchObject({ kind: 'mob', id: 'sheep', yaw: 90, baby: true, v: { color: 'red', sheared: 1 } });
    expect(read({ id: 'minecraft:cow', variant: 'minecraft:cold' })).toMatchObject({ v: { kind: 'cold' } });
    expect(read({ id: 'minecraft:horse', Variant: 1027 })).toMatchObject({ v: { kind: 'brown', marks: 'blackdots' } });
    expect(read({ id: 'minecraft:villager', VillagerData: { profession: 'minecraft:farmer', type: 'minecraft:snow', level: 3 } })).toMatchObject({ v: { job: 'farmer', kind: 'snow', level: 3 } });
    for (const d of [{ HandItems: [{ id: 'minecraft:iron_sword', Count: 1 }, {}] }, { equipment: { mainhand: { id: 'minecraft:iron_sword', count: 1 } } }]) expect(read({ id: 'zombie', ...d })!.wear!.main!.id).toMatch(/iron_sword$/);
    for (const d of [{ SaddleItem: { id: 'minecraft:saddle', Count: 1 } }, { equipment: { saddle: { id: 'minecraft:saddle', count: 1 } } }, { Saddle: 1 }]) expect(read({ id: 'pig', ...d })!.wear!.saddle!.id).toMatch(/saddle$/);
    expect(read({ id: 'wolf', Owner: 'x', Sitting: 1, attributes: [{ id: 'minecraft:scale', base: 2 }] })).toMatchObject({ scale: 2, v: { tame: 1, color: 'red', sit: 1 } });
  });
  it('kennt alte Namen und Boote', () => {
    expect([{ id: 'PigZombie' }, { id: 'LavaSlime' }, { id: 'MushroomCow' }, { id: 'EntityHorse', Type: 1 }, { id: 'MinecartChest' }, { id: 'VillagerGolem' }, { id: 'Skeleton', SkeletonType: 1 }].map((d) => read(d)?.id)).toEqual(['zombified_piglin', 'magma_cube', 'mooshroom', 'donkey', 'chest_minecart', 'iron_golem', 'wither_skeleton']);
    expect([{ id: 'minecraft:cherry_chest_boat' }, { id: 'boat', Type: 'birch' }, { id: 'bamboo_raft' }].map((d) => read(d)!.v)).toEqual([{ wood: 'cherry', chest: 1 }, { wood: 'birch' }, { wood: 'bamboo' }]);
  });
  it('lässt Unsichtbare und Fremde weg', () => { expect(read({ id: 'cow', Invisible: 1 })).toBeNull(); expect(read({ id: 'mod:greif' })).toBeNull(); });
  it('bleibt im Projekt erhalten und nennt Skins von Puppen', () => {
    const hash = 'cd'.repeat(20), value = btoa(JSON.stringify({ textures: { SKIN: { url: `http://textures.minecraft.net/texture/${hash}`, metadata: { model: 'slim' } } } })), m = read({ id: 'mannequin', profile: { properties: [{ name: 'textures', value }] } })!;
    expect(skinsOf([m])).toEqual([hash]); expect(readThings(JSON.parse(JSON.stringify([m])))).toEqual([m]); expect(m.v).toMatchObject({ slim: 1 });
  });
});

describe('Tiere zeichnen', () => {
  const images: Record<string, PixelImage> = { 'entity/cow/cow': filled(64, 32) }, models = { named: false, layer: async (k: string) => (k === 'cow#main' ? beast : null), hasModel: () => false, pose: async () => null } as unknown as MobModels;
  const env: Env = { book: new ModelBook({ has: () => false, json: async () => [] }), json: async () => [], has: (t) => t in images, face: async (t) => images[t.tex] ?? null, skin: async () => null, mobs: models };
  const draw = async (d: NbtObject) => (await drawThing(env, readEntity(d, [5, 1, 5]) as Mob))!.panels;
  it('steht mit den Füßen auf dem Boden und schaut in die gespeicherte Richtung', async () => {
    const south = bounds(await draw({ id: 'cow', Rotation: [0, 0] })), west = bounds(await draw({ id: 'cow', Rotation: [90, 0] }));
    expect(south[1][0]).toBeCloseTo(1, 1); expect(south[2]).toEqual([4.5, 5.75]); expect(west[0]).toEqual([4.25, 5.5]);
  });
  it('macht Jungtiere kleiner und lässt Unbekanntes leer', async () => {
    const [, old] = bounds(await draw({ id: 'cow' })), [, kid] = bounds(await draw({ id: 'cow', Age: -1 }));
    expect(kid[1] - kid[0]).toBeLessThan((old[1] - old[0]) * 0.7);
    expect(await draw({ id: 'pig' })).toEqual([]);
    expect((await drawThing({ ...env, mobs: undefined }, readEntity({ id: 'cow' }, [0, 0, 0]) as Mob))!.panels).toEqual([]);
  });
});
