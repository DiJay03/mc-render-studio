import { useEffect, useRef } from 'react';
import type { SceneNode } from '../core/nodes';
import { effectOf } from '../core/effects';
import { NO_PACK, packNameOf, packIdOf } from '../core/pack';
import { spriteFrames, type Sprite } from '../core/sprites';
import type { PixelImage } from '../core/pixels';
import { useStore } from '../core/store';
import { chooseFromPack, matchEffect, pickImage } from './fromPack';
import { useItemImage } from './items';
import { SourceRows } from './sources';
import { pickPack, useFrames, usePacks } from './packs';

export function PixelPreview({ image }: { image: PixelImage | null | undefined }) {
  const canvas = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    const el = canvas.current!, size = Math.max(8, image?.width ?? 0, image?.height ?? 0);
    // Das Seitenverhältnis bleibt, vergrößert wird per CSS ohne Weichzeichnen.
    Object.assign(el, { width: size, height: size });
    if (image) el.getContext('2d')!.putImageData(new ImageData(new Uint8ClampedArray(image.data), image.width, image.height), (size - image.width) >> 1, (size - image.height) >> 1);
  }, [image]);
  return <canvas ref={canvas} aria-hidden />;
}

/** Bild für Pflanzen und Partikel: aus einem Texturepack, als eigenes PNG oder eingebaut. */
export function ImageChoice({ node, disabled }: { node: SceneNode; disabled: boolean }) {
  const asset = useStore((s) => s.doc.assets[node.props.image as string]), hasPack = usePacks((s) => !!s.active);
  const plant = node.type === 'plant', frames = useFrames(node), whole = useItemImage(plant ? asset?.data : undefined);
  const sprite = node.type === 'effect' ? effectOf(node.props.kind).sprite : (node.props.look as Sprite);
  const image = plant ? whole : (frames ?? spriteFrames(sprite, node.props.color as string, node.props.color2 as string))[0];
  const clear = () => useStore.getState().patchNode(node.id, { props: { ...node.props, image: '', tint: false } });
  return (
    <div className="with-source">
    <div className="skin">
      <PixelPreview image={image} />
      <div>
        <span className="picked">{asset ? asset.name : 'Eingebaut'}</span>
        <button className="accent" disabled={disabled} onClick={() => chooseFromPack(node.id)}>Aus Texturepack …</button>
        <div className="pair">
          {!plant && hasPack && <button disabled={disabled} title="Nimmt das Bild aus dem aktiven Pack, das zu dieser Art gehört" onClick={() => void matchEffect(node.id)}>Passendes</button>}
          <button disabled={disabled} title="Eigenes Bild laden" onClick={() => pickImage(node.id)}>PNG</button>
          {asset && <button disabled={disabled} title="Wieder das eingebaute Bild nehmen" onClick={clear}>Eingebaut</button>}
        </div>
      </div>
    </div>
    <SourceRows node={node} disabled={disabled} />
    </div>
  );
}

export function PackChoice({ node, disabled, prop = 'pack' }: { node: SceneNode; disabled: boolean; prop?: string }) {
  const { list, standard } = usePacks(), value = node.props[prop] as string, known = !value || value === NO_PACK || list.some((e) => e.id === packIdOf(value));
  return (
    <div className="picker">
      <select aria-label="Texturepack" value={list.find((e) => e.id === packIdOf(value))?.ref ?? value} disabled={disabled} onChange={(e) => useStore.getState().setProp(node.id, prop, e.target.value)}>
        {standard ? <option value="">Standard ({packNameOf(standard)})</option> : <option value="">Eingebaute Texturen</option>}
        {(standard || value === NO_PACK) && <option value={NO_PACK}>Ohne Texturepack</option>}
        {list.map((e) => <option key={e.id} value={e.ref}>{e.name}</option>)}
        {!known && <option value={value}>{packNameOf(value)} (fehlt)</option>}
      </select>
      {(!list.length || !known) && <button disabled={disabled} onClick={pickPack}>Texturepack hochladen</button>}
    </div>
  );
}
