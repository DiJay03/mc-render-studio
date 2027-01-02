# MC Render Studio

Lokaler 3D-Editor und Renderer für Minecraft-Szenen. Version 2.0.

## Windows-Programm

`MC-Render-Studio-Setup-2.18.0.exe` doppelklicken. Danach startet das Programm über das Symbol auf dem Desktop oder im Startmenü, ohne Browser, Node.js und Internet.

- **„Der Computer wurde durch Windows geschützt“:** Das Programm ist nicht signiert, deshalb kennt Windows es nicht. „Weitere Informationen“ > „Trotzdem ausführen“.
- **Bisher im Browser gearbeitet?** Projektdateien lassen sich normal öffnen. Eigene Posen, Looks und Kameras im Browser über „Exportieren“ sichern und im Programm importieren.
- **Neue Version:** über „Updates“ (siehe unten) oder das neue Setup einfach darüber installieren, eigene Einstellungen bleiben. Entfernen unter Windows „Einstellungen“ > „Apps“.
- **F11** schaltet Vollbild ein und aus.

### Updates

Der Knopf mit dem Pfeil oben rechts sucht nach neuen Versionen. Gibt es eine, wird er blau: anklicken, „Updaten“, danach „Neu starten und installieren“.

Dafür braucht das Programm eine **Update-Quelle**, die im selben Fenster eingetragen wird:

- **GitHub:** `name/projekt`. Das Projekt muss öffentlich sein. Voreingestellt ist `DiJay03/mc-render-studio`. Neue Version herausgeben: Nummer in `desktop/package.json` erhöhen, hochladen und auf GitHub unter „Actions“ > „Neue Version veröffentlichen“ auf „Run workflow“ klicken.
- **Eigener Webspace:** eine `https://`-Adresse zu einem Ordner mit den Dateien `latest.yml`, `….exe` und `….exe.blockmap` aus `desktop/release`.

Die voreingestellte Quelle steht als `updateSource` in `desktop/package.json`.

## Im Browser starten

