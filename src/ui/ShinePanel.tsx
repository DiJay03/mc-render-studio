import { useEffect, useState } from 'react';
import { LIGHT_PRESETS, presetProps } from '../core/lights';
import { updateNode } from '../core/doc';
import type { SceneNode } from '../core/nodes';
import { useStore } from '../core/store';
import { findGlow } from '../viewport/Shine';

const BLOCK_LIGHT = { shine: 6, aura: 0.45, auraSize: 1.6, flicker: 15, flame: 1, shineAuto: true };
const put = (id: string, props: SceneNode['props']) => useStore.getState().apply((d) => updateNode(d, id, { props: { ...d.nodes[id].props, ...props } }));

/** Fertige Leuchteffekte. Sie stellen nur die Regler darunter ein. */
export function ShinePresets({ node, locked }: { node: SceneNode; locked: boolean }) {
  const pick = (name: string) => put(node.id, presetProps(name, node.props, LIGHT_PRESETS[name]?.detect ? findGlow(node.id) : null));
  if (node.type === 'blocks') {
    const on = ['shine', 'aura', 'flame'].some((k) => (node.props[k] as number) > 0);
    return <div className="actions">
      <button disabled={locked} title="Laternen, Kerzen, Fackeln, Lava und andere leuchtende Blöcke geben Licht ab" onClick={() => put(node.id, BLOCK_LIGHT)}>Lichter einschalten</button>
      <button disabled={locked || !on} onClick={() => put(node.id, { shine: 0, aura: 0, flame: 0, flicker: 0 })}>Ausschalten</button>
    </div>;
  }
  return <>
    <div className="chips" role="group" aria-label="Leuchteffekte">
      {Object.entries(LIGHT_PRESETS).map(([k, p]) => <button key={k} disabled={locked} title={p.title} onClick={() => pick(k)}>{p.label}</button>)}
      <button disabled={locked} title="Alle Leuchteffekte dieses Objekts ausschalten" onClick={() => pick('off')}>Aus</button>
    </div>
    {'glowRange' in node.props && <div className="actions"><button disabled={locked} title="Liest Form und Farben des Modells und lässt nur das leuchten, was nach Licht aussieht" onClick={() => put(node.id, { ...findGlow(node.id), ...(!((node.props.glow as number) > 0) && { glow: 1.5 }) })}>Leuchtende Pixel finden</button></div>}
  </>;
}

/** Lässt den Regler `field` (0–100 %) in Echtzeit laufen. */
export function PlayRun({ node, field, seconds, locked }: { node: SceneNode; field: string; seconds: number; locked: boolean }) {
  const [playing, setPlaying] = useState(false), { id } = node;
  useEffect(() => {
    if (!playing) return;
    let frame = 0;
    const from = Number(useStore.getState().doc.nodes[id]?.props[field] ?? 0), start = performance.now();
    const step = () => {
      frame = requestAnimationFrame(step);
      const { dragBase, doc, setProp } = useStore.getState();
      // Beim Ziehen an etwas anderem wartet der Ablauf, sonst landet er in dessen Undo-Schritt.
      if (dragBase || !doc.nodes[id]) return;
      setProp(id, field, Math.round(((from + (performance.now() - start) / (seconds * 10)) % 100) * 10) / 10);
    };
    frame = requestAnimationFrame(step);
    return () => cancelAnimationFrame(frame);
  }, [playing, id, field, seconds]);
  return <div className="actions"><button aria-pressed={playing} disabled={locked} onClick={() => setPlaying(!playing)}>{playing ? 'Anhalten' : 'Abspielen'}</button></div>;
}
