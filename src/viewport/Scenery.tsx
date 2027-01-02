import { useEffect, useMemo } from 'react';
import { DoubleSide, Mesh, Object3D, type BufferGeometry } from 'three';
import { blockDef, buildAtlas, buildBlocks, cellAt, cellBox, materialOf, NO_GAME, type Atlas, type Cells, type GameImages } from '../core/blocks';
import { buildEffect, effectOf, effectSprites, isSolid } from '../core/effects';
import { buildShaft } from '../core/shaft';
import { buildPanels } from '../core/panels';
import { crackImage, crackPanels } from '../core/cracks';
import { blockPanelsAt, useCrackImages, useDecor, useGameImages, type Decor } from '../ui/game';
import { biomeOf, useBlockImages, useFrames } from '../ui/packs';
import type { Drawn } from '../core/things';
import type { SceneNode, Vec3 } from '../core/nodes';
import type { PixelImage } from '../core/pixels';
import { buildClouds, buildMoon, buildPlants, buildWater } from '../core/scenery';
import { activeCell, useStore } from '../core/store';
import { CONTENT } from '../render/layers';
import { passShape } from '../render/LookMaterial';
import { useItemImage, useItemImages } from '../ui/items';
import { BlockLights } from './Shine';
import { col, flag, noRaycast, num, Outline, Pixels, Sprites, UNLIT, useEdging } from './parts';

type Props = { node: SceneNode; selected: boolean };
const FLAT = { LOOK_FLAT: '' }, PLAIN = { LOOK_PLAIN: '' }, SKY_BODY = { ...UNLIT, LOOK_SKY: '' }, SKY_CLOUD = { ...FLAT, LOOK_SKY: '' };
const BOARD = { ...FLAT, LOOK_BOARD: '' };
/** Liegt auf einer anderen Fläche und soll auch von weitem nicht mit ihr flimmern. */
const DECAL = { polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -4 };
const BUILD_ON = { buildOn: true };
const useProps = (node: SceneNode, keys: string[], build: () => BufferGeometry, more: unknown[] = []) => useMemo(build, [...keys.map((k) => node.props[k]), ...more]);

