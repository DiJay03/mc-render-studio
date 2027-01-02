import { useEffect, useMemo, useRef } from 'react';
import type { ThreeEvent } from '@react-three/fiber';
import { Edges, Line } from '@react-three/drei';
import { DoubleSide, FrontSide, MathUtils, Object3D, Quaternion, Vector3, type Group } from 'three';
import { characterOf } from '../core/character';
import { buildItem, builtinItem, type Hold } from '../core/items';
import { buildText, textStyle } from '../core/lettering';
import { useItemImage } from '../ui/items';
import { bendFrame, isBent, jointOf, splitAtJoint } from '../core/bend';
import { ARMOR_ON, pieceOf, type Slot } from '../core/armor';
import { useArmorSkin } from '../ui/armor';
import { buildFace, FACE_KEYS } from '../core/face';
import { buildFrame, buildPart } from '../core/partGeometry';
import { PART_DEFS, partBox, type OverlayMode, type Part } from '../core/skin';
import { ownerOf } from '../core/mobRig';
import { buildParticles } from '../core/particles';
import { DEFAULT_SKIN, useSkin } from '../ui/skins';
import { EULER_ORDER, toRad } from '../core/math';
import { buildCube } from '../core/cubeGeometry';
import { buildStage } from '../core/stageGeometry';
import { aimOf, cameraPose, depthOf, focusDistance, renderCameraId } from '../core/camera';
import { boundsOf, isInside, jointScale, updateNode, worldMatrix, type Doc } from '../core/doc';
import { useFaceSkin } from '../ui/mobFaces';
import { usePixelTexture, type LoadedTexture } from '../ui/textures';
import { spriteGeometry } from '../core/billboards';
import { blankImage } from '../core/pixels';
import { NODE_DEFS, type CubeData, type MobFx, type SceneNode, type Vec3 } from '../core/nodes';
import { cellKey } from '../core/blocks';
import { activeCell, useStore } from '../core/store';
import { CONTENT } from '../render/layers';
import { passShape } from '../render/LookMaterial';
import { glowOf, ObjectLight, Shine } from './Shine';
import { col, flag, glintOf, HELPER, noRaycast, num, Outline, Pixels, SELECT, Sprites, UNLIT, useEdging } from './parts';
import { Blocks, Clouds, Effect, Moon, Plants, Shaft, Water } from './Scenery';
import { driftSprites } from '../core/effects';
import { useFrames } from '../ui/packs';
import { openMenu } from '../ui/menuState';
import { gizmo, looking, sceneObjects } from './shared';

