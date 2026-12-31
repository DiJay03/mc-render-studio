import { useStore } from '../core/store';
import { activatePack, applyPackToAll, pickPack, removePack, useMissingPacks, usePacks } from './packs';
import { Section } from './Section';
import { Icon } from './icons';

/** Hochgeladene Texturepacks verwalten. */
export function PackPanel() {
  const { list, active, busy, ready } = usePacks(), missing = useMissingPacks();
  const builds = useStore((s) => Object.values(s.doc.nodes).filter((n) => n.type === 'blocks').length);
  return (
    <>
      <header className="panel-head"><h2>Texturepacks</h2><span className="muted">{list.length ? `${list.length} geladen` : 'Java Edition'}</span></header>
      <button className="primary big" disabled={busy} onClick={pickPack}><Icon name="plus" />{busy ? 'Wird geladen …' : 'Texturepack hochladen (.zip)'}</button>
      {missing.length > 0 && <p className="note warn">Dieses Projekt benutzt „{missing.join('“, „')}“. Lade das Pack hier noch einmal hoch, bis dahin siehst du die eingebauten Texturen.</p>}
      <div className="packs" role="radiogroup" aria-label="Aktives Texturepack">
        {list.map((e) => (
          <div key={e.id} className="pack" data-active={e.ref === active || undefined}>
            <button role="radio" aria-checked={e.ref === active} onClick={() => activatePack(e.ref === active ? '' : e.ref)}>
              {e.icon ? <img src={e.icon} alt="" /> : <Icon name="pack" />}
              <span><strong>{e.name}</strong><small>{e.ref === active ? 'Aktiv' : 'Zum Aktivieren anklicken'} · {e.textures.toLocaleString('de-DE')} Texturen</small></span>
            </button>
            <button className="icon-button plain" aria-label={`${e.name} entfernen`} title="Aus der Liste entfernen" onClick={() => { if (confirm(`„${e.name}“ aus dem Programm entfernen?\n\nBauten, die es benutzen, zeigen dann die eingebauten Texturen.`)) void removePack(e); }}><Icon name="close" /></button>
          </div>
        ))}
      </div>
      {ready && !list.length && <p className="note">Lade ein Pack hoch oder ziehe die ZIP-Datei auf das Fenster. Schematics, Items, Pflanzen und Partikel nehmen dann seine Bilder.</p>}
      {list.length > 0 && (
        <Section title="Bauten im Projekt">
          <p className="note">Neue Schematics nehmen das aktive Pack. Für einzelne Bauten kannst du es unter „Objekt“ ändern.</p>
          <div className="actions">
            <button disabled={!active || !builds} onClick={() => applyPackToAll(active)}>Aktives Pack auf alle Bauten</button>
            <button disabled={!builds} onClick={() => applyPackToAll('')}>Ohne Pack</button>
          </div>
        </Section>
      )}
    </>
  );
}