export function Blocks({ node, selected }: Props) {
  const cells = node.cells!, variation = num(node, 'variation') / 100;
  const assets = useStore((s) => s.doc.assets);
  const building = useStore((s) => s.building === node.id);
  const kinds = useMemo(() => [...new Set(Object.values(cells))].sort(), [cells]), kindKey = kinds.join();
  const used = useMemo(() => [...new Set(kinds.map(materialOf))].sort(), [kindKey]);
  const biome = biomeOf(node);
  const packed = useBlockImages(node.props.pack as string, biome, kinds);
  const real = useGameImages(node.props.models === 'game', node.props.pack as string, biome, kinds, node.props.biome === 'map' ? node.biomes : undefined);
  const own = used.filter((m) => !blockDef(m) && assets[m]);
  const images = useItemImages(own.map((m) => assets[m].data));
  const key = `${used.join()}|${images.map((i) => (i ? 1 : 0)).join()}`;
  const atlas = useMemo(() => buildAtlas(used, Object.fromEntries(own.flatMap((m, i) => (images[i] ? [[m, images[i] as PixelImage]] : []))), packed, real), [key, packed, real]);
  useEffect(() => () => atlas.texture.dispose(), [atlas]);
  const geometry = useMemo(() => buildBlocks(cells, atlas, variation), [cells, atlas, variation]);
  useEffect(() => () => geometry.dispose(), [geometry]);
  const decor = useDecor(node.props.pack as string, biome, cells, node.things, real, flag(node, 'entities'));
  const edging = useEdging(node.id);
  const box = cellBox(cells), cell = useStore((s) => (s.cell?.node === node.id ? activeCell(s) : null));
  if (!box) return selected ? <Outline min={[0, 0, 0]} max={[1, 1, 1]} /> : null;
  const clear = real !== NO_GAME;
  const shared = { vertexColors: true, map: atlas.texture, defines: FLAT, ...edging };
  return (
    <>
      <mesh userData={BUILD_ON} geometry={geometry} layers={CONTENT} onBeforeRender={passShape} castShadow={flag(node, 'castShadow')} receiveShadow={flag(node, 'receiveShadow')}>
        <lookMaterial attach="material-0" {...shared} />
        <lookMaterial attach="material-1" {...shared} transparent alphaTest={0.02} visible={!clear} />
        <lookMaterial attach="material-2" {...shared} alphaTest={0.5} glow={num(node, 'glow')} />
        <lookMaterial attach="material-3" {...shared} alphaTest={0.5} />
      </mesh>
      {/* Im Spiel werfen Wasser und Glas keinen Schatten; den kann nur ein ganzes Objekt abschalten. */}
      {clear && <mesh geometry={geometry} layers={CONTENT} onBeforeRender={passShape} receiveShadow={flag(node, 'receiveShadow')} raycast={noRaycast}>
        {[0, 2, 3].map((i) => <lookMaterial key={i} attach={`material-${i}`} visible={false} />)}
        <lookMaterial attach="material-1" {...shared} transparent alphaTest={0.02} />
      </mesh>}
      <BlockLights node={node} />
      <Extras node={node} cells={cells} real={real} decor={decor} />
      {node.cracks && <Cracked node={node} atlas={atlas} variation={variation} real={real} decor={decor} />}
      {selected && !building && <Outline min={box.min} max={box.max} />}
      {cell && <Outline key={cell} min={cellAt(cell).map((v) => v - 0.01) as Vec3} max={cellAt(cell).map((v) => v + 1.01) as Vec3} width={2.5} />}
    </>
  );
}
/** Risse vom Abbauen, dicht über den Flächen der angebrochenen Blöcke. */
function Cracked({ node, atlas, variation, real, decor }: { node: SceneNode; atlas: Atlas; variation: number; real: GameImages; decor: Decor }) {
  const images = useCrackImages(true, node.props.pack as string), cells = node.cells!;
  const list = useMemo(() => [{ panels: Object.entries(node.cracks!).flatMap(([key, stage]) => {
    if (!cells[key]) return [];
    const alone = { [key]: cells[key] }, shape = buildBlocks(alone, atlas, variation), panels = crackPanels(key, shape, blockPanelsAt(alone, real, decor), crackImage(images[stage], stage));
    shape.dispose();
    return panels;
  }) }], [node.cracks, cells, atlas, variation, real, decor, images]);
  return list[0].panels.length ? <PanelMesh node={node} list={list} buildOn={false} board={false} decal /> : null;
}
/** Was nicht ins Raster der Blöcke passt: Truhen, Schrift, Rahmen, Displays. */
function Extras({ node, cells, real, decor }: { node: SceneNode; cells: Cells; real: GameImages; decor: Decor }) {
  const fixed = useMemo(() => blockPanelsAt(cells, real, decor), [cells, real, decor]);
  const sets = useMemo(() => [{ on: true, list: [{ panels: fixed }] }, { on: false, list: decor.loose.filter((d) => !d.face) }, { on: false, list: decor.loose.filter((d) => d.face) }], [fixed, decor]);
  return <>{sets.map(({ on, list }, i) => list.some((d) => d.panels.length) && <PanelMesh key={i} node={node} list={list} buildOn={on} board={i === 2} />)}</>;
}
function PanelMesh({ node, list, buildOn, board, decal = false }: { node: SceneNode; list: Drawn[]; buildOn: boolean; board: boolean; decal?: boolean }) {
  const { geometry, texture } = useMemo(() => buildPanels(list), [list]);
  useEffect(() => () => { geometry.dispose(); texture.dispose(); }, [geometry, texture]);
  const shared = { vertexColors: true, map: texture, defines: board ? BOARD : FLAT, ...useEdging(node.id), ...(decal && DECAL) };
  return (
    <mesh userData={buildOn ? BUILD_ON : undefined} raycast={board || decal ? noRaycast : Mesh.prototype.raycast} frustumCulled={!board} geometry={geometry} layers={CONTENT} onBeforeRender={passShape} castShadow={!board && !decal && flag(node, 'castShadow')} receiveShadow={flag(node, 'receiveShadow')}>
      <lookMaterial attach="material-0" {...shared} alphaTest={0.1} />
      <lookMaterial attach="material-1" {...shared} transparent depthWrite={false} alphaTest={0.02} />
      <lookMaterial attach="material-2" {...shared} alphaTest={0.1} glow={num(node, 'glow')} />
    </mesh>
  );
}

export function Plants({ node, selected }: Props) {
  const data = useStore((s) => s.doc.assets[node.props.image as string]?.data), own = useItemImage(data);
  const geometry = useProps(node, ['plant', 'image', 'tint', 'stretch', 'hangs', 'shape', 'color', 'length', 'count', 'spread', 'seed'], () => buildPlants(data ? node.props : { ...node.props, image: '' }, own), [own]);
  if (data && !own) return null;
  return <Pixels node={node} selected={selected} geometry={geometry} defines={num(node, 'count') > 1 ? FLAT : undefined} />;
}
export function Moon({ node, selected }: Props) {
  const geometry = useProps(node, ['phase', 'color', 'thickness', ...[1, 2, 3].flatMap((n) => [`ring${n}Width`, `ring${n}Color`, `ring${n}Alpha`])], () => buildMoon(node.props));
  return <Pixels node={node} selected={selected} geometry={geometry} defines={SKY_BODY} />;
}

