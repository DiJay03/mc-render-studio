import { useEffect, useMemo, useState } from 'react';
import { addHidden, changeState, stateLabel, valueLabel, type StateOptions } from '../core/blockStates';
import { originOfCell } from '../core/blocks';
import { CRACK_STEPS, setCrack } from '../core/cracks';
import { updateNode } from '../core/doc';
import { germanName } from '../core/gallery';
import { ModelBook } from '../core/models';
import type { SceneNode } from '../core/nodes';
import { parseOrigin } from '../core/packBlocks';
import { activeCell, useStore } from '../core/store';
import { NumberRow, Row } from './FieldRow';
import { blockOptions, useGame } from './game';
import { Section } from './Section';

const NONE: StateOptions = {};
/** Der einzelne Block, der im Bild angeklickt wurde: Risse und Zustände. */
export function BlockPanel({ node, locked }: { node: SceneNode; locked: boolean }) {
  const key = useStore(activeCell), game = useGame((s) => s.game), { apply, set, setProp } = useStore.getState();
  const origin = key ? originOfCell(node.cells![key]) : null, [id, props] = useMemo(() => (origin ? parseOrigin(origin) : ['', {}]), [origin]);
  const pack = node.props.pack as string, want = `${id}\n${pack}`, [loaded, setLoaded] = useState<{ want: string; options: StateOptions }>({ want: '', options: NONE });
  useEffect(() => {
    if (!id || !game) return;
    let alive = true;
    void blockOptions(pack, id).then((options) => { if (alive) setLoaded({ want, options }); });
    return () => { alive = false; };
  }, [want, game]);
  if (!key) return <Section title="Einzelner Block"><p className="note">Klicke im Bild auf einen Block dieses Baus. Dann kannst du ihn „anbrechen“ wie beim Abbauen oder seinen Zustand ändern, zum Beispiel eine Tür öffnen.</p></Section>;
  const options = loaded.want === want ? addHidden(id, props, loaded.options) : NONE, real = node.props.models === 'game', crack = node.cracks?.[key];
  const write = (prop: string, value: string) => apply((d) => updateNode(d, node.id, { cells: changeState(d.nodes[node.id].cells!, key, prop, value) }));
  return (
    <Section title={id ? germanName(id.replace(/^.*\//, '')) : 'Eigener Block'}>
      <Row label="Abbauen"><NumberRow field={{ key: 'crack', label: 'Abbauen', kind: 'number', default: 0, min: 0, max: CRACK_STEPS, step: 1 }} value={crack === undefined ? 0 : crack + 1} name="Abbauen" disabled={locked} onChange={(n) => apply((d) => updateNode(d, node.id, { cracks: setCrack(d.nodes[node.id].cracks, key, n < 1 ? null : Math.round(n) - 1) }), `${node.id}.crack${key}`)} /></Row>
      {real && Object.entries(options).map(([prop, values]) => {
        const now = values.includes(props[prop]) ? props[prop] : ModelBook.usual(values), yes = values.length === 2 && values.includes('true');
        return (
          <Row key={prop} label={stateLabel(prop)}>
            {yes ? <input type="checkbox" className="switch" aria-label={stateLabel(prop)} checked={now === 'true'} disabled={locked} onChange={(e) => write(prop, String(e.target.checked))} />
              : <select aria-label={stateLabel(prop)} value={now} disabled={locked} onChange={(e) => write(prop, e.target.value)}>{values.map((v) => <option key={v} value={v}>{valueLabel(v)}</option>)}</select>}
          </Row>
        );
      })}
      {id && !game && <p className="note">Für Zustände wie offen, brennend oder gewachsen braucht das Programm deine Minecraft-Datei (Reiter „Texturen“).</p>}
      {id && game && !real && <><p className="note">Zustände zeigt der Bau nur in der Darstellung „Wie in Minecraft“.</p><div className="actions"><button disabled={locked} onClick={() => setProp(node.id, 'models', 'game')}>Wie in Minecraft darstellen</button></div></>}
      {real && game && loaded.want === want && !Object.keys(options).length && <p className="note">Dieser Block sieht im Spiel immer gleich aus.</p>}
      <div className="actions">
        {node.cracks && <button disabled={locked} onClick={() => apply((d) => updateNode(d, node.id, { cracks: undefined }))}>Alle Risse entfernen</button>}
        <button onClick={() => set({ cell: null })}>Ganzer Bau</button>
      </div>
    </Section>
  );
}
