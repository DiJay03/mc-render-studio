import { useEffect, useMemo, useRef, useState } from 'react';
import { create } from 'zustand';
import { Matrix4 } from 'three';
import { boundsOf, updateNode } from '../core/doc';
import { drawIcon } from '../core/mobIcon';
import { MOB_GROUPS, MOBS, type MobEntry, type MobGroup } from '../core/mobNames';
import { looksOf, movesOf, newMob, setOption, valuesOf } from '../core/mobOptions';
import { buildRig, getMobPose, isPosed, jointsOf, mirrorMob, putMob, readMobPoses, resetMob, restOf, setMobPose, type MobPose } from '../core/mobRig';
import { mobPanels, mobPieces } from '../core/mobs';
import type { Field, PropValue, SceneNode, Vec3 } from '../core/nodes';
import { NO_PACK, packNameOf } from '../core/pack';
import type { PixelImage } from '../core/pixels';
import { useStore } from '../core/store';
import { FieldRow } from './FieldRow';
import { ensureGame, mobEnv, pickGame, useGame } from './game';
import { Icon } from './icons';
import { toDataUrl, usePacks } from './packs';
import { Slider } from './PosePanel';
import { PresetList } from './PresetList';
import { Section } from './Section';

const urls = new WeakMap<PixelImage, string>();
const dataOf = (i: PixelImage) => { let u = urls.get(i); if (!u) urls.set(i, (u = toDataUrl(i))); return u; };
const nameOf = (id: string) => MOBS.find((m) => m.id === id)?.label ?? id;

/** Setzt ein Wesen neben die Figuren der Szene. */
export async function spawnMob(id: string) {
  const look = newMob(id), pack = usePacks.getState().active, env = await mobEnv(pack), pieces = env && (await mobPieces(env, look));
  if (!pieces) throw new Error(`„${nameOf(id)}“ gibt es in der geladenen Minecraft-Version nicht.`);
  const { apply, select, set, doc: before } = useStore.getState(), rig = buildRig(pieces);
  const others = before.roots.filter((r) => { const n = before.nodes[r]; return n.visible && (n.type === 'character' || !!n.mob); }), crowd = boundsOf(before, others, new Matrix4()), home = others.length ? before.nodes[others[0]] : null;
  const made = putMob(before, look, pack, rig, dataOf, {}), box = boundsOf(made.doc, [made.id], new Matrix4());
  const position: Vec3 = [crowd && box ? crowd.max.x - box.min.x + 0.4 : 0, (home && before.nodes[home.id].type !== 'character' ? 0 : home?.position[1] ?? 0) + Math.max(0, -(box?.min.y ?? 0) - 0.05), home?.position[2] ?? 0].map((v) => Math.round(v * 100) / 100) as Vec3;
  apply(() => updateNode(made.doc, made.id, { position }));
  select([made.id]); set({ tab: 'object' });
}
/** Baut den Körper neu auf, nachdem sich das Aussehen geändert hat. Das Ergebnis gehört zum selben Schritt beim Rückgängigmachen. */
async function rebuild(id: string) {
  const mob = useStore.getState().doc.nodes[id]?.mob;
  if (!mob) return;
  const env = await mobEnv(mob.pack), pieces = env && (await mobPieces(env, mob.look)), { doc } = useStore.getState();
  // Inzwischen weiter verstellt oder rückgängig gemacht: Dann zählt der neuere Stand.
  if (!pieces || doc.nodes[id]?.mob?.look !== mob.look || doc.nodes[id].mob!.pack !== mob.pack) return;
  useStore.setState({ doc: putMob(doc, mob.look, mob.pack, buildRig(pieces), dataOf, { id }).doc });
}
export function reshape(id: string, patch: Partial<NonNullable<SceneNode['mob']>>): Promise<void> {
  useStore.getState().apply((d) => updateNode(d, id, { mob: { ...d.nodes[id].mob!, ...patch } }), `${id}.mob`);
  return rebuild(id).catch((e) => console.warn('Tier nicht lesbar', e));
}
/** Alle Tiere des Projekts bekommen die Bilder dieses Packs. */
export const packForMobs = (pack: string) => { for (const n of Object.values(useStore.getState().doc.nodes)) if (n.mob && n.mob.pack !== pack) void reshape(n.id, { pack }); };

