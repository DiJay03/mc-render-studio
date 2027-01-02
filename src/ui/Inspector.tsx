import { isLocked } from '../core/doc';
import { tidyVec } from '../core/math';
import type { Part } from '../core/skin';
import { setScale } from '../core/transform';
import { NODE_DEFS, type Field, type PropValue, type SceneNode, type Vec3 } from '../core/nodes';
import { useEffect } from 'react';
import { ARMOR_KEYS } from '../core/armor';
import { ArmorPanel } from './armor';
import { OBJECT_LINE_KEYS } from '../core/lines';
import { FACE_KEYS } from '../core/face';
import { FacePanel } from './FacePanel';
import { MobFaceFor } from './MobFacePanel';
import { FogWalls } from './FogWalls';
import { ImageChoice, PackChoice } from './ImagePickers';
import { resolvePack, usePacks } from './packs';
import { PackPanel } from './PackPanel';
import { Section } from './Section';
import { useStore } from '../core/store';
import { characterOf, pivotOf } from '../core/character';
import { changeBody, changeEffect, changePlant } from '../core/kinds';
import { BuildPanel } from './BuildPanel';
import { CameraPanel } from './CameraPanel';
import { mobOf } from '../core/mobRig';
import { MobJoints, MobPanel } from './mobs';
import { PosePanel } from './PosePanel';
import { FieldRow } from './FieldRow';
import { LookPanel } from './LookPanel';
import { LinesPanel } from './LinesPanel';
import { ModelPanel } from './ModelPanel';
import { changeItem } from './items';
import { ItemPicker } from './ItemPicker';
import { GlowPicker, SkinPicker } from './SkinPicker';
import { PlayRun, ShinePresets } from './ShinePanel';
import { WorldPanel } from './WorldPanel';
import { NumberField } from './NumberField';

const tabs = [['object', 'Objekt'], ['world', 'Umgebung'], ['look', 'Look'], ['packs', 'Texturen']] as const;
/** Lange Listen werden nach Thema geteilt. */
const topicOf = (type: string, key: string) => (/^(castShadow|receiveShadow|shadowRes|shadowBias|softness)$/.test(key) && type !== 'shaft' ? 'Schatten' : /^(glow|glowRange|glowColor|glowSkin|halo|haloColor|shine|aura|auraSize|source|shineAuto|shineColor|shineShadow|flame|sparks|flicker|fxAt)$/.test(key) && !/^(shaft|cube)$/.test(type) ? 'Leuchten' : /^(enchanted|glint)/.test(key) ? 'Verzauberung' : /^ring\d/.test(key) ? 'Ringe der Sonne' : '');
export function Inspector() {
  const doc = useStore((s) => s.doc);
  const selection = useStore((s) => s.selection);
  const tab = useStore((s) => s.tab);
  const node = doc.nodes[selection[selection.length - 1]];
  // Wer unter „Umgebung“ oder „Texturen“ etwas anklickt, möchte dieses Objekt bearbeiten.
  const active = node?.id;
  useEffect(() => { if (active && ['world', 'packs'].includes(useStore.getState().tab)) useStore.getState().set({ tab: 'object' }); }, [active]);
  const shown = tab === 'object' && !node ? 'world' : tab;
  return (
    <section className="panel inspector" aria-label="Eigenschaften">
      <div className="tabs" role="tablist" aria-label="Bereich">
        {tabs.map(([key, label]) => <button key={key} role="tab" aria-selected={shown === key} disabled={key === 'object' && !node} title={key === 'object' && !node ? 'Erst etwas in der Szene auswählen' : undefined} onClick={() => useStore.getState().set({ tab: key })}>{label}</button>)}
      </div>
      {shown === 'look' ? <LookPanel /> : shown === 'packs' ? <PackPanel />
        : shown === 'object' && node ? <NodeInspector key={node.id} node={node} locked={isLocked(doc, node.id)} count={selection.length} /> : <WorldPanel />}
    </section>
  );
}