Voraussetzung: [Node.js](https://nodejs.org) ab Version 22.12.

- **Windows:** `start.bat` doppelklicken
- **macOS/Linux:** `./start.sh`

Beim ersten Start werden die Abhängigkeiten geladen (Internet nötig). Danach öffnet sich der Browser.
Empfohlen sind Chrome oder Edge: Dort speichert Strg+S direkt in die geöffnete Datei.

**Neue Version:** ZIP in einen neuen Ordner entpacken und dort starten. Eigene Posen, Looks und Kameras bleiben im Browser erhalten.

## Erstes Bild

1. **Skin laden:** Skin-PNG auf das Fenster ziehen, während die Figur ausgewählt ist.
2. **Pose wählen:** Figur anklicken, rechts zum Beispiel „Radfahren“ wählen und einzelne Körperteile nachdrehen.
3. **Modell dazustellen:** `.bbmodel` auf das Fenster ziehen und unter „Hängt an“ an eine Hand hängen.
4. **Minecraft-Map laden (wenn gewünscht):** `.bp`, `.schem`, `.schematic` oder `.litematic` auf das Fenster ziehen, oder über „Hinzufügen“ > „Minecraft-Welt …“ einen Bereich aus einer Welt holen.
5. **Look und Hintergrund:** Esc drücken, dann rechts unter „Umgebung“ und „Look“ auswählen.
6. **Kamera:** C drücken, ziehen und mit dem Mausrad fahren, bis der Ausschnitt stimmt.
7. **Render-Vorschau:** P drücken. Gezeigt wird genau das Bild, das beim Export entsteht.
8. **Export:** Strg+E, Größe und Qualität wählen, „PNG speichern“.

## Bedienung

| Eingabe | Wirkung |
|---|---|
| Links ziehen / Rechts ziehen / Mausrad | Ansicht drehen / verschieben / zoomen |
| W, A, S, D | Durch die Szene fliegen, beim Ziehen dreht sich der Blick |
| Leertaste, Umschalt | Nach oben, nach unten fliegen |
| F | Auswahl fokussieren |
| C oder Ziffernblock 0 | Kamera-Ansicht an/aus |
| P | Render-Vorschau an/aus |
| V | Hilfslinien aus/an |
| Ziffernblock 1, Ziffernblock 3, Ziffernblock 7 | Vorne, Seite, Oben |
| Klick, Umschalt+Klick | Auswählen, Auswahl erweitern |
| Rechtsklick | Menü mit allem, was mit dem Objekt geht |
| Strg+A, Esc | Alles auswählen, Auswahl aufheben |
| Q, G, R, E | Auswählen, Verschieben, Drehen, Skalieren |
| Pfeiltasten, Bild auf/ab | Auswahl um einen Einrast-Schritt schieben |
| L | Achsen global/lokal |
| Strg halten | Einrasten kurz umkehren |
| B | Baumodus an/aus |
| Klick | Block setzen, entfernen oder ersetzen |
| Umschalt+Klick | Block entfernen |
| Strg+Z, Strg+Y | Rückgängig, Wiederholen |
| Strg+C, Strg+X, Strg+V | Kopieren, Ausschneiden, Einfügen, auch in ein anderes Projekt |
| Strg+D, Strg+G, Entf | Duplizieren, Gruppieren, Löschen |
| H, F2 | Aus-/Einblenden, Umbenennen |
| Strg+S, Strg+Umschalt+S, Strg+O | Speichern, Speichern unter, Öffnen |
| Strg+N, Strg+W | Neues Projekt, Projekt schließen |
| Strg+Tab, Strg+Umschalt+Tab | Nächstes, voriges Projekt |
| Strg+E | Bild exportieren |
| Strg+, | Einstellungen und eigene Tasten |
| F1 oder ? | Hilfe |

Objekte lassen sich in der Szene-Liste per Drag & Drop ineinander hängen und behalten dabei ihre Position.
Zahlenfelder: klicken zum Tippen, waagerecht ziehen zum Verändern (Umschalt = fein).

Regler: ziehen, mit den Pfeiltasten in kleinen Schritten ändern, Doppelklick stellt den Standardwert ein. Daneben die Zahl anklicken und eintippen. Bei Farben geht das auch mit dem Farbwert, zum Beispiel `#FF8800`.

### Rechtsklick-Menü

Rechtsklick auf ein Objekt in der 3D-Ansicht oder in der Szene-Liste. Rechts ziehen verschiebt weiter die Ansicht.

- **Kopieren, Ausschneiden, Einfügen:** auch in ein anderes offenes Projekt. Ein Hut oder Schwert kommt an dasselbe Körperteil der ausgewählten Figur. Rechtsklick auf den Boden und „Hier einfügen“ setzt das Objekt genau dorthin.
- **Auf den Boden stellen:** setzt das Objekt auf das, was darunter liegt, zum Beispiel auf die Blöcke einer Map.
- **Zur Kamera drehen, Kamera darauf richten, Hier scharfstellen:** gelten für die Render-Kamera.
- **Pose kopieren, Pose einfügen:** überträgt die Haltung von einer Figur auf eine andere.
- **Nur das zeigen, Alles einblenden:** blendet den Rest der Szene aus und wieder ein. Licht und Kameras bleiben.
- **Bei Bauten:** den angeklickten Block entfernen oder mit ihm weiterbauen.
- **Außerdem:** Umbenennen, Gruppieren, Gruppe auflösen, Drehung und Größe zurücksetzen, Sperren, Entfernen. Gezeigt wird nur, was gerade passt.

### Fliegen und eigene Tasten

- **Fliegen:** W, A, S, D bewegen die Ansicht wie in Minecraft, Leertaste nach oben, Umschalt nach unten. Zieht man dabei mit der Maus, dreht sich der Blick. Drehen, Verschieben und Zoomen mit der Maus gehen weiter wie bisher. In der Kamera-Ansicht fliegt die Kamera selbst.
- **Einstellungen (Zahnrad oben rechts):** Tempo, Maus-Empfindlichkeit, Fliegen nur mit gehaltener rechter Maustaste oder aus. Darunter lässt sich jede Taste neu belegen: anklicken, neue Taste drücken. War sie schon vergeben, sagt das Programm, wo sie jetzt fehlt. Die Einstellungen gelten für alle Projekte.

## Fenster einteilen

- **Seitenleiste:** am Rand zwischen Vorschau und Leiste ziehen, die Vorschau passt sich an. Auch zwischen Szene-Liste und Einstellungen. Doppelklick auf den Griff stellt zurück.
- **Reiter:** „Objekt“ für das Ausgewählte, „Umgebung“ für Himmel und Licht, „Look“ für den Stil, „Texturen“ für Texturepacks. Bereiche lassen sich mit einem Klick auf ihren Titel zuklappen.
- **Kamerabild:** an der Ecke links oben größer ziehen.
- **Render-Vorschau (P):** zeigt nur den fertigen Bildausschnitt, mit Vignette, Verlauf, Unschärfe und Linien wie im Export und ohne Hilfslinien. Oben steht, wie weit das Bild verfeinert ist. Ziehen und Mausrad bewegen dabei weiter die Kamera, und alle Regler wirken sofort. Mit „Kamera-Ansicht“ wechselt die Vorschau zur freien Ansicht. P oder Esc beendet sie.
- **Eigenes Fenster:** zeigt das Kamerabild in einem zweiten Fenster, zum Beispiel auf dem zweiten Bildschirm. Es folgt jeder Änderung. Doppelklick oder F11 schaltet dort Vollbild ein.

## Tiere und Monster

- **Hinzufügen:** „Hinzufügen“ > „Tier oder Monster …“ zeigt alle Tiere, Monster, Dorfbewohner und Fahrzeuge mit Bild und Suche, deutsch oder englisch. Nötig ist eine Minecraft-Datei ab Version 1.17 unter „Texturen“; im Windows-Programm wird sie von selbst gefunden. Gezeigt wird, was es in dieser Version gibt.
- **Aussehen:** Rasse, Farbe, Jungtier, Beruf, Sattel, Rüstung und mehr stehen unter „Objekt“. „Gehen“ und „Schritt“ stellen die Beine wie im Spiel, „Zeitpunkt“ bewegt Flügel, Schwänze und Fangarme (ab Minecraft 26).
- **Arten:** Tiere mit mehreren Arten zeigen nach dem Klick alle mit Bild: Kuh, Schwein, Huhn und Frosch je Biom, dazu Rassen, Farben, Holzarten und Jungtiere. Später lässt sich die Art unter „Objekt“ ändern. Welche es gibt, hängt von deiner Minecraft-Version ab.
- **Animationen:** Unter „Animation“ eine auswählen, zum Beispiel „Aus dem Boden steigen“ beim Wärter. Der Regler „Ablauf“ fährt an jede Stelle, „Abspielen“ zeigt sie in Echtzeit. Partikel wie Staub, Herzen oder der Überschall-Schrei gehören dazu und lassen sich abschalten; bei Staub ist der Boden wählbar. Mit einer Minecraft-Datei ab Version 26 gibt es alle Animationen, mit älteren nur die einfachen. Ein Bild zeigt immer den eingestellten Zeitpunkt.
- **Wie eine Figur bearbeiten:** Der erste Klick wählt das ganze Tier, der zweite das Körperteil, der dritte den einzelnen Würfel. Jedes Teil lässt sich drehen (R), verschieben (G), skalieren (E), ausblenden oder mit Entf löschen. Was von Hand verstellt ist, bleibt auch nach einer Änderung am Aussehen. „Alles zurücksetzen“ holt gelöschte Teile zurück.
- **Posen** lassen sich je Tierart speichern, spiegeln und als Datei sichern. Ein neues Item kommt in die Hand oder ins Maul des ausgewählten Tieres, oder an das ausgewählte Körperteil.
- **Im Projekt enthalten:** Formen und Bilder werden mit dem Projekt gespeichert. Zum Öffnen und Rendern ist Minecraft nicht nötig, nur zum Ändern des Aussehens.

## Texturepacks

- **Hochladen:** Reiter „Texturen“ > „Texturepack hochladen“ oder die ZIP-Datei auf das Fenster ziehen. Gelesen werden Packs der Java Edition ab 1.13, in jeder Auflösung. Sie bleiben im Programm gespeichert.
- **Standard-Pack:** Der Stern neben einem Pack legt es als Standard fest. Es ist dann nach jedem Start aktiv und gilt in jedem Projekt überall, wo kein anderes Pack gewählt ist. Fehlt einem anderen Pack eine Textur, kommt sie aus dem Standard. Noch ein Klick auf den Stern hebt das auf.
- **Aktives Pack:** gilt für neue Objekte. „Aktives Pack auf alles“ im Reiter „Texturen“ stellt das ganze Projekt um: Bauten, Items, Pflanzen, Partikel, Rüstung und Tiere. Eigene PNG-Bilder bleiben. Strg+Z macht es rückgängig.
- **Einzelnes Objekt:** Objekt anklicken und unter „Objekt“ > „Texturepack“ ein anderes Pack wählen. Das geht auch bei Items, Pflanzen und Partikeln, die aus einem Pack stammen.
- **Items, Pflanzen, Partikel:** „Aus Texturepack …“ öffnet die Auswahl mit Suche, deutsch oder englisch („Schwert“, „sword“). Diese Bilder werden ins Projekt übernommen. Mit „PNG“ geht auch ein eigenes Bild.
- **3D oder flach:** bei Items und Pflanzen unter „Form“.
- **Biom:** bestimmt bei Bauten die Farbe von Gras und Laub.
- **Weitergeben:** Bauten merken sich nur, welches Pack sie benutzen. Fehlt es, erscheinen die eingebauten Texturen und eine Meldung.
- **Modelle:** Bei Bauten mit „Darstellung: Wie in Minecraft“ gelten auch eigene Blockstates und 3D-Modelle des Packs. Was im Pack fehlt, kommt aus Minecraft.

## Minecraft-Dateien

- **Wozu:** Modelle, Blockstates und Texturen liest das Programm aus deiner eigenen Minecraft-Installation (Java Edition ab 1.13). Mitgeliefert wird davon nichts. Die Dateien bleiben auf deinem Rechner und kommen in kein Projekt.
- **Windows-Programm:** Beim ersten Laden einer Map nimmt es die neueste installierte Version. Eine andere wählst du unter „Texturen“ > „Minecraft“ > „Version“. Gesucht wird in den Ordnern von Minecraft Launcher, CurseForge, Modrinth App, Prism Launcher, PolyMC und MultiMC.
- **Browser oder nichts gefunden:** „Minecraft-Datei wählen (.jar)“, zum Beispiel `%APPDATA%\.minecraft\versions\1.21.4\1.21.4.jar`, oder die Datei ins Fenster ziehen.
- **Welche Version:** mindestens die, in der die Map gebaut wurde. Sonst kennt das Spiel neuere Blöcke nicht, und dort steht Stein.

## Speichern und Sicherung

- **Mehrere Projekte:** Jedes offene Projekt hat oben einen Tab, mit eigenem Verlauf fürs Rückgängigmachen, eigener Auswahl und eigener Ansicht. „+“ oder Strg+N legt ein neues an, Strg+Tab wechselt, die mittlere Maustaste oder Strg+W schließt, Ziehen sortiert um. Ein gelber Punkt heißt: noch nicht gespeichert.
- **Startseite (Haus-Symbol):** zeigt die zuletzt geöffneten Projekte mit Vorschaubild. Anklicken öffnet sie direkt. Projekte aus älteren Versionen einmal über „Projekt öffnen …“ wählen oder aufs Fenster ziehen, auch mehrere auf einmal.
- **Speichern (Strg+S)** schreibt eine `.mcrs`-Datei, in der auch alle Skins, Modelle und Bilder stecken. Im Windows-Programm öffnet ein Doppelklick darauf das Projekt. Alte `.json`-Projekte lassen sich weiter öffnen und behalten ihre Endung.
- **Automatische Sicherung:** Nicht gespeicherte Änderungen landen nach etwa einer Sekunde im Speicher des Browsers. Nach einem Absturz oder versehentlichem Schließen bietet der nächste Start sie an.
  Sie ersetzt keine Projektdatei: Wer die Browserdaten löscht, löscht auch die Sicherung. Jeder Tab hat seine eigene. Liegen gebliebene bleiben höchstens zwanzig erhalten.

## Figuren

- **Blockbound:** Neue Projekte beginnen mit dieser Figur. Hut, Halstuch, Gürtel, Rucksack, Beintasche und Messer sind einzelne Modelle an den Körperteilen und lassen sich ausblenden, löschen oder verschieben. Mit einem anderen Skin verschwinden sie von selbst, mit „Blockbound“ unter „Skin“ kommen sie zurück.
- **Skin laden:** Figur auswählen, dann „PNG laden“ oder die Datei ins Fenster ziehen. Ohne ausgewählte Figur entsteht beim Ziehen eine neue.
  Unterstützt 64 × 64, das alte 64 × 32 und HD bis 512 × 512. Standard oder Slim wird erkannt und lässt sich umstellen.
- **Zweite Schicht:** 3D (Pixel mit echter Dicke), flach wie im Spiel oder aus.
- **Posen:** Erster Klick wählt die Figur, der nächste das Körperteil. Drehen per Gizmo oder Regler.
- **Körperteile verschieben und skalieren:** Teil auswählen, dann G oder S drücken, oder rechts „Versatz“ und „Größe“ eintippen. Die Größe gilt nur für das Teil selbst: Bei einem breiteren Torso rücken Kopf, Arme und Gehaltenes mit, werden aber nicht verzerrt.
  Teile wachsen aus ihrem Gelenk. Posen ändern nur Drehung und Beugung, Versatz und Größe bleiben beim Wechsel erhalten. Zurück geht es mit „Teil zurücksetzen“ oder bei der ganzen Figur mit „Versatz und Größen zurücksetzen“.
- **Ellbogen, Knie und Taille beugen:** Arm, Bein oder Torso auswählen, dann den vierten Regler ziehen. Negative Werte beugen in die andere Richtung.
  Was die Figur in der Hand hält, folgt dem Unterarm, Kopf und Arme folgen dem Oberkörper.
- **Am Boden bleiben:** Ist das bei der ganzen Figur eingeschaltet, behält ihr tiefster Punkt beim Wechsel der Pose seine Höhe. „Auf den Boden“ stellt sie nach eigenen Änderungen wieder auf Höhe 0.
  „Schwimmen“ und „Fliegen“ beginnen deshalb liegend: Figur mit G nach oben ziehen.
- **Mimik:** Figur oder Kopf auswählen und unter „Mimik-Presets“ einen Ausdruck anklicken. Die kleinen Bilder zeigen ihn mit dem Skin dieser Figur. Augen und Mund lassen sich darunter einstellen, rechts und links sind die Seiten der Figur.
  Augenfarbe, Augenweiß, Hautton der Lider und Mund kommen aus dem Skin. Andere Farben gibt es unter „Gesichtsfarben“ > „Eigene Farben“.
- **Eigene Mimik:** Unter „Eigene Mimik“ Farbe wählen und direkt ins Gesicht malen. Der Pinsel ist einen ganzen, halben oder viertel Skin-Pixel groß, die rechte Maustaste radiert. „Mimik speichern“ legt den Ausdruck als Preset ab, auch für andere Figuren und Projekte.
- **Mimik für Tiere und Monster:** Tier oder seinen Kopf auswählen, dann stehen unter „Mimik-Presets“ zwölf Vorlagen wie „Nachrichten“, „Grinsen“, „Schock“ oder „Verpeilt“. Darunter einstellbar: Blick, Schielen, Lider, größere Augen, Brauen (hoch, runter, böse, traurig) und Mund mit Zähnen. Bei Dorfbewohnern, Hexen und Plünderern liegt der Mund hinter der Nase, und ihre eigene Braue bewegt sich mit.
  Gemalt wird auf drei Ansichten: vorn, rechts und links. So gehen auch Tiere mit Augen an der Seite wie Pferd oder Delfin. Findet das Programm Augen oder Mund nicht oder an der falschen Stelle, etwa in einem Texturepack oder bei Jungtieren, lassen sie sich ganz unten selbst markieren.
- **Augen schließen:** „Auge zu“ malt ein geschlossenes Lid mit Wimpern über das linke, rechte oder beide Augen, noch ein Klick öffnet es. Mit dem Pinsel „Lid (zu)“ geht es auch frei von Hand, zum Beispiel nur halb.
  Die Malfarben sind Vorschläge aus dem Skin. Unter „Farbe“ lässt sich jede andere einstellen, schon Gemaltes behält seine.
  Erkennt das Programm Augen oder Mund falsch, unter „Augen und Mund im Skin“ wählen, was es ist, und die Pixel im Gesicht anklicken.
- **Rüstung:** Figur auswählen, dann unter „Rüstung“ einen ganzen Satz anziehen oder Helm, Brustpanzer, Hose und Stiefel einzeln wählen: Leder, Kette, Kupfer, Eisen, Gold, Diamant, Netherit, dazu der Schildkrötenpanzer als Helm. Sie bewegt und biegt sich mit.
  Unter „Texturen“ kommen die Bilder aus einem hochgeladenen Texturepack. Fehlt ein Teil darin, gilt die eingebaute Zeichnung.
- **Besatz (Armor Trims) und Lederfarbe:** Unter „Besatz und Farbe“ erst „Alle Teile“ oder ein einzelnes Teil wählen, dann eines der 18 Muster und eines der 11 Materialien. Leder lässt sich dort in den 16 Farben des Spiels oder jeder anderen färben, auch jedes Teil anders.
  Mit Texturepack kommen Muster und Farben aus dem Pack. Ohne Pack gelten eigene, selbst gezeichnete Muster.
- **Eigene Posen** liegen im Speicher dieses Browsers und gelten für alle Projekte. Zum Sichern „Exportieren“ nutzen.

## Blockbench-Modelle

- **Importieren:** `.bbmodel` ins Fenster ziehen oder „Hinzufügen“ > „Blockbench-Modell …“. Texturen müssen eingebettet sein (Standard in Blockbench).
  Unterstützt werden Würfel in allen Formaten samt Gruppen und Drehungen, aber keine freien Meshes und keine Animationen. Skin-Dateien (`.bbmodel` im Skin-Format) werden eine Figur.
- **Auswählen:** Erster Klick wählt das Modell, jeder weitere geht eine Ebene tiefer. Umschalt+Klick sammelt mehrere Teile.
- **Einzelne Würfel ändern:** So oft klicken, bis nur der Würfel markiert ist (oder in der Szene-Liste wählen), dann G, R oder S. Würfel wachsen aus ihrer Mitte, gedreht wird um den Drehpunkt.
- **Räder drehbar machen:** Teile des Rads auswählen, Strg+G. Der Drehpunkt liegt automatisch in der Mitte; ändern unter „Drehpunkt“.
- **Befestigen:** Im Feld „Hängt an“ Hand, Kopf oder Rücken einer Figur wählen. Der Drehpunkt des Modells landet dort, für Griffe also vorher den Drehpunkt verschieben.

## Items und 3D-Schrift

- **Item in die Hand:** Figur auswählen, dann „Hinzufügen“ > „Item“. Es liegt sofort richtig in der rechten Hand, das nächste in der linken. Ist ein Arm ausgewählt, kommt es in dessen Hand.
- **Zustände:** Items mit mehreren Bildern haben unter der Auswahl Knöpfe dafür: Bogen leicht, halb oder voll gespannt, Armbrust geladen mit Pfeil oder Rakete, Angel ausgeworfen, Elytren kaputt, Bündel offen. Uhr und Kompass haben einen Regler für die Stellung. Passend dazu gibt es die Posen „Bogen spannen“ und „Armbrust zielen“.
  Ist ein Texturepack aktiv oder eine Minecraft-Datei geladen, öffnet sich gleich die Auswahl. Ohne beides stehen neun einfache Vorlagen bereit.
- **Eigene Items:** Item-PNG ins Fenster ziehen oder „Hinzufügen“ > „Item aus PNG …“. Ist ein Item ausgewählt, bekommt es das neue Bild.
  Jeder sichtbare Pixel bekommt Dicke. Vergrößerte Pixelbilder werden auf ihre echten Pixel zurückgerechnet, erlaubt sind bis 128 × 128 davon.
- **Griff:** „Schräg“ für Werkzeuge, die von links unten nach rechts oben gezeichnet sind, „Gerade“ für alles andere. Das Programm erkennt es meist selbst.
- **Am Kopf oder auf dem Rücken:** im Feld „Hängt an“ wählen. Werkzeuge liegen dann schräg auf dem Rücken.
- **3D-Schrift:** „Hinzufügen“ > „3D-Schrift“. Enter beginnt eine neue Zeile. „Wuchtig“ kennt nur Großbuchstaben, „Schmal“ auch kleine; Umlaute gehen in beiden.
  Tiefe, Seitenfarbe, Farbverlauf, Umrandung und Leuchten sind einstellbar. Soll nur die Schrift und nicht ihr Rand leuchten, „Leuchtende Pixel“ verringern und die Schriftfarbe wählen.
- **Flache Farben:** zeigt Schrift, Items und Würfel genau in ihrer Farbe, ohne Licht, Verlauf und Linien. Kontrast und Sättigung aus dem Look wirken weiter.

## Minecraft-Schematics

- **Importieren:** Datei ins Fenster ziehen oder „Hinzufügen“ > „Minecraft-Map (.bp, .schem) …“. Gelesen werden `.bp` (Blaupausen von Axiom), `.schem` (WorldEdit ab 1.13), `.schematic` (WorldEdit und MCEdit bis 1.12), `.litematic` (Litematica) und `.nbt` (Konstruktionsblock).
- **Direkt aus einer Welt:** „Hinzufügen“ > „Minecraft-Welt …“. Das Windows-Programm listet die Welten der üblichen Launcher auf; jede andere öffnest du über „Weltordner wählen …“ oder als ZIP. Auch Ziehen aufs Fenster geht. Gelesen werden Welten der Java Edition ab Version 1.8, verändert wird daran nichts.
- **Bereich wählen:** Auf der Karte mit der linken Maustaste einen Rahmen ziehen, an Ecken und Rändern anpassen oder verschieben. Rechte Maustaste verschiebt die Karte, das Mausrad zoomt. Möglich sind bis zu 512 × 256 × 512 Blöcke und 400.000 sichtbare Blöcke; Wasser zählt dabei ganz mit. Die Höhe richtet sich nach dem Gelände und lässt sich ändern. „Höhlen auffüllen“ spart Blöcke; für Bauten unter der Erde schaltest du es aus.
- **Biome:** Welten und `.schem`-Dateien mit Biomen färben Gras, Laub und Wasser je nach Stelle wie im Spiel, mit den Farben des Texturepacks und auch bei eigenen Biomen aus Datenpaketen der Welt. Unter „Objekt“ steht „Gras- und Laubfarbe“ dann auf „Biome der Map“; jede andere Auswahl färbt alles einheitlich. Ohne Minecraft-Dateien gilt das häufigste Biom für alles. `.bp`, `.litematic` und `.nbt` enthalten keine Biome.
- **Platzierung:** Die Figur steht danach auf einem freien, ebenen Platz des Baus. Der flache Boden der Szene wird dabei ausgeblendet; das Auge in der Szene-Liste holt ihn zurück.
  Anderer Platz: Bau auswählen, mit G waagerecht verschieben, dann „Höhe an Figur anpassen“.
- **Wie in Minecraft:** Mit geladenen Minecraft-Dateien hat jeder Block sein echtes Modell in seinem Blockstate, dazu Wasser und Lava mit richtigen Höhen, Strömung und gefluteten Blöcken. Unter „Objekt“ > „Darstellung“ lässt sich das umstellen.
  Bauten aus älteren Projekten bitte einmal neu importieren, denn dort sind nicht alle Blockstates gespeichert.
- **Truhen, Schilder und Entities:** Mit geladenen Minecraft-Dateien erscheinen auch Blöcke, die das Spiel selbst zeichnet: Truhen, Shulker-Kisten, Betten, Köpfe, Banner mit Mustern, Krüge, Kupfergolem-Statuen und Schilder mit ihrer Schrift. Dazu kommen Item-Rahmen, Rüstungsständer mit Rüstung, Trims und Items in der Hand, Gemälde, Block-, Item- und Text-Displays, liegende Items sowie Items in Regalen und auf Lagerfeuern. Alles benutzt das Texturepack des Baus, auch eigene Item-Modelle über `custom_model_data` oder `item_model`. „Entities anzeigen“ im Reiter „Objekt“ blendet Rahmen, Ständer, Displays und Ähnliches aus.
- **Skins von Spielerköpfen** lädt das Windows-Programm beim Import von Mojang (`textures.minecraft.net`); übertragen wird nur die Kennung des Bildes. Danach liegen sie im Projekt. Ohne Internet und im Browser zeigen die Köpfe Steve.
- **Tiere, Monster und Dorfbewohner:** Auch sie stehen nach dem Import an ihrem Platz, mit Rasse, Farbe, Alter, Beruf, Rüstung, Sattel und Item in der Hand. Dazu kommen Boote, Loren mit Inhalt, Endkristalle und Pfeile. Körperformen und Texturen liest das Programm aus deiner Minecraft-Datei, neue Tiere kommen also mit einer neuen Version von selbst dazu. Dafür muss Minecraft 1.17 oder neuer geladen sein. Ein geladenes Texturepack gilt auch für sie. Beim ersten Mal erscheinen sie einen Moment später als der Rest. Ab Minecraft 26 übernimmt das Programm auch die Haltung aus dem Spiel. Bei älteren Versionen stehen die Tiere in einer festen Grundhaltung; Sitzen und Schlafen gibt es dort für Wölfe, Katzen, Füchse und Kamele. Mit „Entities anzeigen“ am Objekt blendest du alles aus.
- **Noch nicht dabei:** Bilder auf Karten und eigene Entity-Modelle von OptiFine. Was beim Import ausgelassen wurde, steht im Hinweis danach. Maps aus Projekten vor Version 2.10 einmal neu importieren, damit Tiere und Zusatzdaten dazukommen.
- **Vereinfacht, ohne Minecraft-Dateien:** Treppen, Stufen, Zäune, Mauern, Scheiben, Türen, Falltüren, Fackeln, Laternen, Teppiche, Schnee, Pflanzen und liegende Stämme behalten ihre Form.
  Ohne Texturepack sind die Texturen eigene, denn die Originale darf das Programm nicht mitliefern. Schilder, Banner, Köpfe, Schienen, Knöpfe und Redstone-Leitungen fehlen ohne Minecraft-Dateien.
- **Unbekannte Blöcke**, etwa aus Mods, werden Stein. Eine Meldung nennt ihre Namen.
- **Größe:** bis 512 × 256 × 512 Blöcke und 400 000 sichtbare. Bei großen Bauten fallen verdeckte Blöcke im Inneren weg. Am besten nur den Ausschnitt speichern, den die Kamera sieht.
- Der Bau ist ein normales Blöcke-Objekt und lässt sich mit B weiterbauen.

## Blöcke und Landschaft

- **Blöcke:** „Hinzufügen“ > „Blöcke“ legt eine Wiese an. Unter „Grundlage“ gibt es auch Hügel, Wüste, Insel, Verlies und Leer; das ersetzt alle Blöcke dieses Objekts (Strg+Z holt sie zurück).
- **Bauen:** Objekt auswählen, B drücken, Block wählen und klicken. Ziehen dreht weiter die Ansicht. „Setzen“ baut an die angeklickte Seite an, „Ersetzen“ tauscht den Block, „Entfernen“ oder Umschalt+Klick löscht ihn.
- **Einzelner Block:** Bau anklicken, dann den Block darin noch einmal anklicken. „Abbauen“ zeigt die Risse in zehn Stufen. Mit Minecraft-Dateien stehen darunter die Zustände des Blocks, zum Beispiel Tür offen, Ofen an, Weizen reif, Richtung oder Form. Entf löscht nur diesen Block, Esc wählt wieder den ganzen Bau.
  Der Pinsel setzt einzelne Blöcke, Flächen bis 5 × 5, Säulen oder ganze Bäume. Gebaut wird auch auf Böden und auf anderen Blöcken.
- **Eigene Blöcke:** Bei ausgewähltem Blöcke-Objekt ein quadratisches PNG ins Fenster ziehen oder „Aus PNG“. Alle sechs Seiten bekommen dieses Bild. „Block aus Texturepack …“ zeigt alle Blöcke des Packs.
- Ein Objekt fasst bis zu 400 000 Blöcke. Mehrere Objekte lassen sich getrennt verschieben, drehen und verkleinern, zum Beispiel für eine Kulisse im Hintergrund.
- **Pflanzen:** Gras, Farn, Blume, Pilz, dürrer Busch, Schilf, Kaktus, Seetang und Ranken. „Anzahl“ und „Streuung“ verteilen sie zufällig. Ranken hängen vom Drehpunkt nach unten, mehrere davon in einer Reihe.
- **Wasser und Wolken:** Die Größe bestimmt das Feld, nicht die Größe der Stücke. „Verteilung“ würfelt neu. Damit die Schatten der Figuren scharf bleiben, werfen beide anfangs keinen Schatten.
- **Sonne / Mond:** vier Mondphasen oder eckige Sonne mit drei Ringen. Breite, Farbe und Deckkraft jedes Rings sind einzeln einstellbar. Er leuchtet, beleuchtet aber nichts; dafür eine „Sonne“ oder ein „Randlicht“ aus derselben Richtung nehmen.

## Effekte

- **Effekt hinzufügen:** „Hinzufügen“ > „Effekt“, dann unter „Art“ eine von 48 Arten wählen, zum Beispiel Rauch, Feuer, Herzen, Noten, Portal, Regen, Kirschblüten, Blitz oder Feuerwerk.
- **Flache Pixelbilder** wie im Spiel sind der Standard. Sie drehen sich immer zur Kamera. Rauch, Feuer, Blasen, Funken, Brocken und Funkeln gibt es unter „Form“ auch aus Würfeln.
- **Textur:** eingebaut, „Passendes“ aus dem aktiven Pack, frei aus einem Pack oder ein eigenes PNG. Mehrere quadratische Bilder nebeneinander sind verschiedene Varianten.
- **Einstellen:** „Häufigkeit“ ist die Zahl der Teilchen, „Dichte“ zieht sie zur Mitte zusammen oder verteilt sie. „Breite“ und „Höhe“ bestimmen das Feld, „Pixelgröße“ die Stücke. „Verteilung“ würfelt neu.
- **Lichtsäule:** leuchtender Schacht, etwa aus einem Kessel oder unter einer Figur. Größe und Richtung mit E und R, dazu zwei Farben, Form, Auslaufen und einzelne Strahlen. „Beleuchtet Objekte“ färbt alles, was darüber und daneben steht, von unten; „Licht reicht …“ bestimmt, wie weit. Bis zu vier Säulen leuchten gleichzeitig.
- **Beleuchtet Umgebung:** macht den Effekt zu einer Lampe in seiner Farbe, ohne eigene Schatten. Bei Feuer ist das eingeschaltet. Viele Lampen in einer Szene bremsen die Ansicht.
- **Bewegungsstreifen** beginnen am Drehpunkt und laufen nach hinten. Mit derselben Drehung wie die Figur liegen sie genau hinter ihr.
- **An der Figur befestigen:** Über „Hängt an“ kommt ein Effekt in die Hand, auf den Kopf oder den Rücken und bewegt sich mit.

## Look und Export

- **Look:** Im Reiter „Look“ rechts. Presets enthalten Stil, Umgebungslicht sowie Farbe, Stärke und Weichheit der Sonne, aber nicht ihre Richtung.
  Eigene Presets liegen im Speicher dieses Browsers; zum Sichern „Exportieren“ nutzen. Der aktuelle Look wird außerdem im Projekt gespeichert.
- **Schärfe:** Das Bild wird nach jeder Änderung kurz grob und glättet sich dann in 32 Teilbildern.
  Ruckelt eine Bewegung, sinkt währenddessen die Auflösung. Der Export ist davon nie betroffen.
- **Bild exportieren:** speichert das Bild der Render-Kamera oder die aktuelle Ansicht als PNG, auf Wunsch mit transparentem Hintergrund.
  Die Auflösung ist frei wählbar (bis 16384 Pixel je Seite, höchstens 100 Megapixel). Linienbreiten passen sich an. Esc bricht ab.

## Gemalter Look

- **Fertige Looks:** „Vektor“ (kräftige Verläufe, helle Lichtkanten), „Wüste“, „Verlies“ und „Unterwasser“. Für die letzten drei steht unter „Umgebung“ > „Verlauf“ ein Hintergrund mit demselben Namen, zu „Vektor“ passt „Wiese“.
- **Verlauf je Fläche:** Jede Fläche wird auf der Lichtseite zur Sonne hin heller, auf der Schattenseite zum Boden hin.
- **Hell zum Licht** (bei „Außenkontur“): Umrisse, die zur Sonne zeigen, werden helle Lichtkanten statt dunkler Striche.
- **Folgen der Sonne** (Haken bei „Innenkanten“): Die hellen Linien liegen nur noch an Kanten, die zur Sonne zeigen, auch am Umriss. Dreht sich die Sonne, wandern sie mit. Auf der Sonnenseite liegt die Lichtlinie direkt am Rand und ersetzt dort die dunkle Außenkontur, überall sonst bleibt die Kontur.
- **Linien an Skins:** „Außenkontur (dunkle Linien)“ und „Innenkanten (helle Linien)“ haben Stärke, Dicke, Helligkeit und eine eigene Farbe.
- **Linien je Objekt:** Die Regler unter „Look“ gelten für alles. Figuren, Items, Modelle, Schematics, Gruppen und andere Objekte haben unter „Objekt“ > „Linien“ die Wahl zwischen „Wie Look“, „Keine“ und „Eigene“. „Eigene“ beginnt mit den aktuellen Werten. Was an dem Objekt hängt, übernimmt seine Linien, bis es selbst welche bekommt: So kann ein Schwert andere Linien haben als die Figur, die es hält.
- **Nebelwände:** bis zu fünf Stufen hinter der Figur, jede mit Abstand, Stärke und Farbe. Zu finden unter „Look“ und direkt beim ausgewählten Bau. „Drei Stufen“ verblasst zum Himmel, „Dunkle Höhle“ wird nach hinten schwarz. „Eckig nach Blöcken“ lässt die Grenze an Blöcken entlanglaufen, „Weicher Übergang“ macht daraus einen Verlauf.
- **Licht von unten:** farbiger Schein, der nach oben ausläuft. Er kommt nicht von einer Lampe und wirft keinen Schatten.
- **Tiefennebel:** färbt alles ein, was weit hinter der Figur steht. Die Entfernung zählt ab der Figur, Zoomen ändert sie also nicht. Der Hintergrund selbst bleibt, wie er ist.
  Die Knöpfe „Ferne“, „Morgennebel“, „Dicht“ und „Bodennebel“ stellen Tiefennebel und Dunst zusammen ein und nehmen die Farbe vom Hintergrund.

## Leuchten und Atmosphäre

- **Looks:** „Key-Art“ für helles Sonnenlicht, „Neon-Nacht“ für dunkle Szenen mit Leuchteffekten, „Tempel“ für warmes, dunstiges Licht.
- **Leuchten:** Würfel, Modelle, einzelne Modellteile und Figuren haben den Regler „Leuchten“. Der Lichtschein drumherum steht im Reiter „Look“.
  Bei Modellen und Figuren lässt sich das auf Pixel einer Farbe begrenzen, bei Figuren auch über einen Leucht-Skin (PNG im Skin-Format mit nur den leuchtenden Pixeln).
- **Leuchteffekte:** Items, Modelle, Figuren, Würfel, Schrift und Pflanzen haben unter „Leuchten“ fertige Effekte: Laterne, Kerze, Glut, Seelenfeuer, Giftig und Magie. Sie stellen nur die Regler darunter ein, alles lässt sich danach ändern.
  „Laterne“, „Glut“ und „Seelenfeuer“ lesen Form und Farben des Modells und lassen nur das leuchten, was nach Licht aussieht: die Scheibe der Laterne, das Gesicht des Kürbisses. Einzeln geht das mit „Leuchtende Pixel finden“.
- **Licht abgeben:** beleuchtet die Umgebung, mit „Licht wirft Schatten“ auch mit Schatten. Das Licht kommt von den leuchtenden Pixeln, von oben (Docht) oder aus der Mitte, und seine Farbe aus dem Modell oder aus der eigenen Wahl. „Schein in der Luft“ ist der weiche Schimmer rund um die Quelle.
  Höchstens 24 Lichtstellen gleichzeitig; gibt es mehr, zählen die hellsten und nächsten.
- **Flamme, Funken, Flackern:** Der Regler „Ablauf“ fährt an jede Stelle der Bewegung, „Abspielen“ zeigt sie in Echtzeit. Das Ende geht ohne Sprung in den Anfang über.
- **Bauten:** „Lichter einschalten“ lässt Laternen, Fackeln, brennende Kerzen, Lava, Leuchtsteine und andere leuchtende Blöcke Licht in ihrer Farbe abgeben. Kerzen und Fackeln bekommen Flammen, ausgeschaltete Lampen und nicht brennende Kerzen bleiben dunkel.
- **Verzauberung:** „Verzaubert“ bei Items, Modellen, Würfeln, Schrift und Figuren legt den wandernden Schimmer darüber, bei Figuren auf die Rüstung oder auf alles. „Ablauf“ verschiebt ihn, dazu Stärke, Farbe und Streifengröße.
- **Leuchtrand:** weicher Schein um den Umriss eines Objekts, mit eigener Farbe. Bei einer Figur umgibt er auch alles, was sie trägt.
  Was davor steht, verdeckt ihn. Wie weit er reicht, steht im Reiter „Look“ bei „Lichtschein“ und gilt für alle Leuchtränder.
- **Lichtstrahlen:** Regler bei Sonne, Randlicht und Spotlicht. Figuren werfen darin sichtbare Schatten. Vor leerem Hintergrund sind sie genauso hell wie vor Objekten. Höchstens vier Lampen gleichzeitig.
- **Transparenter Export:** Lichtschein und Strahlen bleiben halbtransparent erhalten, Dunst liegt nur auf den Objekten.
- **Partikel:** schwebende Würfelchen. Die Größe des Objekts bestimmt den Raum, nicht die Größe der Teilchen.
- **Kontaktschatten, Dunst, Farbkorrektur, Vignette:** im Reiter „Look“. „Auch Hintergrund“ wendet die Farbkorrektur auf das ganze Bild an.

## Hintergrund und Licht

Nichts auswählen (Esc), dann steht rechts „Umgebung“.

- **Hintergrund:** Farbe, Verlauf, Himmel, eigenes Bild oder 360°-Bild. PNG, JPG, WebP und HDR (`.hdr`) lassen sich auch ins Fenster ziehen; Bilder im Format 2:1 werden ein 360°-Bild.
  Mit Tiefenschärfe wird auch der Hintergrund unscharf. „Licht an Himmel anpassen“ übernimmt Farben und Sonnenrichtung aus dem Himmel oder 360°-Bild.
  Steht die Sonne hinter der Figur, liegt deren Vorderseite dann im Schatten. Heller wird sie mit mehr Umgebungslicht oder einer gedrehten „Sonne“.
- **Himmel:** Vorlagen wie „Tag“, „Abendrot“ oder „Sternenklar“, danach einzeln einstellbar: Farben, Sonne mit Schein und Strahlenkranz, Mond mit Phasen, Sterne und Blockwolken. Größe oder Menge 0 schaltet ein Teil aus.
  Der Himmel dreht sich mit der Kamera. „Sonne ins Bild holen“ rückt sie nach rechts oben ins Kamerabild.
  Die Objekte „Wolken“ und „Mond“ unter „Hinzufügen“ stehen dagegen in der Szene und lassen sich frei verschieben.
- **Verlauf:** zwei oder drei Farben, gerade, kreisförmig, als Raute oder gespiegelt. „Farbstufen“ macht harte Bänder daraus.
- **Farbschein 1 und 2:** zwei weiche Farbflecke, frei platzierbar.
- **Formen:** Strahlen, Streifen, Ringe, Dreiecke, Schachbrett, großer Kreis, schwebende Blöcke und mehr. Farbe, Größe, Winkel, Lage und Deckkraft sind einstellbar. Formen, Farbschein und Körnung liegen über jedem Hintergrund, auch über Himmel und Bild.
- **Schattenfänger:** Beim Boden „Nur Schatten zeigen“ einschalten. Das funktioniert auch im transparenten Export.
- **Flecken:** Beim Boden streut „Flecken“ kleine helle und dunkle Rechtecke, auch zusammen mit „Nur Schatten zeigen“. Zum Rand des Bodens hin laufen sie aus.
- **Studio-Bühne:** Boden mit rundem Übergang zur Rückwand, ohne sichtbaren Horizont.
- **Punkt- und Spotlicht:** Die Lampengröße bestimmt, wie weich der Schattenrand ist.
- **Randlicht:** Steht hinter der Figur und lässt ihre Umrisse in seiner Farbe leuchten. Bis zu vier Leuchtkanten gleichzeitig.
- **Zielt auf Figur:** Lampe einfach verschieben, sie dreht sich mit. Modelle zählen dabei nur mit, wenn sie die Figur berühren, etwa ein Fahrrad.

## Kamera

- **Kamera-Ansicht (C):** Blick durch die Render-Kamera mit Bildrahmen. Links ziehen kreist um das Motiv, rechts ziehen verschiebt, das Mausrad fährt vor und zurück.
  In der freien Ansicht zeigt das kleine Bild unten rechts live, was die Kamera sieht.
- **Sichtfeld (FOV):** Der Regler „FOV“ oben im Bild geht von 5° bis 120°. In der Kamera-Ansicht ändert er die Render-Kamera und damit das fertige Bild, sonst nur die freie Ansicht. Ein kleiner Wert wirkt nah und flach wie ein Teleobjektiv, ein großer weit und räumlich. Doppelklick stellt den Standard her. Jede Kamera hat ihr eigenes Sichtfeld, es steht auch unter „Objekt“.
  „Freie Ansicht übernehmen“ nimmt ein selbst eingestelltes Sichtfeld mit.
- **Bildformat:** Seitenverhältnis und Auflösung stehen bei der Kamera und im Export-Menü und werden im Projekt gespeichert.
- **Presets:** Die fertigen richten die Kamera auf das Motiv aus. Eigene merken sich die genaue Kamerastellung.
- **Tiefenschärfe:** Scharf ist das Gesicht der Figur, eine feste Entfernung oder das, was du über „Schärfe im Bild wählen“ anklickst. Eine größere Blendenöffnung ergibt mehr Unschärfe.
- **Mehrere Kameras:** „Durch Kamera sehen“ macht die ausgewählte zur Render-Kamera.

## Wenn etwas nicht klappt

- **„Port 5173 is already in use“:** Das Programm läuft schon. Im Browser `http://localhost:5173` öffnen oder das andere Fenster schließen.
- **Ansicht ruckelt:** Zuerst Lichtstrahlen und Kontaktschatten ausschalten, dann das kleine Kamerabild und die Auflösung der Schatten verringern.
  Prüfen, ob in den Browser-Einstellungen die Hardwarebeschleunigung an ist.
- **Export bricht ab:** Kleinere Auflösung wählen oder andere Programme schließen, die viel Grafikspeicher brauchen.
- **Eigene Presets fehlen:** Sie gehören zu einem Browser. In einem anderen über „Exportieren“ und „Importieren“ übernehmen.

Maße: 1 Einheit = 1 Block = 16 Pixel. Vorne ist +Z.

## Entwicklung

`npm test`, `npm run typecheck`, `npm run build`

- `src/core`: Datenmodell, Undo, Projektdatei (ohne Oberfläche, getestet)
- `src/viewport`: 3D-Ansicht und Gizmo
- `src/ui`: Leisten und Panels
- `desktop`: Hülle für Windows (Electron). Installer bauen: erst `npm ci`, dann im Ordner `desktop` `npm ci` und `npm run installer`; er liegt danach in `desktop/release`.