export function NodeView({ id, locked = false }: { id: string; locked?: boolean }) {
  const node = useStore((s) => s.doc.nodes[id]);
  const selected = useStore((s) => s.selection.includes(id));
  const ref = useRef<Group>(null);
  const joint = useStore((s) => jointScale(s.doc, s.doc.nodes[id]?.parent));
  const visible = node?.visible ?? false;

  useEffect(() => {
    if (!visible || !ref.current) return;
    sceneObjects.set(id, ref.current);
    return () => void sceneObjects.delete(id);
  }, [id, visible]);

  const picking = useStore((s) => !!s.pickFocus);
  if (!node || !visible) return null;
  const isLocked = locked || node.locked;
  const bone = node.type === 'bone', bend = bendFrame(node);

  const onClick = (e: ThreeEvent<MouseEvent>) => {
    if (gizmo.hovered || e.delta > 4) return;
    const state = useStore.getState(), cam = state.pickFocus;
    // Im Baumodus wertet Builder.tsx die Klicks aus.
    if (state.building) return e.stopPropagation();
    if (cam) {
      if (NODE_DEFS[node.type].isHelper) return;
      e.stopPropagation();
      const f = depthOf(cameraPose(state.doc, cam), e.point);
      if (f > 0.1) state.apply((d) => updateNode(d, cam, { props: { ...d.nodes[cam].props, focusOn: 'distance', focus: Math.min(200, Math.round(f * 1000) / 1000) } }));
      return state.set({ pickFocus: null });
    }
    e.stopPropagation();
    const { select, toggleSelect, doc, selection } = useStore.getState();
    const hit = pick(doc, id, selection[selection.length - 1]);
    if (e.nativeEvent.shiftKey || e.nativeEvent.ctrlKey || e.nativeEvent.metaKey) toggleSelect(hit);
    else {
      // Wie bei Figuren: Der erste Klick wählt den ganzen Bau, der nächste den einzelnen Block.
      const again = node.type === 'blocks' && selection.length === 1 && selection[0] === id, key = again ? cellUnder(doc, id, e) : null;
      select([hit]);
      state.set({ cell: key && activeCell(state) !== key ? { node: id, key } : null });
    }
  };

  const onContextMenu = (e: ThreeEvent<MouseEvent>) => {
    // Rechts ziehen verschiebt die Ansicht.
    if (e.delta > 4 || looking.on) return;
    const state = useStore.getState(), { doc, selection } = state, { clientX: x, clientY: y } = e.nativeEvent;
    if (state.building || state.pickFocus) return e.stopPropagation();
    e.stopPropagation();
    const last = selection[selection.length - 1];
    if (gizmo.hovered && last) return openMenu({ x, y, id: last, point: null, block: null });
    // Was schon ausgewählt ist, bleibt es. Ein Hut auf einer ausgewählten Figur ist aber ein eigenes Objekt.
    const whole = pick(doc, id, undefined), path: string[] = [];
    for (let n: string | null = id; n; n = n === whole ? null : doc.nodes[n].parent) if (n === id || n === whole || node.type !== 'bone') path.push(n);
    const kept = path.find((p) => selection.includes(p)), hit = kept ?? pick(doc, id, last);
    if (!kept) state.select([hit]);
    state.set({ cell: null });
    openMenu({ x, y, id: hit, point: e.point.clone(), block: node.type === 'blocks' ? cellUnder(doc, id, e) : null });
  };

  return (
    <group ref={ref} position={node.position.map((v, i) => v * joint[i]) as Vec3} rotation={[...toRad(node.rotation), EULER_ORDER]} scale={bone ? 1 : node.scale}>
      <group onClick={isLocked && !picking ? undefined : onClick} onContextMenu={isLocked ? undefined : onContextMenu}>
        <NodeShape node={node} selected={selected} />
      </group>
      <group position={bend.position} rotation-x={bend.angle}>
        {node.children.map((c) => <NodeView key={c} id={c} locked={isLocked} />)}
      </group>
    </group>
  );
}

/** Der Block, zu dem die getroffene Fläche gehört. Manche Modelle ragen etwas über ihren Platz hinaus. */
function cellUnder(doc: Doc, id: string, e: ThreeEvent<MouseEvent>): string | null {
  const p = e.point.clone().applyMatrix4(worldMatrix(doc, id).invert()), n = e.face?.normal ?? new Vector3();
  for (const by of [-0.02, 0.02, -0.3]) { const key = cellKey([p.x + n.x * by, p.y + n.y * by, p.z + n.z * by].map(Math.floor)); if (doc.nodes[id].cells?.[key]) return key; }
  return null;
}
/** Der erste Klick trifft die ganze Figur bzw. das ganze Modell, jeder weitere geht eine Ebene tiefer. */
function pick(doc: Doc, id: string, active: string | undefined): string {
  const node = doc.nodes[id];
  if (node.type === 'bone') {
    const figure = characterOf(doc, id);
    return figure && (!active || characterOf(doc, active)?.id !== figure.id) ? figure.id : id;
  }
  if (node.type !== 'cube') return id;
  // Bei Tieren wie bei Figuren: erst das ganze Tier, dann das Körperteil, dann der einzelne Würfel.
  const mob = node.rig && ownerOf(doc, id);
  if (mob) return !active || ownerOf(doc, active) !== mob ? mob : active === node.parent || doc.nodes[active]?.parent === node.parent && doc.nodes[active].type === 'cube' ? id : node.parent!;
  const path = [id];
  while (doc.nodes[path[0]].type !== 'model') {
    const up = doc.nodes[path[0]].parent;
    if (!up) return id;
    path.unshift(up);
  }
  let depth = -1;
  if (active) path.forEach((p, i) => { if (isInside(doc, active, p)) depth = i; });
  return path[Math.min(depth + 1, path.length - 1)];
}