/* ---------- Auswahl ---------- */
const useDialog = create<{ open: boolean }>()(() => ({ open: false }));
export const showMobs = () => useDialog.setState({ open: true });
/** Bilder je Minecraft-Version und Pack. null = gibt es dort nicht. */
const icons = new Map<string, Promise<string | null>>();
let drawing: Promise<unknown> = Promise.resolve();
function iconOf(id: string, version: string, pack: string): Promise<string | null> {
  const key = `${version}\n${pack}\n${id}`;
  let p = icons.get(key);
  if (!p) {
    // Nacheinander und mit Pausen, damit die Oberfläche flüssig bleibt.
    p = drawing.then(async () => { await new Promise((r) => setTimeout(r)); const env = await mobEnv(pack), panels = env ? await mobPanels(env, newMob(id)) : []; return panels.length ? toDataUrl(drawIcon(panels)) : null; }).catch(() => null);
    drawing = p; icons.set(key, p);
  }
  return p;
}
export function MobDialog() {
  const { open } = useDialog(), ref = useRef<HTMLDialogElement>(null), close = () => useDialog.setState({ open: false });
  useEffect(() => { if (open) ref.current?.showModal(); else ref.current?.close(); }, [open]);
  return <dialog ref={ref} className="gallery" aria-label="Tier oder Monster hinzufügen" onClose={close} onClick={(e) => { if (e.target === e.currentTarget) close(); }}>{open && <Zoo close={close} />}</dialog>;
}
function Zoo({ close }: { close: () => void }) {
  const { game, version, busy: loading } = useGame(), active = usePacks((s) => s.active);
  const [query, setQuery] = useState(''), [group, setGroup] = useState<MobGroup | 'all'>('all'), [found, setFound] = useState<Record<string, string | null>>({}), [busy, setBusy] = useState('');
  useEffect(() => { void ensureGame(); }, []);
  useEffect(() => {
    let alive = true;
    setFound({});
    if (game?.pack.code) for (const m of MOBS) void iconOf(m.id, version, active).then((i) => { if (alive) setFound((f) => ({ ...f, [m.id]: i })); });
    return () => { alive = false; };
  }, [game, version, active]);
  const q = query.trim().toLowerCase(), shown = MOBS.filter((m) => found[m.id] !== null && (q ? m.label.toLowerCase().includes(q) || m.id.replace(/_/g, ' ').includes(q) : group === 'all' || m.group === group));
  const pick = async (m: MobEntry) => { setBusy(m.id); try { await spawnMob(m.id); close(); } catch (e) { alert(e instanceof Error ? e.message : String(e)); } finally { setBusy(''); } };
  return (
    <div className="gallery-body">
      <header><h2>Tier oder Monster hinzufügen</h2><button className="icon-button plain" aria-label="Schließen" onClick={close}><Icon name="close" /></button></header>
      {!game?.pack.code ? (
        <div className="empty">
          <p>{loading ? 'Minecraft wird geladen …' : game ? `In Minecraft ${version} stehen die Körperformen noch nicht in der Datei.` : 'Dafür braucht das Programm deine Minecraft-Datei.'}</p>
          <p className="muted">Die Formen und Bilder der Tiere kommen aus deiner eigenen Installation, ab Version 1.17. Am besten klappt es mit Version 26 oder neuer. Die Datei bleibt auf deinem Rechner.</p>
          <button className="primary" disabled={loading} onClick={pickGame}>Minecraft-Datei wählen (.jar)</button>
        </div>
      ) : (
        <>
          <div className="gallery-tools">
            <label className="search"><Icon name="search" /><input autoFocus type="search" placeholder="Suchen, z. B. Kuh oder cow" aria-label="Tier suchen" value={query} onChange={(e) => setQuery(e.target.value)} /></label>
            <div className="segmented" role="group" aria-label="Gruppe">
              {(['all', ...Object.keys(MOB_GROUPS)] as (MobGroup | 'all')[]).map((g) => <button key={g} aria-pressed={group === g} onClick={() => { setGroup(g); setQuery(''); }}>{g === 'all' ? 'Alle' : MOB_GROUPS[g]}</button>)}
            </div>
          </div>
          <div className="thumbs mobs">
            {shown.map((m) => <button key={m.id} className="thumb" title={m.id} aria-label={m.label} disabled={!!busy} onClick={() => void pick(m)}><span>{found[m.id] && <img src={found[m.id]!} alt="" draggable={false} />}</span><small>{busy === m.id ? 'Kommt …' : m.label}</small></button>)}
            {!shown.length && <p className="muted">Nichts gefunden. Du kannst deutsch oder englisch suchen.</p>}
          </div>
        </>
      )}
    </div>
  );
}

