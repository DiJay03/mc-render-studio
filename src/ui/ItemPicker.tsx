import { useRef } from 'react';
import { BUILTIN_ITEMS, builtinItem, guessHold, holdFor } from '../core/items';
import type { SceneNode } from '../core/nodes';
import { chooseFromPack } from './fromPack';
import { PixelPreview } from './ImagePickers';
import { usePacks } from './packs';
import { useGame } from './game';
import { SourceRows } from './sources';
import { useStore } from '../core/store';
import { changeItem, importItem, loadItem, templateProps, useItemImage } from './items';

/** Vorlage oder eigenes PNG, mit Vorschau. */
export function ItemPicker({ node, disabled }: { node: SceneNode; disabled: boolean }) {
  const assets = useStore((s) => s.doc.assets);
  const { apply } = useStore.getState(), hasPack = [usePacks((s) => !!s.active), useGame((s) => !!s.game)].some(Boolean);
  const file = useRef<HTMLInputElement>(null);
  const asset = node.props.image as string, template = node.props.template as string;
  const loaded = useItemImage(assets[asset]?.data);
  const image = asset ? loaded : builtinItem(template, node.props.color as string);

  const pick = async (v: string) => {
    if (v.startsWith('builtin:')) return apply((d) => changeItem(d, node.id, templateProps(v.slice(8), template)));
    const image = await loadItem(assets[v].data), hold = assets[v].from ? holdFor(assets[v].from!.entry, image) : guessHold(image);
    if (useStore.getState().doc.nodes[node.id]) apply((d) => changeItem(d, node.id, { image: v, hold }));
  };
  // Bilder aus Packs stehen nur dabei, solange etwas sie benutzt. Sonst füllt jeder ausprobierte Zustand die Liste.
  const used = useStore((s) => Object.values(s.doc.nodes).filter((n) => n.type === 'item').map((n) => n.props.image).join());
  const own = Object.entries(assets).filter(([id, a]) => a.kind === 'item' && (!a.from || used.includes(id)));
  return (
    <div className="with-source">
    <div className="skin">
      <PixelPreview image={image} />
      <div>
        <select aria-label="Item" value={asset || `builtin:${template}`} disabled={disabled} onChange={(e) => void pick(e.target.value)}>
          {(!hasPack || !asset) && <optgroup label="Einfache Vorlagen">{Object.entries(BUILTIN_ITEMS).map(([k, b]) => <option key={k} value={`builtin:${k}`}>{b.label}</option>)}</optgroup>}
          {own.length > 0 && <optgroup label="Eigene">{own.map(([id, a]) => <option key={id} value={id}>{a.name}</option>)}</optgroup>}
        </select>
        <button className="accent" disabled={disabled} onClick={() => chooseFromPack(node.id)}>Aus Texturepack …</button>
        <button disabled={disabled} onClick={() => file.current!.click()}>PNG laden</button>
      </div>
      <input
        ref={file} type="file" accept="image/png,.png" hidden aria-label="Item-Datei"
        onChange={(e) => { const f = e.target.files?.[0]; e.target.value = ''; if (f) void importItem(f, node.id); }}
      />
    </div>
    <SourceRows node={node} disabled={disabled} />
    </div>
  );
}
