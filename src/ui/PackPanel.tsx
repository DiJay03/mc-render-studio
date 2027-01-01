import { NO_PACK } from '../core/pack';
import { useStore } from '../core/store';
import { activatePack, applyPackToAll, pickPack, removePack, setStandardPack, useMissingPacks, usePacks } from './packs';
import { useEffect } from 'react';
import { Row } from './FieldRow';
import { canSearch, loadInstalled, pickGame, searchGame, useGame } from './game';
import { packForMobs } from './mobs';
import { Section } from './Section';
import { Icon } from './icons';

/** Die eigene Minecraft-Installation als Quelle für Modelle und Texturen. */
function GamePanel() {
  const { version, busy, ready, installed } = useGame();
  useEffect(() => { void searchGame(); }, []);
  const where = canSearch ? '' : ' Du findest sie unter „%APPDATA%\\.minecraft\\versions“, zum Beispiel „1.21.4.jar“.';
  return (
    <Section title="Minecraft">
      <p className="note">{version ? <>Modelle und Blockstates kommen aus <strong>Minecraft {version}</strong>.</> : ready ? `Damit Maps wie im Spiel aussehen, liest das Programm Modelle und Texturen aus deiner Minecraft-Installation. Die Dateien bleiben auf deinem Rechner.${where}` : 'Wird geladen …'}</p>
      {installed.length > 0 && (
        <Row label="Version">
          <select aria-label="Minecraft-Version" disabled={busy} value={installed.find((v) => v.version === version)?.id ?? ''} onChange={(e) => void loadInstalled(installed[Number(e.target.value)])}>
            {!installed.some((v) => v.version === version) && <option value="" disabled>{version || 'Bitte wählen'}</option>}
            {installed.map((v) => <option key={v.id} value={v.id}>{v.version}</option>)}
          </select>
        </Row>
      )}
      <div className="actions"><button className={version || installed.length ? undefined : 'primary'} disabled={busy} onClick={pickGame}>{busy ? 'Wird geladen …' : 'Minecraft-Datei wählen (.jar)'}</button></div>
    </Section>
  );
}

/** Hochgeladene Texturepacks verwalten. */
export function PackPanel() {
  const { list, active, standard, busy, ready } = usePacks(), missing = useMissingPacks();
  const builds = useStore((s) => Object.values(s.doc.nodes).filter((n) => n.type === 'blocks' || n.mob).length);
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
              <span><strong>{e.name}</strong><small>{e.ref === active ? (e.ref === standard ? 'Standard' : 'Aktiv') : e.ref === standard ? 'Standard, anklicken' : 'Zum Aktivieren anklicken'} · {e.textures.toLocaleString('de-DE')} Texturen</small></span>
            </button>
            <button className="icon-button plain star" aria-label={`${e.name} als Standard`} aria-pressed={e.ref === standard} title={e.ref === standard ? 'Ist das Standard-Pack. Anklicken, um das aufzuheben' : 'Als Standard festlegen: gilt dann immer, auch nach jedem Neustart'} onClick={() => setStandardPack(e.ref === standard ? '' : e.ref)}><Icon name="star" /></button>
            <button className="icon-button plain" aria-label={`${e.name} entfernen`} title="Aus der Liste entfernen" onClick={() => { if (confirm(`„${e.name}“ aus dem Programm entfernen?\n\nBauten, die es benutzen, zeigen dann die eingebauten Texturen.`)) void removePack(e); }}><Icon name="close" /></button>
          </div>
        ))}
      </div>
      {ready && !list.length && <p className="note">Lade ein Pack hoch oder ziehe die ZIP-Datei auf das Fenster. Schematics, Items, Pflanzen und Partikel nehmen dann seine Bilder.</p>}
      {list.length > 0 && <p className="note">{standard ? 'Das Pack mit dem Stern ist dein Standard: Es ist nach jedem Start aktiv und gilt überall, wo du kein anderes wählst. Fehlt einem anderen Pack eine Textur, kommt sie aus dem Standard.' : 'Mit dem Stern legst du ein Pack als Standard fest. Es ist dann immer geladen, in jedem Projekt und nach jedem Neustart.'}</p>}
      <GamePanel />
      {list.length > 0 && (
        <Section title="Bauten und Tiere im Projekt">
          <p className="note">Neue Schematics und Tiere nehmen das aktive Pack. Für einzelne kannst du es unter „Objekt“ ändern.</p>
          <div className="actions">
            <button disabled={!active || !builds} onClick={() => { applyPackToAll(active); packForMobs(active); }}>Aktives Pack auf alles</button>
            <button disabled={!builds} onClick={() => { const none = standard ? NO_PACK : ''; applyPackToAll(none); packForMobs(none); }}>Ohne Pack</button>
          </div>
        </Section>
      )}
    </>
  );
}