/* ---------- Bearbeiten ---------- */
const AXES = ['Nicken', 'Drehen', 'Neigen'];
const wrapped = (n: number) => ((((n + 180) % 360) + 360) % 360) - 180;
/** Aussehen und Bewegung eines Tieres. */
export function MobPanel({ node, locked }: { node: SceneNode; locked: boolean }) {
  const { look, pack } = node.mob!, game = useGame((s) => s.game), { list, standard } = usePacks(), ready = !!game?.pack.code;
  const named = useMemo(() => !!game?.pack.code && game.pack.code.size('net/minecraft/client/model/geom/LayerDefinitions.class') > 0, [game]);
  const looks = looksOf(look.id), moves = movesOf(look.id, named), rows = (fields: Field[]) => { const values = valuesOf(look, fields); return fields.filter((f) => !f.showIf || f.showIf(values)).map((f) => <FieldRow key={f.key} field={f} value={values[f.key]} disabled={locked || !ready} onChange={(v: PropValue) => void reshape(node.id, { look: setOption(useStore.getState().doc.nodes[node.id].mob!.look, f, v) })} />); };
  const choices: Field = { key: 'pack', label: 'Texturen', kind: 'choice', default: '', options: [{ value: '', label: standard ? `Standard (${packNameOf(standard)})` : 'Minecraft' }, ...list.map((e) => ({ value: e.ref, label: e.name })), ...(standard || pack === NO_PACK ? [{ value: NO_PACK, label: 'Minecraft' }] : []), ...(pack && pack !== NO_PACK && !list.some((e) => e.ref === pack) ? [{ value: pack, label: `${packNameOf(pack)} (fehlt)` }] : [])] };
  return (
    <>
      <Section title={nameOf(look.id)}>
        {!ready && <p className="note">Zum Ändern des Aussehens bitte Minecraft unter „Texturen“ laden. Bewegen und Rendern geht auch so.</p>}
        {rows(looks)}
        <FieldRow field={choices} value={pack} disabled={locked || !ready} onChange={(v) => void reshape(node.id, { pack: v as string })} />
      </Section>
      {moves.length > 0 && <Section title="Bewegung"><p className="note">Stellt die Beine wie im Spiel. Was du von Hand gedreht hast, bleibt so.</p>{rows(moves)}</Section>}
      <MobJoints mob={node} part={null} locked={locked} />
    </>
  );
}
/** Körperteile auswählen, drehen, verschieben und vergrößern, wie bei den Figuren. */
export function MobJoints({ mob, part, locked, children }: { mob: SceneNode; part: SceneNode | null; locked: boolean; children?: React.ReactNode }) {
  const doc = useStore((s) => s.doc), { select, apply, patchNode } = useStore.getState(), joints = jointsOf(doc, mob.id);
  const turn = (i: number, n: number) => { const rotation = [...useStore.getState().doc.nodes[part!.id].rotation] as Vec3; rotation[i] = n; patchNode(part!.id, { rotation }, `rotation${i}`); };
  const rest = part?.rig?.rest[1];
  return (
    <>
      <Section title="Körperteile">
        <div className="chips" role="group" aria-label="Körperteil">
          {joints.map((j) => <button key={j.id} aria-pressed={part?.id === j.id} data-moved={isPosed(j) || undefined} onClick={() => select([j.id])}>{j.name}</button>)}
        </div>
        {part && AXES.map((name, i) => {
          // 0 heißt „wie im Spiel“, deshalb zeigen die Regler die Abweichung von der Grundhaltung.
          const by = Math.round((part.rotation[i] - rest![i]) * 1000) / 1000;
          return <Slider key={name} label={`${part.name} ${name}`} name={name} value={by} shown={wrapped(by)} locked={locked} onChange={(n) => turn(i, n + rest![i])} />;
        })}
        {part && children}
        {part
          ? <div className="actions"><button disabled={locked || !isPosed(part)} onClick={() => patchNode(part.id, restOf(part))}>Teil zurücksetzen</button><button onClick={() => select([mob.id])}>Ganzes Tier</button></div>
          : <p className="note">Körperteil hier oder im Bild anklicken, dann mit G verschieben, R drehen oder S skalieren. Noch ein Klick wählt den einzelnen Würfel. Entf löscht das Teil.</p>}
        {!part && <div className="actions"><button disabled={locked} title="Alle Teile wie im Spiel, gelöschte kommen zurück" onClick={() => { apply((d) => resetMob(d, mob.id)); void rebuild(mob.id); }}>Alles zurücksetzen</button></div>}
      </Section>
      {!part && joints.length > 1 && (
        <PresetList<MobPose>
          key={mob.mob!.look.id} storageKey={`mc-render-studio.mobposes.${mob.mob!.look.id}`} what="Pose" plural="Posen" locked={locked} builtin={[{ name: 'Grundhaltung', value: {} }]}
          read={readMobPoses} current={() => getMobPose(useStore.getState().doc, mob.id)} onApply={(pose) => apply((d) => setMobPose(d, mob.id, pose))}
          extra={<button disabled={locked} onClick={() => apply((d) => mirrorMob(d, mob.id))}>Spiegeln</button>}
        />
      )}
    </>
  );
}