function NodeShape({ node, selected }: { node: SceneNode; selected: boolean }) {
  switch (node.type) {
    case 'character': return <ObjectLight node={node} />;
    case 'bone': return <BodyPart node={node} selected={selected} />;
    case 'model': return <>{node.mob?.fx?.map((f) => <MobDust key={f.asset} node={node} fx={f} />)}<ObjectLight node={node} />{selected && <Extent id={node.id} />}</>;
    case 'group': return selected ? <Extent id={node.id} /> : null;
    case 'cube': return <Cube node={node} selected={selected} />;
    case 'item': return <Item node={node} selected={selected} />;
    case 'text': return <Lettering node={node} selected={selected} />;
    case 'blocks': return <Blocks node={node} selected={selected} />;
    case 'plant': return <Plants node={node} selected={selected} />;
    case 'water': return <Water node={node} selected={selected} />;
    case 'clouds': return <Clouds node={node} selected={selected} />;
    case 'effect': return <Effect node={node} selected={selected} />;
    case 'shaft': return <Shaft node={node} selected={selected} />;
    case 'moon': return <Moon node={node} selected={selected} />;
    case 'box':
    case 'stage':
    case 'plane': return <Surface node={node} selected={selected} />;
    case 'particles': return <Particles node={node} selected={selected} />;
    case 'sun':
    case 'rim': return <Sun node={node} selected={selected} />;
    case 'point': return <PointLamp node={node} selected={selected} />;
    case 'spot': return <SpotLamp node={node} selected={selected} />;
    case 'camera': return <CameraShape node={node} selected={selected} />;
  }
}

/** Partikel, die zur Animation eines Tieres gehören. */
function MobDust({ node, fx }: { node: SceneNode; fx: MobFx }) {
  const image = useItemImage(useStore((s) => s.doc.assets[fx.asset]?.data));
  const frames = useMemo(() => image && Array.from({ length: fx.count }, (_, n) => { const w = Math.floor(image.width / fx.count), f = blankImage(w, image.height); for (let y = 0; y < f.height; y++) f.data.set(image.data.subarray((y * image.width + n * w) * 4, (y * image.width + (n + 1) * w) * 4), y * w * 4); return f; }), [image, fx.count]);
  const geometry = useMemo(() => frames && spriteGeometry(fx.dots, frames), [fx.dots, frames]);
  return frames && geometry ? <Sprites node={node} selected={false} geometry={geometry} frames={frames} dots={fx.dots} bright={fx.lit} /> : null;
}

/** Hülle und Drehpunkt einer ausgewählten Gruppe. */
function Extent({ id }: { id: string }) {
  const doc = useStore((s) => s.doc);
  const box = useMemo(() => boundsOf(doc, [id], worldMatrix(doc, id).invert()), [doc, id]);
  return (
    <>
      <axesHelper args={[0.4]} raycast={noRaycast} />
      {box && <Outline min={box.min.toArray()} max={box.max.toArray()} />}
    </>
  );
}

