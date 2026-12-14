// suchansicht.index.ts
// Gemeinsame Suchansicht für Norm öffnen und Volltextsuche.

/**
 * Zeigt Suchfeld, Modusleiste (aus wirksamem Suchziel und Moduswahl gebildet) und den
 * Ergebnisinhalt des aktiven Suchmodus; Platzhalter und Inhalt folgen dem Suchmodus. Wechsel über
 * Modusleiste und Ergebnisinhalte erreichen `moduswahl.wechseln` nur ungesperrt (Sperre von außen
 * oder laufender Import im Normmodus-Inhalt; die wirksame Sperre wird über `onWechselsperre`
 * gemeldet). Das Eingabefeld behält bei Modus- und Bereichswechseln Identität, Suchtext, Fokus und
 * Cursor; beim ersten Aktivwerden erhält es den Fokus mit Cursor am Ende, beim erneuten Aktivwerden
 * den Fokus ohne Cursorbewegung. Plattformadapter ergänzen den Kopf (Tastatur, Cursor, Zurück,
 * Menü) und liefern die Ergebnisinhalte; die Suchsitzung führt der Aufrufer.
 */
export { Suchansicht } from './Suchansicht';
export type { SuchansichtProps } from './Suchansicht';

/** Zeigt den übergebenen Hinweistext, wenn keine Ergebnisse angezeigt werden. */
export { SuchleisteKeinErgebnis } from './SuchleisteKeinErgebnis';

/** Zeigt im abgeschlossenen leeren Öffnen-Ergebnis die Aktion zur Volltextsuche mit dem Originaltext. */
export { VolltextWechselangebot } from './SuchwechselZeile';

/** Zeigt die allgemeine, vom Aufrufer aktivierte Wechselaktion der Volltextsuche zum Öffnen. */
export { OeffnenWechselangebot } from './SuchwechselZeile';
