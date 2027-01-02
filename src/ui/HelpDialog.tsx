import { useEffect, useRef } from 'react';
import { useSettings } from '../core/settings';
import { helpKeys } from '../core/shortcuts';
import { useStore } from '../core/store';

const STEPS: [string, string][] = [
  ['Skin laden', 'Skin-PNG auf das Fenster ziehen. Ist eine Figur ausgewählt, zieht sie ihn an, sonst entsteht eine neue.'],
  ['Pose wählen', 'Figur anklicken und rechts eine Pose wählen. Ein zweiter Klick auf ein Körperteil wählt nur dieses, dann mit dem Gizmo drehen.'],
  ['Items und Modelle dazustellen', 'Figur auswählen und Item-PNG auf das Fenster ziehen, dann liegt es in der Hand. Auch .bbmodel-Dateien gehen, unter „Hängt an“ kommen sie an Hand, Kopf oder Rücken.'],
  ['Minecraft-Map laden', 'Eine .bp-, .schem-, .schematic- oder .litematic-Datei auf das Fenster ziehen. Oder unter „Hinzufügen“ > „Minecraft-Welt“ einen Bereich direkt aus einer Welt holen. Die Figur steht danach mitten im Gelände. Mit Minecraft-Dateien erscheinen auch Schilder mit Schrift, Banner, Rahmen, Rüstungsständer, Displays sowie Tiere, Monster und Dorfbewohner.'],
  ['Tier hinzufügen', '„Hinzufügen“ > „Tier oder Monster“. Der erste Klick im Bild wählt das ganze Tier, der zweite das Körperteil. Rasse, Biom, Farbe, Rüstung und die Animationen stehen unter „Objekt“.'],
  ['Texturepack laden', 'Die ZIP-Datei auf das Fenster ziehen. Schematics, Tiere, Items, Pflanzen und Partikel nehmen dann seine Bilder. Mit dem Stern unter „Texturen“ wird ein Pack zum Standard und ist immer geladen.'],
  ['Zustände ändern', 'Item anklicken und darunter zum Beispiel „Voll gespannt“ wählen. Bei Bauten den Block zweimal anklicken: Dann lassen sich Risse vom Abbauen zeigen und seine Zustände ändern, etwa eine Tür öffnen.'],
  ['Landschaft bauen', 'Unter „Hinzufügen“ gibt es Blöcke, Pflanzen, Wasser, Wolken, Sonne, Lichtsäulen und 48 Effekte. Bei Blöcken eine Grundlage wählen, dann mit B in den Baumodus.'],
  ['Look und Hintergrund', 'Rechts unter „Umgebung“ Himmel, Verläufe und Formen wählen, unter „Look“ Stil, Linien, Nebel und Nebelwände.'],
  ['Durch die Szene fliegen', 'Mit W, A, S, D wie in Minecraft, Leertaste nach oben, Umschalt nach unten. Gleichzeitig mit der Maus ziehen dreht den Blick. Tempo und Tasten stehen in den Einstellungen (Zahnrad oben rechts).'],
  ['Kamera einrichten', 'Mit C durch die Kamera schauen, dann ziehen und mit dem Mausrad fahren. Der Regler „FOV“ oben im Bild macht den Blick weiter oder enger. „Eigenes Fenster“ zeigt das Kamerabild auf dem zweiten Bildschirm.'],
  ['Bild exportieren', 'Oben rechts Größe und Qualität wählen und als PNG speichern.'],
];

export function HelpDialog() {
  const open = useStore((s) => s.dialog === 'help'), keys = useSettings((s) => s.keys);
  const ref = useRef<HTMLDialogElement>(null);
  const close = () => useStore.getState().set({ dialog: null });
  useEffect(() => { if (open) ref.current?.showModal(); }, [open]);
  if (!open) return null;
  return (
    <dialog ref={ref} className="help" aria-labelledby="help-title" onClose={close} onClick={(e) => { if (e.target === ref.current) ref.current?.close(); }}>
      <div className="help-body">
        <header><h2 id="help-title">Hilfe</h2><span><button onClick={() => { close(); useStore.getState().set({ dialog: 'settings' }); }}>Tasten ändern</button> <button onClick={() => ref.current?.close()}>Schließen</button></span></header>
        <section>
          <h3>Schritt für Schritt zum Bild</h3>
          <ol>{STEPS.map(([title, text]) => <li key={title}><strong>{title}</strong> {text}</li>)}</ol>
        </section>
        <div className="help-keys">
          {helpKeys(keys).map((g) => (
            <section key={g.group}>
              <h3>{g.group}</h3>
              <dl>{g.keys.map(([k, text]) => <div key={k}><dt>{k}</dt><dd>{text}</dd></div>)}</dl>
            </section>
          ))}
        </div>
        <p className="muted">Mehrere Projekte: Jedes hat oben seinen Tab. Das Haus-Symbol zeigt die zuletzt geöffneten.</p>
        <p className="muted">Regler: ziehen oder die Zahl daneben anklicken und eintippen, Doppelklick stellt den Standardwert ein.</p>
        <p className="muted">Ausführliche Anleitung: README.md im Programmordner. Auf dem Mac gilt die Befehlstaste statt Strg.</p>
      </div>
    </dialog>
  );
}