function Cube({ node, selected }: { node: SceneNode; selected: boolean }) {
  const face = useFaceSkin(node.id), cube = face?.cube ?? node.cube!;
  const model = useStore((s) => {
    for (let n: SceneNode | undefined = s.doc.nodes[node.id]; n; n = n.parent ? s.doc.nodes[n.parent] : undefined) if (n.type === 'model') return n;
    return null;
  });
  const edging = useEdging(node.id);
  const assets = useMemo(() => [...new Set(Object.values(cube.faces).map((f) => f.asset))], [cube]);
  return (
    <>
      {assets.map((a) => (
        <CubeFaces key={a.startsWith('face:') ? `face${Object.values(cube.faces).findIndex((f) => f.asset === a)}` : a} ready={face?.textures[a]} edging={edging} cube={cube} beast={!!node.rig} asset={a} glow={Math.max(num(node, 'glow'), model ? glowOf(model) : 0)} alone={num(node, 'glow') > 0} owner={model} model={num(node, 'glow') > 0 ? null : model} castShadow={!model || flag(model, 'castShadow')} receiveShadow={!model || flag(model, 'receiveShadow')} />
      ))}
      {selected && <Outline min={cube.min.map((n) => n / 16) as Vec3} max={cube.max.map((n) => n / 16) as Vec3} width={2.5} />}
    </>
  );
}

function CubeFaces({ ready, edging, cube, beast, asset, glow, model, owner, alone, castShadow, receiveShadow }: { /** Fertige Textur statt eines Bildes aus dem Projekt */ ready?: LoadedTexture; edging: ReturnType<typeof useEdging>; cube: CubeData; /** Gehört zu einem Tier: Dort zeichnet das Spiel auch die Rückseiten. */ beast: boolean; asset: string; glow: number; model: SceneNode | null; /** Modell, zu dem der Würfel gehört */ owner: SceneNode | null; /** Leuchtet für sich allein */ alone: boolean; castShadow: boolean; receiveShadow: boolean }) {
  const data = useStore((s) => s.doc.assets[asset]?.data);
  const fromFile = usePixelTexture(data), loaded = ready ?? fromFile;
  const faces = Object.values(cube.faces), open = beast && !!loaded && (faces.length < 6 || faces.some((f) => f.asset === asset && loaded.hole(f.uv)));
  const geometry = useMemo(() => buildCube(cube, asset, open), [cube, asset, open]);
  useEffect(() => () => geometry.dispose(), [geometry]);
  if (data && !loaded) return null;
  return (<>
    {owner && <Shine node={owner} geometry={geometry} image={loaded?.image} boost={alone} />}
    <mesh geometry={geometry} layers={CONTENT} onBeforeRender={passShape} castShadow={castShadow} receiveShadow={receiveShadow}>
      <lookMaterial
        {...glintOf(owner)}
        key={loaded ? 'map' : 'plain'} map={loaded?.texture ?? null} color={loaded ? '#ffffff' : '#a9b0ba'}
        {...edging} glow={glow} glowRange={model ? num(model, 'glowRange') / 100 : 1} glowColor={model ? col(model, 'glowColor') : '#ffffff'}
        transparent={loaded?.translucent ?? false} alphaTest={loaded?.translucent ? 0.02 : 0.5}
      />
    </mesh>
  </>);
}

