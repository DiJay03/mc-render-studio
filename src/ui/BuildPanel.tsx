import { useMemo, useRef } from 'react';
import { germanName } from '../core/gallery';
import { guessOrigin } from '../core/packBlocks';
import { BLOCKS, BRUSHES, LANDS, originOfCell, type Brush, type BuildMode, type Cells } from '../core/blocks';
import { updateNode } from '../core/doc';
import type { SceneNode } from '../core/nodes';
import { putUnderFigure } from '../core/terrain';
import { useStore } from '../core/store';
import { blockIcon, importBlock } from './blocks';
import { BlockPanel } from './BlockPanel';
import { Row } from './FieldRow';
import { chooseBlock } from './fromPack';
import { biomeOf, useBlockIcons } from './packs';
import { useGame } from './game';
import { Section } from './Section';

const MODES: Record<BuildMode, string> = { add: 'Setzen', paint: 'Ersetzen', remove: 'Entfernen' };

/** Baumodus, Pinsel, Blockauswahl und Grundlagen. */
export function BuildPanel({ node, locked }: { node: SceneNode; locked: boolean }) {
  const gameRef = useGame((s) => s.game?.ref ?? '');
  const building = useStore((s) => s.building === node.id);
  const build = useStore((s) => s.build);
  const assets = useStore((s) => s.doc.assets);
  const file = useRef<HTMLInputElement>(null);
  const { apply, set } = useStore.getState();
  const change = (patch: Partial<typeof build>) => set({ build: { ...build, ...patch } });
  const fill = (cells: Cells) => apply((d) => updateNode(d, node.id, { cells, cracks: undefined, things: undefined, biomes: undefined }));
  // Blöcke mit eigenem Namen im Spiel, die schon benutzt werden, stehen ebenfalls in der Palette.
  const extra = useMemo(() => {
    const seen = new Map<string, string>();
    for (const c of [build.block, ...new Set(Object.values(node.cells!))]) { const o = c.split('|')[2]; if (o) { const id = o.replace(/\[.*/, ''); if (!seen.has(id) && !Object.keys(BLOCKS).some((b) => guessOrigin(b) === id)) seen.set(id, c); } }
    return [...seen.values()].slice(0, 60);
  }, [node.cells, build.block]);
  const icons = useBlockIcons((node.props.pack as string) || (node.props.models === 'game' ? gameRef : ''), biomeOf(node), [...Object.keys(BLOCKS), ...extra]);
  const own = Object.entries(assets).filter(([, a]) => a.kind === 'block');
  const pick = (block: string, label: string, src: string) => (
    <button key={block} title={label} aria-label={label} aria-pressed={build.block === block} disabled={locked} onClick={() => { change({ block, mode: build.mode === 'remove' ? 'add' : build.mode }); if (!building) set({ building: node.id }); }}>
      <img src={src} alt="" draggable={false} />
    </button>
  );
  return (
    <>
     {!building && <BlockPanel node={node} locked={locked} />}
     <Section title="Bauen">
      <div className="actions"><button className={building ? undefined : 'primary'} aria-pressed={building} disabled={locked} title="B" onClick={() => set({ building: building ? null : node.id })}>{building ? 'Baumodus beenden' : 'Baumodus starten'}</button></div>
      <div className="actions">
        {(Object.keys(MODES) as BuildMode[]).map((m) => <button key={m} aria-pressed={build.mode === m} disabled={locked} onClick={() => change({ mode: m })}>{MODES[m]}</button>)}
      </div>
      <Row label="Pinsel">
        <select aria-label="Pinsel" value={build.brush} disabled={locked} onChange={(e) => change({ brush: e.target.value as unknown as Brush })}>
          {Object.entries(BRUSHES).map(([k, label]) => <option key={k} value={k}>{label}</option>)}
        </select>
      </Row>
      <div className="palette" role="group" aria-label="Blöcke">
        {Object.entries(BLOCKS).map(([k, b]) => pick(k, b.label, icons[k] ?? blockIcon(k)))}
        {extra.map((c) => pick(c, germanName(originOfCell(c)!), icons[c] ?? blockIcon('stone')))}
        {own.map(([id, a]) => pick(id, a.name, a.data))}
      </div>
      <div className="actions"><button className="accent" disabled={locked} onClick={() => chooseBlock(node.id)}>Block aus Texturepack …</button><button disabled={locked} onClick={() => file.current!.click()}>Aus PNG</button></div>
      <input ref={file} type="file" accept="image/png,.png" hidden aria-label="Block-Datei" onChange={(e) => { const f = e.target.files?.[0]; e.target.value = ''; if (f) void importBlock(f); }} />
      <div className="actions"><button disabled={locked} title="Hebt oder senkt diese Blöcke, bis die Figur darauf steht. Vorher mit G waagerecht verschieben." onClick={() => {
        const d = putUnderFigure(useStore.getState().doc, node.id);
        if (d) apply(() => d); else alert('Unter der Figur ist kein freier Platz in diesen Blöcken. Bitte die Blöcke zuerst mit G waagerecht unter die Figur schieben.');
      }}>Höhe an Figur anpassen</button></div>
     </Section>
     <Section title="Grundlage (ersetzt alle Blöcke)">
      <div className="chips">
        {LANDS.map((l) => <button key={l.name} disabled={locked} onClick={() => fill(l.build())}>{l.name}</button>)}
        <button disabled={locked} onClick={() => fill({})}>Leer</button>
      </div>
     </Section>
    </>
  );
}
