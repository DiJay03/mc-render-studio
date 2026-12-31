import { useRef } from 'react';
import type { PropValue } from '../core/nodes';
import { useStore } from '../core/store';
import { DOMES, GRADIENTS, PATTERNS, WORLD_GROUPS, type World } from '../core/world';
import { applyDome, bringIntoView, importBackdrop, matchLightToSky } from './backdrops';
import { Section } from './Section';
import { FieldRow } from './FieldRow';

const Chips = ({ label, list, apply = useStore.getState().setWorld }: { label: string; list: { name: string; value: Partial<World> }[]; apply?: (v: Partial<World>) => void }) => (
  <div className="chips" role="group" aria-label={label}>
    {list.map((p) => <button key={p.name} onClick={() => apply(p.value)}>{p.name}</button>)}
  </div>
);

export function WorldPanel() {
  const world = useStore((s) => s.doc.world);
  const { setWorld } = useStore.getState();
  const values = world as unknown as Record<string, PropValue>;
  return (
    <>
      <header className="panel-head"><h2>Umgebung</h2><span className="muted">Himmel, Licht, Hintergrund</span></header>
      {WORLD_GROUPS.map((g) => ({ ...g, fields: g.fields.filter((f) => !f.showIf || f.showIf(values)) })).filter((g) => g.fields.length).map((g) => (
        <Section key={g.label} title={g.label}>
          {g.fields.map((f) => (
            <FieldRow key={f.key} field={f} name={`${g.label} ${f.label}`} value={values[f.key]} onChange={(v) => setWorld({ [f.key]: v })}>
              {f.kind === 'asset' && <ImagePicker slot={f.key as 'image' | 'sky'} world={world} />}
            </FieldRow>
          ))}
          {g.label === 'Hintergrund' && world.backdrop === 'gradient' && <Chips label="Verläufe" list={GRADIENTS} />}
          {g.label === 'Hintergrund' && world.backdrop === 'dome' && <Chips label="Himmel" list={DOMES} apply={applyDome} />}
          {g.label === 'Formen' && <Chips label="Formen" list={PATTERNS} />}
          {g.label === 'Sonne am Himmel' && world.sunSize > 0 && <button className="wide" title="Rückt die Sonne nach rechts oben ins Kamerabild" onClick={() => bringIntoView('sun')}>Sonne ins Bild holen</button>}
          {g.label === 'Mond am Himmel' && world.moonSize > 0 && <button className="wide" title="Rückt den Mond nach links oben ins Kamerabild" onClick={() => bringIntoView('moon')}>Mond ins Bild holen</button>}
          {g.label === 'Umgebungslicht' && ((world.backdrop === 'sky' && world.sky) || world.backdrop === 'dome') && (
            <button className="wide" title="Übernimmt Farben und Sonnenrichtung aus dem Himmel" onClick={() => void matchLightToSky()}>Licht an Himmel anpassen</button>
          )}
        </Section>
      ))}
    </>
  );
}

function ImagePicker({ slot, world }: { slot: 'image' | 'sky'; world: World }) {
  const assets = useStore((s) => s.doc.assets);
  const file = useRef<HTMLInputElement>(null);
  const list = Object.entries(assets).filter(([, a]) => a.kind === 'backdrop');
  const label = slot === 'sky' ? 'Panorama' : 'Hintergrundbild';
  return (
    <div className="picker">
      {list.length > 0 && (
        <select aria-label={label} value={world[slot]} onChange={(e) => useStore.getState().setWorld({ [slot]: e.target.value })}>
          <option value="">Keins</option>
          {list.map(([id, a]) => <option key={id} value={id}>{a.name}</option>)}
        </select>
      )}
      <button onClick={() => file.current!.click()}>Datei laden</button>
      <input
        ref={file} type="file" accept={`.png,.jpg,.jpeg,.webp${slot === 'sky' ? ',.hdr' : ''}`} hidden aria-label={`${label}-Datei`}
        onChange={(e) => { const f = e.target.files?.[0]; e.target.value = ''; if (f) void importBackdrop(f, slot); }}
      />
    </div>
  );
}