function BodyPart({ node, selected }: { node: SceneNode; selected: boolean }) {
  const figure = useStore((s) => characterOf(s.doc, node.id));
  const wholeSelected = useStore((s) => !!figure && s.selection.includes(figure.id));
  const skin = useSkin(useStore((s) => (figure ? s.doc.assets[figure.props.skin as string]?.data : undefined)));
  const glowData = useStore((s) => (figure ? s.doc.assets[figure.props.glowSkin as string]?.data : undefined));
  const glowSkin = useSkin(glowData);
  const glowMap = glowData && glowSkin !== DEFAULT_SKIN ? glowSkin : null;
  const part = node.props.part as Part;
  const slim = figure?.props.model === 'slim';
  const overlay = (figure?.props.overlay ?? 'off') as OverlayMode;
  const faceKey = part === 'head' && figure?.props.faceOn ? [...FACE_KEYS].map((k) => figure.props[k]).join() : '';
  const face = useMemo(() => (faceKey ? buildFace(skin, overlay, figure!.props) : null), [faceKey, skin, overlay]);
  const whole = useMemo(() => buildPart(part, slim, overlay, skin, glowMap, face), [part, slim, overlay, skin, glowMap, face]);
  useEffect(() => () => whole.dispose(), [whole]);
  const bent = isBent(node), frame = bendFrame(node);
  const shape = [node.props.bend, node.scale[1], node.scale[2]];
  const split = useMemo(() => (bent ? splitAtJoint(whole, node) : null), [whole, ...shape]);
  useEffect(() => () => { split?.rest.dispose(); split?.moved.dispose(); }, [split]);
  // Der Auswahlrahmen knickt genauso.
  const frames = useMemo(() => {
    const b = partBox(part, slim), grow = overlay === 'off' ? 0 : PART_DEFS[part].inflate;
    const box = buildFrame(b.min.map((m) => m - grow) as Vec3, b.min.map((m, i) => m + b.size[i] + grow) as Vec3, jointOf(node)?.y);
    if (!bent) return [box];
    const s = splitAtJoint(box, node);
    return [s.rest, s.moved];
  }, [part, slim, overlay, ...shape]);
  useEffect(() => () => frames.forEach((g) => g.dispose()), [frames]);
  const edging = useEdging(node.id);
  if (!figure) return null;
  const glow = { ...edging, ...glintOf(figure, figure.props.glintOn === 'all'), glow: glowOf(figure), glowRange: num(figure, 'glowRange') / 100, glowColor: col(figure, 'glowColor'), defines: glowMap ? GLOWMAP : undefined };
  return (
    <>
      {(split ? [split.rest, split.moved] : [whole]).map((geometry, i) => (
        <group key={i} position={i ? frame.position : undefined} rotation-x={i ? frame.angle : 0}>
          <group scale={node.scale}>
            <Shine node={figure} geometry={geometry} />
            <mesh key={glowMap ? 'glow' : 'plain'} geometry={geometry} layers={CONTENT} onBeforeRender={passShape} castShadow={flag(figure, 'castShadow')} receiveShadow={flag(figure, 'receiveShadow')}>
              <lookMaterial attach="material-0" vertexColors {...glow} />
              <lookMaterial attach="material-1" vertexColors transparent {...glow} />
            </mesh>
            {(selected || wholeSelected) && frames[i] && (
              <mesh geometry={frames[i]} raycast={noRaycast}>
                <meshBasicMaterial visible={false} />
                <Edges key={frames[i].uuid} color={SELECT} lineWidth={selected ? 2.5 : 1.2} raycast={noRaycast} />
              </mesh>
            )}
          </group>
        </group>
      ))}
      {ARMOR_ON[part].map(({ slot, grow }) => figure.props[slot] !== 'none' && <Armor key={slot} node={node} figure={figure} slot={slot} grow={grow} />)}
    </>
  );
}

/** Ein Rüstungsteil an einem Körperteil. Es bewegt und biegt sich mit ihm. */
function Armor({ node, figure, slot, grow }: { node: SceneNode; figure: SceneNode; slot: Slot; grow: number }) {
  const skin = useArmorSkin(figure.props.armorPack as string, pieceOf(figure.props, slot)), part = node.props.part as Part;
  const whole = useMemo(() => skin && buildPart(part, false, 'off', skin, null, null, grow), [part, skin, grow]);
  const bent = isBent(node), frame = bendFrame(node), edging = { ...useEdging(node.id), ...glintOf(figure) };
  const shapes = useMemo(() => { if (!whole) return []; if (!bent) return [whole]; const s = splitAtJoint(whole, node); return [s.rest, s.moved]; }, [whole, node.props.bend, node.scale[1], node.scale[2]]);
  useEffect(() => () => { whole?.dispose(); }, [whole]);
  useEffect(() => () => shapes.forEach((g) => g.dispose()), [shapes]);
  return shapes.map((geometry, i) => (
    <group key={i} position={i ? frame.position : undefined} rotation-x={i ? frame.angle : 0}>
      <mesh geometry={geometry} scale={node.scale} layers={CONTENT} onBeforeRender={passShape} castShadow={flag(figure, 'castShadow')} receiveShadow={flag(figure, 'receiveShadow')}>
        <lookMaterial attach="material-0" vertexColors {...edging} />
        <lookMaterial attach="material-1" vertexColors transparent {...edging} />
      </mesh>
    </group>
  ));
}

