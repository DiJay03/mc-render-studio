/** Alle Kürzel für die Hilfe im Programm. Die Tabelle in der README enthält dieselben, ein Test vergleicht beide. */
export const SHORTCUTS: { group: string; keys: [string, string][] }[] = [
  { group: 'Ansicht', keys: [
    ['Links ziehen / Rechts ziehen / Mausrad', 'Ansicht drehen / verschieben / zoomen'],
    ['F', 'Auswahl fokussieren'], ['C oder Ziffernblock 0', 'Kamera-Ansicht an/aus'], ['V', 'Vorschau ohne Hilfslinien'], ['Ziffernblock 1, 3, 7', 'Vorne, Seite, Oben'],
  ] },
  { group: 'Auswählen und bewegen', keys: [
    ['Klick, Umschalt+Klick', 'Auswählen, Auswahl erweitern'], ['Strg+A, Esc', 'Alles auswählen, Auswahl aufheben'], ['Q, G, R, S', 'Auswählen, Verschieben, Drehen, Skalieren'],
    ['Pfeiltasten, Bild auf/ab', 'Auswahl um einen Einrast-Schritt schieben'], ['L', 'Achsen global/lokal'], ['Strg halten', 'Einrasten kurz umkehren'],
  ] },
  { group: 'Blöcke bauen', keys: [
    ['B', 'Baumodus an/aus'], ['Klick', 'Block setzen, entfernen oder ersetzen'], ['Umschalt+Klick', 'Block entfernen'],
  ] },
  { group: 'Bearbeiten', keys: [
    ['Strg+Z, Strg+Y', 'Rückgängig, Wiederholen'], ['Strg+D, Strg+G, Entf', 'Duplizieren, Gruppieren, Löschen'], ['H, F2', 'Aus-/Einblenden, Umbenennen'],
  ] },
  { group: 'Projekt', keys: [
    ['Strg+S, Strg+Umschalt+S, Strg+O', 'Speichern, Speichern unter, Öffnen'], ['Strg+N, Strg+W', 'Neues Projekt, Projekt schließen'], ['Strg+Tab, Strg+Umschalt+Tab', 'Nächstes, voriges Projekt'], ['Strg+E', 'Bild exportieren'], ['F1 oder ?', 'Hilfe'],
  ] },
];
