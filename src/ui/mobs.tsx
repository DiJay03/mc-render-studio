import { useEffect, useMemo, useRef, useState } from 'react';
import { create } from 'zustand';
import { Matrix4 } from 'three';
import { boundsOf, updateNode } from '../core/doc';
import { drawIcon } from '../core/mobIcon';
import { MOB_GROUPS, MOBS, type MobEntry, type MobGroup } from '../core/mobNames';
import { animOf, animsOf, type Anim } from '../core/mobAnims';
import { canBeYoung, kindsOf, looksOf, movesOf, newMob, setOption, valuesOf } from '../core/mobOptions';
import type { Mob } from '../core/mobs';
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
import { ToolKeys } from './SettingsDialog';

const urls = new WeakMap<PixelImage, string>();
const dataOf = (i: PixelImage) => { let u = urls.get(i); if (!u) urls.set(i, (u = toDataUrl(i))); return u; };
const nameOf = (id: string) => MOBS.find((m) => m.id === id)?.label ?? id;

/** Setzt ein Wesen neben die Figuren der Szene. */
export async function spawnMob(look: Mob) {
  const { id } = look, pack = usePacks.getState().active, env = await mobEnv(pack), pieces = env && (await mobPieces(env, look));
  if (!pieces) throw new Error(`„${nameOf(id)}“ gibt es in der geladenen Minecraft-Version nicht.`);
  const { apply, select, set, doc: before } = useStore.getState(), rig = buildRig(pieces);
  const others = before.roots.filter((r) => { const n = before.nodes[r]; return n.visible && (n.type === 'character' || !!n.mob); }), crowd = boundsOf(before, others, new Matrix4()), home = others.length ? before.nodes[others[0]] : null;
  const made = putMob(before, look, pack, rig, dataOf, {}, pieces.fx), box = boundsOf(made.doc, [made.id], new Matrix4());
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
  useStore.setState({ doc: putMob(doc, mob.look, mob.pack, buildRig(pieces), dataOf, { id }, pieces.fx).doc });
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
function iconOf(look: Mob, version: string, pack: string): Promise<string | null> {
  const key = `${version}\n${pack}\n${JSON.stringify(look)}`;
  let p = icons.get(key);
  if (!p) {
    // Nacheinander und mit Pausen, damit die Oberfläche flüssig bleibt.
    p = drawing.then(async () => { await new Promise((r) => setTimeout(r)); const env = await mobEnv(pack), panels = env ? await mobPanels(env, look) : []; return panels.length ? toDataUrl(drawIcon(panels)) : null; }).catch(() => null);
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
  const [query, setQuery] = useState(''), [group, setGroup] = useState<MobGroup | 'all'>('all'), [found, setFound] = useState<Record<string, string | null>>({}), [busy, setBusy] = useState(''), [open, setOpen] = useState<MobEntry | null>(null);
  useEffect(() => { void ensureGame(); }, []);
  useEffect(() => {
    let alive = true;
    setFound({});
    if (game?.pack.code) for (const m of MOBS) void iconOf(newMob(m.id), version, active).then((i) => { if (alive) setFound((f) => ({ ...f, [m.id]: i })); });
    return () => { alive = false; };
  }, [game, version, active]);
  const q = query.trim().toLowerCase(), shown = MOBS.filter((m) => found[m.id] !== null && (q ? m.label.toLowerCase().includes(q) || m.id.replace(/_/g, ' ').includes(q) : group === 'all' || m.group === group));
  const pick = async (look: Mob, key: string) => { setBusy(key); try { await spawnMob(look); close(); } catch (e) { alert(e instanceof Error ? e.message : String(e)); } finally { setBusy(''); } };
  return (
    <div className="gallery-body">
      <header><h2>{open ? open.label : 'Tier oder Monster hinzufügen'}</h2><button className="icon-button plain" aria-label="Schließen" onClick={close}><Icon name="close" /></button></header>
      {!game?.pack.code ? (
        <div className="empty">
          <p>{loading ? 'Minecraft wird geladen …' : game ? `In Minecraft ${version} stehen die Körperformen noch nicht in der Datei.` : 'Dafür braucht das Programm deine Minecraft-Datei.'}</p>
          <p className="muted">Die Formen und Bilder der Tiere kommen aus deiner eigenen Installation, ab Version 1.17. Am besten klappt es mit Version 26 oder neuer. Die Datei bleibt auf deinem Rechner.</p>
          <button className="primary" disabled={loading} onClick={pickGame}>Minecraft-Datei wählen (.jar)</button>
        </div>
      ) : open ? <Kinds mob={open} version={version} pack={active} busy={busy} pick={pick} back={() => setOpen(null)} /> : (
        <>
          <div className="gallery-tools">
            <label className="search"><Icon name="search" /><input autoFocus type="search" placeholder="Suchen, z. B. Kuh oder cow" aria-label="Tier suchen" value={query} onChange={(e) => setQuery(e.target.value)} /></label>
            <div className="segmented" role="group" aria-label="Gruppe">
              {(['all', ...Object.keys(MOB_GROUPS)] as (MobGroup | 'all')[]).map((g) => <button key={g} aria-pressed={group === g} onClick={() => { setGroup(g); setQuery(''); }}>{g === 'all' ? 'Alle' : MOB_GROUPS[g]}</button>)}
            </div>
          </div>
          <div className="thumbs mobs">
            {shown.map((m) => <button key={m.id} className="thumb" title={m.id} aria-label={m.label} disabled={!!busy} onClick={() => (kindsOf(m.id) ? setOpen(m) : void pick(newMob(m.id), m.id))}>{kindsOf(m.id) && <b className="count">{kindsOf(m.id)!.options.length} Arten</b>}<span>{found[m.id] && <img src={found[m.id]!} alt="" draggable={false} />}</span><small>{busy === m.id ? 'Kommt …' : m.label}</small></button>)}
            {!shown.length && <p className="muted">Nichts gefunden. Du kannst deutsch oder englisch suchen.</p>}
          </div>
        </>
      )}
    </div>
  );
}

/** Alle Arten eines Tieres mit Bild. Was die geladene Version nicht kennt, fehlt. */
function Kinds({ mob, version, pack, busy, pick, back }: { mob: MobEntry; version: string; pack: string; busy: string; pick: (look: Mob, key: string) => Promise<void>; back: () => void }) {
  const [young, setYoung] = useState(false), [found, setFound] = useState<Record<string, string | null>>({}), field = kindsOf(mob.id)!;
  const kinds = useMemo(() => {
    const start = young ? { ...newMob(mob.id), baby: true } : newMob(mob.id);
    return field.options.map((o) => ({ key: String(o.value) || 'normal', label: o.label, look: setOption(start, field, o.value) }));
  }, [mob, young, field.key]);
  useEffect(() => {
    let alive = true;
    setFound({});
    for (const k of kinds) void iconOf(k.look, version, pack).then((i) => { if (alive) setFound((f) => ({ ...f, [k.key]: i })); });
    return () => { alive = false; };
  }, [kinds, version, pack]);
  // Kennt die Version eine Art nicht, zeigt sie das gewöhnliche Tier. Gleiche Bilder stehen deshalb nur einmal da.
  const seen = new Set<string>(), shown = kinds.filter(({ key }) => { const i = found[key]; if (i === null || (i && field.key === 'kind' && mob.id !== 'salmon' && seen.has(i))) return false; if (i) seen.add(i); return true; });
  return (
    <>
      <div className="gallery-tools kinds">
        <button onClick={back}><Icon name="chevron" />Alle Tiere</button>
        {canBeYoung(mob.id) && <label className="check"><input type="checkbox" checked={young} onChange={(e) => setYoung(e.target.checked)} />Jungtier</label>}
        <span className="muted">{field.label} wählen. Lässt sich später unter „Objekt“ ändern.</span>
      </div>
      <div className="thumbs mobs">
        {shown.map((k) => <button key={k.key} className="thumb" aria-label={`${mob.label}: ${k.label}`} disabled={!!busy} onClick={() => void pick(k.look, k.key)}><span>{found[k.key] && <img src={found[k.key]!} alt="" draggable={false} />}</span><small>{busy === k.key ? 'Kommt …' : k.label}</small></button>)}
      </div>
    </>
  );
}

/* ---------- Bearbeiten ---------- */
const AXES = ['Nicken', 'Drehen', 'Neigen'];
const wrapped = (n: number) => ((((n + 180) % 360) + 360) % 360) - 180;
const SOILS: Field = { key: 'ground', label: 'Boden', kind: 'choice', default: 'deepslate', options: Object.entries({ deepslate: 'Tiefenschiefer', sculk: 'Sculk', grass_block: 'Gras', dirt: 'Erde', stone: 'Stein', sand: 'Sand', gravel: 'Kies', snow_block: 'Schnee', oak_planks: 'Holz', netherrack: 'Netherrack', end_stone: 'Endstein' }).map(([value, label]) => ({ value, label })) };
/** Animation aussuchen, mit dem Regler an eine Stelle fahren oder abspielen. */
function Motion({ node, list, now, locked }: { node: SceneNode; list: Anim[]; now: Anim | undefined; locked: boolean }) {
  const { look } = node.mob!, { id } = node, [playing, setPlaying] = useState(false), length = now ? now.length / 20 : 0;
  const put = (v: NonNullable<Mob['v']>) => { const m = useStore.getState().doc.nodes[id]?.mob; return m ? reshape(id, { look: { ...m.look, v: { ...m.look.v, ...v } } }) : Promise.resolve(); };
  useEffect(() => setPlaying(false), [now?.id]);
  useEffect(() => {
    if (!playing || !now) return;
    let alive = true;
    const at = Number(useStore.getState().doc.nodes[id]?.mob?.look.v?.frame ?? 0), from = now.loop || at < length - 0.02 ? at : 0, start = performance.now();
    void (async () => {
      while (alive) {
        await new Promise((r) => requestAnimationFrame(r));
        // Beim Ziehen an etwas anderem wartet die Animation, sonst landet sie in dessen Undo-Schritt.
        if (!alive || useStore.getState().dragBase) continue;
        const t = from + (performance.now() - start) / 1000, end = !now.loop && t >= length;
        await put({ frame: Math.round((now.loop ? t % length : Math.min(t, length)) * 1000) / 1000 });
        if (end) { setPlaying(false); break; }
      }
    })();
    return () => { alive = false; };
  }, [playing, id, now]);
  const choice: Field = { key: 'anim', label: 'Animation', kind: 'choice', default: '', options: [{ value: '', label: 'Keine' }, ...list.map((a) => ({ value: a.id, label: a.label }))] };
  const pick = (v: PropValue) => { const m = useStore.getState().doc.nodes[id].mob!, { anim, frame, ...rest } = m.look.v ?? {}; void reshape(id, { look: { ...m.look, v: v ? { ...rest, anim: String(v), frame: 0 } : rest } }); };
  return (
    <>
      <FieldRow field={choice} value={now?.id ?? ''} disabled={locked} onChange={pick} />
      {now && <>
        <FieldRow field={{ key: 'frame', label: 'Ablauf', kind: 'number', default: 0, min: 0, max: length, step: 0.01, unit: ' s', even: true }} value={Math.min(length, Number(look.v?.frame ?? 0))} disabled={locked} onChange={(v) => { setPlaying(false); void put({ frame: v as number }); }} />
        {now.fx && <FieldRow field={{ key: 'fx', label: 'Partikel', kind: 'bool', default: true }} value={look.v?.fx !== 0} disabled={locked} onChange={(v) => void put({ fx: v ? 1 : 0 })} />}
        {now.ground && look.v?.fx !== 0 && <FieldRow field={SOILS} value={String(look.v?.ground ?? 'deepslate')} disabled={locked} onChange={(v) => void put({ ground: String(v) })} />}
        <div className="actions"><button aria-pressed={playing} disabled={locked} onClick={() => setPlaying(!playing)}>{playing ? 'Anhalten' : 'Abspielen'}</button></div>
      </>}
    </>
  );
}
/** Aussehen und Bewegung eines Tieres. */
export function MobPanel({ node, locked }: { node: SceneNode; locked: boolean }) {
  const { look, pack } = node.mob!, game = useGame((s) => s.game), { list, standard } = usePacks(), ready = !!game?.pack.code;
  const named = useMemo(() => !!game?.pack.code && game.pack.code.size('net/minecraft/client/model/geom/LayerDefinitions.class') > 0, [game]);
  const anims = animsOf(look, named), anim = animOf(look, named), looks = looksOf(look.id), moves = movesOf(look.id, named), rows = (fields: Field[]) => { const values = valuesOf(look, fields); return fields.filter((f) => !f.showIf || f.showIf(values)).map((f) => <FieldRow key={f.key} field={f} value={values[f.key]} disabled={locked || !ready} onChange={(v: PropValue) => void reshape(node.id, { look: setOption(useStore.getState().doc.nodes[node.id].mob!.look, f, v) })} />); };
  const choices: Field = { key: 'pack', label: 'Texturen', kind: 'choice', default: '', options: [{ value: '', label: standard ? `Standard (${packNameOf(standard)})` : 'Minecraft' }, ...list.map((e) => ({ value: e.ref, label: e.name })), ...(standard || pack === NO_PACK ? [{ value: NO_PACK, label: 'Minecraft' }] : []), ...(pack && pack !== NO_PACK && !list.some((e) => e.ref === pack) ? [{ value: pack, label: `${packNameOf(pack)} (fehlt)` }] : [])] };
  return (
    <>
      <Section title={nameOf(look.id)}>
        {!ready && <p className="note">Zum Ändern des Aussehens bitte Minecraft unter „Texturen“ laden. Bewegen und Rendern geht auch so.</p>}
        {rows(looks)}
        <FieldRow field={choices} value={pack} disabled={locked || !ready} onChange={(v) => void reshape(node.id, { pack: v as string })} />
      </Section>
      {ready && anims.length > 0 && <Section title="Animation"><Motion node={node} list={anims} now={anim} locked={locked} />{!named && <p className="note">Alle Animationen aus dem Spiel gibt es mit einer Minecraft-Datei ab Version 26.</p>}</Section>}
      {moves.length > 0 && !anim && <Section title="Bewegung"><p className="note">Stellt die Beine wie im Spiel. Was du von Hand gedreht hast, bleibt so.</p>{rows(moves)}</Section>}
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
          : <p className="note">Körperteil hier oder im Bild anklicken, dann mit <ToolKeys />. Noch ein Klick wählt den einzelnen Würfel. Entf löscht das Teil.</p>}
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