function NodeInspector({ node, locked, count }: { node: SceneNode; locked: boolean; count: number }) {
  const { apply, patchNode, setProp } = useStore.getState();
  const def = NODE_DEFS[node.type];
  const figure = characterOf(useStore((s) => s.doc), node.id);
  const bone = node.type === 'bone';
  // Körperteile zeigen den Abstand von ihrem Gelenk, damit 0 „an Ort und Stelle“ heißt.
  const zero: Vec3 = bone ? pivotOf(node.props.part as Part) : node.rig?.rest[0] ?? [0, 0, 0], offset = bone || !!node.rig;
  const mob = mobOf(useStore((s) => s.doc), node.id), joint = !!node.rig && node.type === 'group';
  const vec = (key: 'position' | 'rotation' | 'scale', label: string, step: number, unit?: string) => (
    <div className="vec">
      <span className="row-label">{label}</span>
      {(['x', 'y', 'z'] as const).map((axis, i) => (
        <NumberField
          key={axis} axis={axis} label={`${label} ${axis.toUpperCase()}`} value={key === 'position' && offset ? tidyVec([node.position[i] - zero[i], 0, 0])[0] : node[key][i]} step={step} unit={unit} disabled={locked}
          onChange={(n) => {
            const next = [...useStore.getState().doc.nodes[node.id][key]] as Vec3;
            next[i] = key === 'position' ? n + zero[i] : n;
            if (key === 'scale') apply((d) => setScale(d, node.id, next), `${node.id}.scale${i}`);
            else patchNode(node.id, { [key]: next }, `${key}${i}`);
          }}
        />
      ))}
    </div>
  );
  const change = (f: Field, v: PropValue) => {
    if (node.type === 'effect' && f.key === 'kind') apply((d) => changeEffect(d, node.id, v as string));
    else if (f.key === 'plant') apply((d) => changePlant(d, node.id, v as string));
    else if (f.key === 'phase') apply((d) => changeBody(d, node.id, v as string));
    else if (f.key === 'hold') apply((d) => changeItem(d, node.id, { hold: v }));
    else setProp(node.id, f.key, v);
  };
  // Ohne eigene Wahl gilt das Standard-Pack, dann wirkt auch die Gras- und Laubfarbe.
  const pack = resolvePack(String(node.props.pack ?? ''), usePacks((s) => s.standard));
  const shown = def.fields.filter((f) => !OBJECT_LINE_KEYS.has(f.key) && !(node.type === 'character' && (FACE_KEYS.has(f.key) || ARMOR_KEYS.has(f.key))) && (!f.showIf || f.showIf(node.type === 'blocks' ? { ...node.props, pack } : node.props)));
  const fields = shown.length > 0 && !bone && ['', 'Ringe der Sonne', 'Verzauberung', 'Leuchten', 'Schatten'].map((topic) => { const list = shown.filter((f) => topicOf(node.type, f.key) === topic); return list.length > 0 && (
    <Section key={topic} title={topic || def.label}>
      {topic === 'Leuchten' && 'shine' in node.props && <ShinePresets node={node} locked={locked} />}
      {list.map((f) => (
        <FieldRow key={f.key} field={f.key === 'biome' && f.kind === 'choice' && !node.biomes ? { ...f, options: f.options.filter((o) => o.value !== 'map') } : f} value={node.props[f.key]} disabled={locked} onChange={(v) => change(f, v)}>
          {f.kind === 'pack' && <PackChoice node={node} disabled={locked} />}
          {f.kind === 'asset' && (f.key === 'image' && node.type !== 'item' ? <ImageChoice node={node} disabled={locked} /> : f.key === 'image' ? <ItemPicker node={node} disabled={locked} /> : f.key === 'glowSkin' ? <GlowPicker node={node} disabled={locked} /> : <SkinPicker node={node} disabled={locked} />)}
        </FieldRow>
      ))}
      {list.some((f) => f.key === 'fxAt') && <PlayRun node={node} field="fxAt" seconds={4} locked={locked} />}
      {list.some((f) => f.key === 'glintAt') && <PlayRun node={node} field="glintAt" seconds={12} locked={locked} />}
    </Section>
  ); });
  return (
    <>
      <header className="panel-head"><h2>{node.name}</h2><span className="muted">{count > 1 ? `${count} ausgewählt` : node.mob ? 'Tier' : node.rig ? (joint ? 'Körperteil' : 'Würfel') : def.label}</span></header>
      {locked && <p className="note">Gesperrt. Zum Bearbeiten das Schloss in der Szene-Liste öffnen.</p>}
      {node.type === 'character' && fields}
      {node.type === 'character' && <LinesPanel node={node} locked={locked} />}
      {node.type === 'blocks' && <BuildPanel node={node} locked={locked} />}
      {node.type === 'character' && <ArmorPanel figure={node} locked={locked} />}
      {figure && (!bone || node.props.part === 'head') && <FacePanel figure={figure} locked={locked} />}
      {figure && <PosePanel figure={figure} bone={bone ? node : null} locked={locked}>
        {vec('position', 'Versatz', 0.02)}
        {vec('scale', 'Größe', 0.01)}
      </PosePanel>}
      {node.mob && <MobPanel node={node} locked={locked} />}
      {mob && (node.mob || joint) && <MobFaceFor mob={node.mob ? node : mob} part={joint ? node.id : null} locked={locked} />}
      {mob && joint && <MobJoints mob={mob} part={node} locked={locked}>
        {vec('position', 'Versatz', 0.02)}
        {vec('scale', 'Größe', 0.01)}
      </MobJoints>}
      {mob && node.type === 'cube' && <div className="actions"><button onClick={() => useStore.getState().select([node.parent!])}>Ganzes Körperteil</button><button onClick={() => useStore.getState().select([mob.id])}>Ganzes Tier</button></div>}
      {!bone && !joint && <Section title="Transformation">
        {vec('position', 'Position', 0.02)}
        {!node.props.aim && vec('rotation', 'Rotation', 0.5, '°')}
        {def.scalable && vec('scale', 'Größe', 0.01)}
      </Section>}
      {node.type !== 'character' && fields}
      {node.type !== 'character' && 'lines' in node.props && <LinesPanel node={node} locked={locked} />}
      {node.type === 'blocks' && <Section title="Nebelwände"><FogWalls /></Section>}
      {node.type === 'camera' && <CameraPanel node={node} locked={locked} />}
      {!bone && !node.rig && <ModelPanel node={node} locked={locked} />}
    </>
  );
}