function Item({ node, selected }: { node: SceneNode; selected: boolean }) {
  const { template, color, hold, thickness, shape } = node.props;
  const asset = useStore((s) => s.doc.assets[node.props.image as string]?.data);
  const loaded = useItemImage(asset);
  const image = asset ? loaded : builtinItem(template as string, color as string);
  const geometry = useMemo(() => image && buildItem(image, hold as Hold, thickness as number, shape === 'flat'), [image, hold, thickness, shape]);
  return <Pixels node={node} selected={selected} geometry={geometry} />;
}

const TEXT_KEYS = ['text', 'font', 'align', 'spacing', 'lineGap', 'color', 'gradient', 'color2', 'sideColor', 'depth', 'outline', 'outlineColor'];
function Lettering({ node, selected }: { node: SceneNode; selected: boolean }) {
  const geometry = useMemo(() => buildText(textStyle(node.props)), TEXT_KEYS.map((k) => node.props[k]));
  return <Pixels node={node} selected={selected} geometry={geometry} />;
}

function Surface({ node, selected }: { node: SceneNode; selected: boolean }) {
  const flat = node.type === 'plane';
  const catcher = flat && flag(node, 'catcher'), solid = node.type === 'box' && flag(node, 'flat');
  const edging = useEdging(node.id);
  const flecks = flat && num(node, 'flecks') > 0;
  const spots = flecks ? { fleck: [num(node, 'flecks') / 100, num(node, 'fleckSize'), num(node, 'seed')] as Vec3, fleckColor: col(node, 'fleckColor'), fleckColor2: col(node, 'fleckColor2') } : {};
  return (<>
    {node.type === 'box' && <ObjectLight node={node} tone={col(node)} />}
    <mesh userData={BUILD_ON} rotation-x={flat ? -Math.PI / 2 : 0} layers={CONTENT} onBeforeRender={passShape} castShadow={!catcher && flag(node, 'castShadow')} receiveShadow={catcher || flag(node, 'receiveShadow')}>
      {flat ? <planeGeometry /> : node.type === 'stage' ? <primitive object={stageGeometry} attach="geometry" /> : <boxGeometry />}
      {catcher
        ? <lookMaterial key={flecks ? 'catcher-flecks' : 'catcher'} defines={flecks ? CATCHER_FLECKS : CATCHER} {...spots} color={col(node, 'shadowColor')} opacity={num(node, 'shadowStrength')} transparent depthWrite={false} side={DoubleSide} />
        : <lookMaterial key={solid ? 'flat' : flecks ? 'flecks' : 'solid'} defines={solid ? UNLIT : node.type === 'box' ? undefined : flecks ? GROUND_FLECKS : GROUND} {...spots} {...edging} {...glintOf(node)} color={col(node)} glow={node.type === 'box' ? glowOf(node) + (solid ? 1 : 0) : 0} side={node.type === 'box' ? FrontSide : DoubleSide} />}
      {selected && <Edges color={SELECT} lineWidth={2} raycast={noRaycast} />}
    </mesh>
  </>);
}
const stageGeometry = buildStage();
const BUILD_ON = { buildOn: true };
const CATCHER = { LOOK_CATCHER: '' }, GROUND = { LOOK_GROUND: '' }, CATCHER_FLECKS = { ...CATCHER, LOOK_FLECKS: '' }, GROUND_FLECKS = { ...GROUND, LOOK_FLECKS: '' }, PLAIN = { LOOK_PLAIN: '' }, GLOWMAP = { LOOK_GLOWMAP: '' };

