import { useEffect, useRef } from 'react';
import type { SceneNode } from '../core/nodes';
import { HERO, wearSkin } from '../core/hero';
import { isSlimSkin } from '../core/skin';
import { useStore } from '../core/store';
import { importGlowSkin, importSkin, loadSkin, useSkin } from './skins';

export function SkinPicker({ node, disabled }: { node: SceneNode; disabled: boolean }) {
  const assets = useStore((s) => s.doc.assets);
  const current = node.props.skin as string;
  const skin = useSkin(assets[current]?.data);
  const canvas = useRef<HTMLCanvasElement>(null);
  const file = useRef<HTMLInputElement>(null);

  // Gesicht samt Hut-Schicht als Vorschau.
  useEffect(() => {
    const k = skin.size / 64;
    const src = new OffscreenCanvas(skin.size, skin.size);
    src.getContext('2d')!.putImageData(new ImageData(new Uint8ClampedArray(skin.data), skin.size, skin.size), 0, 0);
    const ctx = canvas.current!.getContext('2d')!;
    ctx.imageSmoothingEnabled = false;
    ctx.clearRect(0, 0, 32, 32);
    for (const u of [8, 40]) ctx.drawImage(src, u * k, 8 * k, 8 * k, 8 * k, 0, 0, 32, 32);
  }, [skin]);

  const pick = async (id: string) => {
    const asset = id === HERO.name ? HERO : useStore.getState().doc.assets[id] ?? null;
    const model = asset && (isSlimSkin(await loadSkin(asset.data)) ? 'slim' : 'classic');
    useStore.getState().apply((d) => (d.nodes[node.id] ? wearSkin(d, node.id, asset, model ?? undefined) : d));
  };

  return (
    <div className="skin">
      <canvas ref={canvas} width={32} height={32} aria-hidden />
      <div>
        <select aria-label="Skin" value={current} disabled={disabled} onChange={(e) => void pick(e.target.value)}>
          {!Object.values(assets).some((a) => a.data === HERO.data) && <option value={HERO.name}>{HERO.name}</option>}
          {Object.entries(assets).filter(([, a]) => a.kind === 'skin').map(([id, a]) => <option key={id} value={id}>{a.name}</option>)}
          <option value="">Schlichter Skin</option>
        </select>
        <button disabled={disabled} onClick={() => file.current!.click()}>PNG laden</button>
      </div>
      <input
        ref={file} type="file" accept="image/png,.png" hidden aria-label="Skin-Datei"
        onChange={(e) => { const f = e.target.files?.[0]; e.target.value = ''; if (f) void importSkin(f, node.id); }}
      />
    </div>
  );
}

/** Skin-Datei, deren sichtbare Pixel leuchten; alles Durchsichtige oder Schwarze bleibt dunkel. */
export function GlowPicker({ node, disabled }: { node: SceneNode; disabled: boolean }) {
  const assets = useStore((s) => s.doc.assets);
  const file = useRef<HTMLInputElement>(null);
  const list = Object.entries(assets).filter(([, a]) => a.kind === 'glow');
  return (
    <div className="picker">
      {list.length > 0 && (
        <select aria-label="Leucht-Skin" value={node.props.glowSkin as string} disabled={disabled} onChange={(e) => useStore.getState().setProp(node.id, 'glowSkin', e.target.value)}>
          <option value="">Keiner</option>
          {list.map(([id, a]) => <option key={id} value={id}>{a.name}</option>)}
        </select>
      )}
      <button disabled={disabled} title="PNG im Skin-Format, auf dem nur die leuchtenden Pixel zu sehen sind" onClick={() => file.current!.click()}>PNG laden</button>
      <input
        ref={file} type="file" accept="image/png,.png" hidden aria-label="Leucht-Skin-Datei"
        onChange={(e) => { const f = e.target.files?.[0]; e.target.value = ''; if (f) void importGlowSkin(f, node.id); }}
      />
    </div>
  );
}