const EFFECT_KEYS = ['kind', 'style', 'color', 'color2', 'count', 'size', 'spread', 'height', 'length', 'opacity', 'density', 'variance', 'tint', 'seed'];
export function Effect({ node, selected }: Props) {
  const { bright = false } = effectOf(node.props.kind), light = num(node, 'light');
  return (
    <>
      {isSolid(node.props) ? <SolidEffect node={node} selected={selected} bright={bright} /> : <FlatEffect node={node} selected={selected} bright={bright} />}
      {/* Die Pipeline setzt Lampen selbst auf ihren Nullpunkt, deshalb sitzt sie in einer Gruppe. */}
      {light > 0 && <group position={[0, num(node, 'height') * 0.45, 0]}><pointLight layers={CONTENT} color={node.props[bright ? 'color' : 'color2'] as string} intensity={light} userData={LAMP} /></group>}
    </>
  );
}
function SolidEffect({ node, selected, bright }: Props & { bright: boolean }) {
  const geometry = useProps(node, EFFECT_KEYS, () => buildEffect(node.props)), smoke = node.props.kind === 'smoke';
  return <Pixels node={node} selected={selected} geometry={geometry} bright={bright} shell={smoke && num(node, 'opacity') < 100} defines={bright ? UNLIT : smoke ? PLAIN : FLAT} />;
}
function FlatEffect({ node, selected, bright }: Props & { bright: boolean }) {
  const own = useFrames(node), data = useMemo(() => effectSprites(node.props, own), [...EFFECT_KEYS.map((k) => node.props[k]), own]);
  return <Sprites node={node} selected={selected} {...data} bright={bright} />;
}

/** Durchscheinende Säule. Ihr Licht rechnet der Shader aller Objekte aus; für echte Schatten kommt eine Lampe unter ihrem Fuß dazu. */
export function Shaft({ node, selected }: Props) {
  const geometry = useProps(node, ['color', 'color2', 'form', 'opacity', 'fade', 'flare', 'rays', 'steps', 'floor', 'seed'], () => buildShaft(node.props));
  useEffect(() => () => geometry.dispose(), [geometry]);
  const target = useMemo(() => { const o = new Object3D(); o.position.set(0, 1, 0); return o; }, []);
  const light = num(node, 'light'), real = flag(node, 'castShadow') && light > 0, [x, y, z] = node.scale;
  const wide = Math.max(x, z) / 2, below = Math.max(0.6, wide * 1.4), angle = Math.min(1.2, Math.atan((wide * 1.25) / below) + 0.15);
  const data = useMemo(() => ({ shaft: { color: col(node), light: light * (real ? 0.45 : 1), flare: num(node, 'flare'), reach: num(node, 'reach'), around: num(node, 'around') } }), [node.props]);
  return (
    <>
      <mesh geometry={geometry} layers={CONTENT} onBeforeRender={passShape} userData={data} renderOrder={3}>
        <lookMaterial vertexColors transparent depthWrite={false} side={DoubleSide} glow={num(node, 'glow')} defines={SHEER} />
      </mesh>
      {real && <group scale={[1 / x, 1 / y, 1 / z]}>
        <group position={[0, -below, 0]}>
          <primitive object={target} />
          <spotLight
            layers={CONTENT} color={col(node)} intensity={light * 2.6 * below * below} angle={angle} penumbra={0.6} target={target} castShadow
            shadow-mapSize={[1024, 1024]} shadow-bias={-0.002} shadow-camera-near={below * 1.02} userData={{ size: Math.min(0.4, wide * 0.4) }}
          />
        </group>
      </group>}
      {selected && <Outline min={[-0.5, 0, -0.5]} max={[0.5, 1, 0.5]} />}
    </>
  );
}
const SHEER = { LOOK_PLAIN: '', LOOK_UNLIT: '', LOOK_SHEER: '' };
const LAMP = { size: 0.15 };

/** Die Größe von Wolken und Wasser ändert das Feld, nicht die Stücke; deshalb wird sie hier wieder herausgerechnet. */
function Field({ node, selected, keys, build, defines, box }: Props & { keys: string[]; build: typeof buildWater; defines: Record<string, string>; box: [Vec3, Vec3] }) {
  const { scale } = node;
  const geometry = useProps(node, keys, () => build(node.props, scale), scale);
  return (
    <>
      <group scale={scale.map((s) => 1 / s) as Vec3}><Pixels node={node} selected={selected} geometry={geometry} defines={defines} frame={false} shell={num(node, 'opacity') < 100} /></group>
      {selected && <Outline min={box[0]} max={box[1]} />}
    </>
  );
}
export const Clouds = (p: Props) => <Field {...p} keys={['color', 'style', 'amount', 'opacity', 'size', 'seed']} build={buildClouds} defines={SKY_CLOUD} box={[[-0.5, -0.5, -0.5], [0.5, 0.5, 0.5]]} />;
export const Water = (p: Props) => <Field {...p} keys={['color', 'foamColor', 'foam', 'opacity', 'waves', 'seed']} build={buildWater} defines={PLAIN} box={[[-0.5, -1, -0.5], [0.5, 0, 0.5]]} />;