const DRIFT_KEYS = ['look', 'color', 'color2', 'count', 'size', 'density', 'tint', 'seed'];
function Particles({ node, selected }: { node: SceneNode; selected: boolean }) {
  return (
    <>
      {node.props.look === 'cube' ? <CubeDrift node={node} /> : <SpriteDrift node={node} />}
      {selected && <Outline min={[-0.5, -0.5, -0.5]} max={[0.5, 0.5, 0.5]} />}
    </>
  );
}
function SpriteDrift({ node }: { node: SceneNode }) {
  const [x, y, z] = node.scale, own = useFrames(node);
  const data = useMemo(() => driftSprites(node.props, [x, y, z], own), [...DRIFT_KEYS.map((k) => node.props[k]), x, y, z, own]);
  return <group scale={[1 / x, 1 / y, 1 / z]}><Sprites node={node} selected={false} {...data} bright={num(node, 'glow') > 0} /></group>;
}
function CubeDrift({ node }: { node: SceneNode }) {
  const [count, size, seed] = [num(node, 'count'), num(node, 'size'), num(node, 'seed')];
  const [x, y, z] = node.scale;
  // Die Skalierung ändert den Raum, nicht die Größe der Teilchen; deshalb wird sie am Mesh wieder herausgerechnet.
  const geometry = useMemo(() => buildParticles(count, size / 16, [x, y, z], seed), [count, size, x, y, z, seed]);
  useEffect(() => () => geometry.dispose(), [geometry]);
  return (
    <mesh geometry={geometry} scale={[1 / x, 1 / y, 1 / z]} layers={CONTENT} onBeforeRender={passShape}>
      <lookMaterial color={col(node)} glow={num(node, 'glow')} defines={PLAIN} />
    </mesh>
  );
}

/** Anklickbares Symbol für Objekte, die selbst keine Fläche haben. */
function Handle({ color, selected, size = 0.14 }: { color: string; selected: boolean; size?: number }) {
  return (
    <mesh>
      <octahedronGeometry args={[size]} />
      <meshBasicMaterial color={color} />
      <Edges color={selected ? SELECT : HELPER} lineWidth={selected ? 2 : 1} raycast={noRaycast} />
    </mesh>
  );
}

const Wire = ({ points, selected }: { points: Vec3[]; selected: boolean }) => (
  <Line points={points} segments color={selected ? SELECT : HELPER} lineWidth={selected ? 2 : 1} raycast={noRaycast} />
);

/** Licht strahlt entlang der lokalen −Z-Achse, genau wie die Kamera blickt, oder zielt auf das Motiv.
 *  `turn` dreht die Symbole in dieselbe Richtung. */
function useTarget(id: string) {
  const key = useStore((s) => (s.doc.nodes[id] ? aimOf(s.doc, id).toArray().map((n) => n.toFixed(4)).join() : '0,0,-1'));
  const target = useMemo(() => new Object3D(), []);
  const at = useMemo(() => new Vector3(...key.split(',').map(Number)), [key]);
  target.position.copy(at);
  return { target, turn: useMemo(() => new Quaternion().setFromUnitVectors(new Vector3(0, 0, -1), at.clone().normalize()), [at]) };
}

function Sun({ node, selected }: { node: SceneNode; selected: boolean }) {
  const { target, turn } = useTarget(node.id);
  const res = num(node, 'shadowRes');
  const rim = node.type === 'rim';
  // Ausschnitt und Bias der Schattenkarte berechnet die Pipeline aus der Szene.
  return (
    <>
      <primitive object={target} />
      <directionalLight
        position={[0, 0, 0]} key={res} layers={CONTENT} color={col(node)} intensity={num(node, 'intensity')} target={target}
        castShadow={flag(node, 'castShadow')} shadow-mapSize={[res, res]} shadow-normalBias={0.004}
        userData={{ softness: num(node, 'softness'), beam: num(node, 'beam'), bias: num(node, 'shadowBias'), rim: rim && { edge: num(node, 'edge'), width: num(node, 'edgeWidth') } }}
      />
      <Handle color={col(node)} selected={selected} size={rim ? 0.16 : 0.2} />
      <group quaternion={turn}><Wire selected={selected} points={[[0, 0, -0.2], [0, 0, -1.2], [0, 0, -1.2], [0.1, 0, -1], [0, 0, -1.2], [-0.1, 0, -1]]} /></group>
    </>
  );
}

