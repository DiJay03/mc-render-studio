import { useEffect, useMemo } from 'react';
import { Edges } from '@react-three/drei';
import type { BufferGeometry } from 'three';
import { spriteRaycast, spriteTexture, type Dot } from '../core/billboards';
import { lineOwner, linesOf } from '../core/lines';
import type { PixelImage } from '../core/pixels';
import type { SceneNode, Vec3 } from '../core/nodes';
import { useStore } from '../core/store';
import { CONTENT } from '../render/layers';
import { passShape } from '../render/LookMaterial';
import { glowOf, ObjectLight, Shine } from './Shine';

export const SELECT = '#ffb02e';
export const HELPER = '#9aa4b2';
export const noRaycast = () => null;

export const num = (n: SceneNode, key: string) => n.props[key] as number;
export const col = (n: SceneNode, key = 'color') => n.props[key] as string;
export const flag = (n: SceneNode, key: string) => n.props[key] as boolean;

/** Leuchtrand und eigene Linien eines Objekts, sonst die des nächsten Objekts darüber: So gelten sie für eine Figur samt allem, was sie trägt. */
export function useEdging(id: string) {
  const from = useStore((s) => {
    for (let n: SceneNode | undefined = s.doc.nodes[id]; n; n = n.parent ? s.doc.nodes[n.parent] : undefined) if ((n.props.halo as number) > 0) return n;
    return null;
  });
  const lines = linesOf(useStore((s) => lineOwner(s.doc.nodes, id)));
  return { lines, halo: from ? num(from, 'halo') : 0, haloColor: from ? col(from, 'haloColor') : '#ffffff' };
}
/** Schimmer der Verzauberung, für alle Materialien eines Objekts. */
export const glintOf = (n: SceneNode | null | undefined, on = true) => (on && n?.props.enchanted
  ? { glint: [num(n, 'glint'), num(n, 'glintAt') / 100, num(n, 'glintSize')] as Vec3, glintColor: col(n, 'glintColor') } : { glint: NO_GLINT, glintColor: '#ffffff' });
const NO_GLINT: Vec3 = [0, 0, 1];
/** Material ohne Licht, Verlauf und Linien. */
export const UNLIT = { LOOK_PLAIN: '', LOOK_UNLIT: '' };

export const Outline = ({ min, max, width = 1.5 }: { min: Vec3; max: Vec3; width?: number }) => (
  <mesh position={min.map((m, i) => (m + max[i]) / 2) as Vec3} raycast={noRaycast}>
    <boxGeometry args={min.map((m, i) => Math.max(0.001, max[i] - m)) as Vec3} />
    <meshBasicMaterial visible={false} />
    <Edges color={SELECT} lineWidth={width} raycast={noRaycast} />
  </mesh>
);

/** Aus Bildpunkten gebauter Körper mit Farben an den Ecken. */
export function Pixels({ node, selected, geometry, defines, frame = true, shell = false, bright = false }: { node: SceneNode; selected: boolean; geometry: BufferGeometry | null; defines?: Record<string, string>; frame?: boolean; shell?: boolean; bright?: boolean }) {
  useEffect(() => () => geometry?.dispose(), [geometry]);
  const box = useMemo(() => { geometry?.computeBoundingBox(); return geometry?.boundingBox; }, [geometry]);
  const edging = useEdging(node.id);
  if (!geometry || !box) return null;
  if (node.props.flat) { bright = true; defines = UNLIT; }
  const glow = { glow: glowOf(node) + (bright ? 1 : 0), glowRange: ((node.props.glowRange as number | undefined) ?? 100) / 100, glowColor: (node.props.glowColor as string | undefined) ?? '#ffffff', defines, ...edging, ...glintOf(node) };
  // Ein anderer Shader braucht ein neues Material.
  const key = Object.keys(defines ?? {}).join();
  return (
    <>
      {/* Hülle: Zuerst nur die Tiefe, dann ist von Durchscheinendem bloß die vorderste Fläche zu sehen. Nach allem anderen, damit es dahinter sichtbar bleibt. */}
      {shell && <mesh geometry={geometry} layers={CONTENT} renderOrder={1} raycast={noRaycast}>
        <lookMaterial attach="material-0" transparent colorWrite={false} />
        <lookMaterial attach="material-1" transparent colorWrite={false} />
      </mesh>}
      <mesh key={key} renderOrder={shell ? 2 : 0} geometry={geometry} layers={CONTENT} onBeforeRender={passShape} castShadow={flag(node, 'castShadow')} receiveShadow={flag(node, 'receiveShadow')}>
        <lookMaterial attach="material-0" vertexColors {...glow} />
        <lookMaterial attach="material-1" vertexColors transparent {...glow} />
      </mesh>
      {'shine' in node.props && <><Shine node={node} geometry={geometry} /><ObjectLight node={node} shape={geometry} /></>}
      {selected && frame && <Outline min={box.min.toArray()} max={box.max.toArray()} width={2} />}
    </>
  );
}

const SPRITE = { LOOK_SPRITE: '', LOOK_PLAIN: '' }, BRIGHT_SPRITE = { ...SPRITE, LOOK_UNLIT: '' };
/** Flache Bilder, die immer zur Kamera zeigen. `bright`: strahlt selbst, sonst beleuchtet die Szene sie. */
export function Sprites({ node, selected, geometry, frames, dots, bright, frame = true, extra }: { node: SceneNode; selected: boolean; geometry: BufferGeometry; frames: PixelImage[]; dots: Dot[]; bright: boolean; frame?: boolean; /** Eigene Leuchtstärke statt der des Objekts */ extra?: number }) {
  useEffect(() => () => geometry.dispose(), [geometry]);
  const { texture, translucent } = useMemo(() => spriteTexture(frames), [frames]);
  useEffect(() => () => texture.dispose(), [texture]);
  const raycast = useMemo(() => spriteRaycast(dots), [dots]);
  const edging = useEdging(node.id), sheer = translucent || ((node.props.opacity as number | undefined) ?? 100) < 100, box = geometry.boundingBox!;
  return (
    <>
      <mesh key={`${bright}${sheer}`} geometry={geometry} raycast={raycast} layers={CONTENT} renderOrder={sheer ? 2 : 0} onBeforeRender={passShape} receiveShadow={!bright && !!node.props.receiveShadow}>
        <lookMaterial vertexColors map={texture} transparent={sheer} depthWrite={!sheer} alphaTest={sheer ? 0.02 : 0.5} glow={(extra ?? num(node, 'glow')) + (bright ? 1 : 0)} defines={bright ? BRIGHT_SPRITE : SPRITE} {...edging} />
      </mesh>
      {selected && frame && <Outline min={box.min.toArray()} max={box.max.toArray()} />}
    </>
  );
}
