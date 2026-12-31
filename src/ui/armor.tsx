import { useEffect, useState } from 'react';
import { ARMOR_FIELDS, armorSkin, armorTextures, drawnArmor, MATERIALS, SLOTS, wearsArmor, type Material } from '../core/armor';
import { updateNode } from '../core/doc';
import type { SceneNode } from '../core/nodes';
import type { SkinPixels } from '../core/skin';
import { useStore } from '../core/store';
import { contentChanged } from '../render/stage';
import { FieldRow } from './FieldRow';
import { PackChoice } from './ImagePickers';
import { usePack, usePacks, type OpenPack } from './packs';
import { Section } from './Section';

const made = new WeakMap<OpenPack, Map<string, Promise<SkinPixels | null>>>();
function fromPack(pack: OpenPack, material: Material, legs: boolean, color: string): Promise<SkinPixels | null> {
  const cache = made.get(pack) ?? new Map<string, Promise<SkinPixels | null>>(), tint = material === 'leather' ? color : null, key = [material, legs, tint].join();
  made.set(pack, cache);
  let p = cache.get(key);
  if (!p) {
    p = (async () => {
      const found = armorTextures(material, legs).find((t) => pack.has(t.base)), image = found && (await pack.image(found.base));
      return image ? armorSkin(image, found.over ? await pack.image(found.over) : null, tint) : null;
    })();
    cache.set(key, p);
    if (cache.size > 60) cache.delete(cache.keys().next().value!);
  }
  return p;
}
/** Bild eines Rüstungsteils; null, solange das Texturepack lädt. Fehlt es darin, gilt die eigene Zeichnung. */
export function useArmorSkin(ref: string, material: Material, legs: boolean, color: string): SkinPixels | null {
  const pack = usePack(ref), [state, set] = useState<{ pack: OpenPack; material: Material; skin: SkinPixels | null }>();
  useEffect(() => {
    if (!pack) return;
    let alive = true;
    void fromPack(pack, material, legs, color).catch(() => null).then((skin) => { if (alive) { set({ pack, material, skin }); contentChanged(); } });
    return () => { alive = false; };
  }, [pack, material, legs, color]);
  if (ref && pack === undefined) return null;
  if (!pack) return drawnArmor(material, legs, color);
  // Beim Ziehen an der Lederfarbe bleibt das letzte Bild stehen, bis das neue fertig ist.
  return state?.pack === pack && state.material === material ? state.skin ?? drawnArmor(material, legs, color) : null;
}

export function ArmorPanel({ figure, locked }: { figure: SceneNode; locked: boolean }) {
  const active = usePacks((s) => s.active), p = figure.props;
  // Wer zum ersten Mal etwas anzieht, bekommt die Bilder des aktiven Texturepacks.
  const wear = (props: SceneNode['props']) => useStore.getState().apply((d) => { const now = d.nodes[figure.id].props; return updateNode(d, figure.id, { props: { ...now, ...(!wearsArmor(now) && active && { armorPack: active }), ...props } }); }, Object.keys(props).length === 1 ? `${figure.id}.${Object.keys(props)[0]}` : undefined);
  const all = (m: string) => wear(Object.fromEntries(Object.keys(SLOTS).map((s) => [s, m])));
  return (
    <Section title="Rüstung">
      <div className="chips" role="group" aria-label="Ganze Rüstung">
        {[['none', 'Ausziehen'] as const, ...Object.entries(MATERIALS)].map(([m, label]) => <button key={m} disabled={locked} aria-pressed={m !== 'none' && Object.keys(SLOTS).every((s) => p[s] === m)} onClick={() => all(m)}>{label}</button>)}
      </div>
      {ARMOR_FIELDS.filter((f) => !f.showIf || f.showIf(p)).map((f) => (
        <FieldRow key={f.key} field={f} name={`Rüstung: ${f.label}`} value={p[f.key]} disabled={locked} onChange={(v) => wear({ [f.key]: v })}>
          {f.kind === 'pack' && <PackChoice node={figure} disabled={locked} prop="armorPack" />}
        </FieldRow>
      ))}
    </Section>
  );
}
