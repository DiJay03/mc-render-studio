import { useState } from 'react';
import { canRemember, newProject, openProject, openRecent, revealFile } from './files';
import { Icon } from './icons';
import { Leftovers, when } from './Notices';
import { forgetRecent, useRecent } from './recent';

/** Startseite: neues Projekt, öffnen oder dort weitermachen, wo man aufgehört hat. */
export function StartPage() {
  const { list, ready } = useRecent(), [query, setQuery] = useState(''), q = query.trim().toLowerCase();
  const shown = list.filter((r) => `${r.name} ${r.where}`.toLowerCase().includes(q));
  return (
    <section className="start" aria-label="Startseite"><div className="start-body">
      <div className="start-head">
        <h1>MC Render Studio</h1>
        <button className="primary" onClick={newProject}><Icon name="plus" />Neues Projekt</button>
        <button onClick={() => void openProject()}><Icon name="folder" />Projekt öffnen …</button>
      </div>
      <Leftovers />
      <div className="start-list">
        <h2>Zuletzt geöffnet</h2>
        {list.length > 8 && <label className="search"><Icon name="search" /><input aria-label="Projekte suchen" placeholder="Suchen" value={query} onChange={(e) => setQuery(e.target.value)} /></label>}
      </div>
      <div className="recents">
        {shown.map((r) => (
          <div key={r.key} className="recent">
            <button title={r.where || r.name} onClick={() => void openRecent(r)}>
              {r.thumb ? <img src={r.thumb} alt="" draggable={false} /> : <span className="no-thumb"><Icon name="box" /></span>}
              <strong>{r.name.replace(/\.(mcrs|json)$/i, '')}</strong>
              {r.where && <small>{r.where}</small>}
              <small>{when(r.at)}</small>
            </button>
            <div className="recent-tools">
              {revealFile && <button aria-label={`${r.name} im Ordner zeigen`} title="Im Ordner zeigen" onClick={() => revealFile!(r.key)}><Icon name="folder" /></button>}
              <button aria-label={`${r.name} aus der Liste entfernen`} title="Aus der Liste entfernen, die Datei bleibt" onClick={() => forgetRecent(r.key)}><Icon name="close" /></button>
            </div>
          </div>
        ))}
      </div>
      {ready && !list.length && <p className="muted">{canRemember ? 'Öffne deine bisherigen Projekte einmal über „Projekt öffnen …“ oder zieh die Dateien hierher, auch mehrere auf einmal. Danach stehen sie hier mit Vorschaubild zum Anklicken.' : 'Dieser Browser kann sich Dateien nicht merken. Mit dem Windows-Programm, Chrome oder Edge stehen hier deine letzten Projekte.'}</p>}
      {list.length > 0 && !shown.length && <p className="muted">Kein Projekt passt zu „{query}“.</p>}
    </div></section>
  );
}