function PointLamp({ node, selected }: { node: SceneNode; selected: boolean }) {
  const res = num(node, 'shadowRes');
  return (
    <>
      <pointLight
        key={res} layers={CONTENT} color={col(node)} intensity={num(node, 'intensity')} castShadow={flag(node, 'castShadow')}
        shadow-mapSize={[res, res]} shadow-bias={num(node, 'shadowBias')} shadow-camera-near={0.25} userData={{ size: num(node, 'size') }}
      />
      <Handle color={col(node)} selected={selected} />
    </>
  );
}

function SpotLamp({ node, selected }: { node: SceneNode; selected: boolean }) {
  const { target, turn } = useTarget(node.id);
  const res = num(node, 'shadowRes');
  const angle = MathUtils.degToRad(num(node, 'angle'));
  const cone = useMemo(() => {
    const len = 1.2, r = Math.sin(angle) * len, z = -Math.cos(angle) * len, n = 24;
    const at = (i: number): Vec3 => [Math.cos((i / n) * 2 * Math.PI) * r, Math.sin((i / n) * 2 * Math.PI) * r, z];
    const out: Vec3[] = [];
    for (let i = 0; i < n; i++) out.push(at(i), at(i + 1));
    for (let i = 0; i < n; i += n / 4) out.push([0, 0, 0], at(i));
    return out;
  }, [angle]);
  return (
    <>
      <primitive object={target} />
      <spotLight
        position={[0, 0, 0]} key={res} layers={CONTENT} color={col(node)} intensity={num(node, 'intensity')} angle={angle} penumbra={num(node, 'penumbra')}
        target={target} castShadow={flag(node, 'castShadow')} shadow-mapSize={[res, res]}
        shadow-bias={num(node, 'shadowBias')} shadow-camera-near={0.25} userData={{ size: num(node, 'size'), beam: num(node, 'beam') }}
      />
      <Handle color={col(node)} selected={selected} />
      <group quaternion={turn}><Wire points={cone} selected={selected} /></group>
    </>
  );
}

function CameraShape({ node, selected }: { node: SceneNode; selected: boolean }) {
  const fov = num(node, 'fov');
  const aspect = useStore((s) => s.doc.output.width / s.doc.output.height);
  const hidden = useStore((s) => s.through && renderCameraId(s.doc) === node.id);
  const focus = useStore((s) => (selected && node.props.dof ? focusDistance(s.doc, node.id) : 0));
  const points = useMemo(() => {
    const h = Math.tan(MathUtils.degToRad(fov) / 2) * 0.8, w = h * aspect, z = -0.8;
    const c: Vec3[] = [[-w, -h, z], [w, -h, z], [w, h, z], [-w, h, z]];
    const out: Vec3[] = [];
    c.forEach((p, i) => out.push([0, 0, 0], p, p, c[(i + 1) % 4]));
    // Dreieck markiert die Oberkante des Bildes.
    out.push([-w / 3, h * 1.1, z], [0, h * 1.5, z], [0, h * 1.5, z], [w / 3, h * 1.1, z]);
    // Rahmen in der Schärfeebene
    if (focus) c.forEach((p, i) => out.push(p.map((n) => (n * focus) / 0.8) as Vec3, c[(i + 1) % 4].map((n) => (n * focus) / 0.8) as Vec3));
    return out;
  }, [fov, aspect, focus]);
  if (hidden) return null;
  return (
    <>
      <mesh position={[0, 0, 0.18]}>
        <boxGeometry args={[0.26, 0.26, 0.36]} />
        <meshBasicMaterial color="#4b5563" />
        <Edges color={selected ? SELECT : HELPER} lineWidth={selected ? 2 : 1} raycast={noRaycast} />
      </mesh>
      <Wire points={points} selected={selected} />
    </>
  );
}
