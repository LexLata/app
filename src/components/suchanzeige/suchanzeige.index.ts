// suchanzeige.index.ts
// Öffentliche Einstiege für die Suchanzeige.

/** Zeigt das gesteuerte Suchfeld mit Lösch-Knopf. Änderungen und Löschungen gehen an den Aufrufer. */
export { SuchleisteKopf } from './SuchleisteKopf';

/** Zeigt den übergebenen Hinweistext, wenn keine Ergebnisse angezeigt werden. */
export { SuchleisteKeinErgebnis } from './SuchleisteKeinErgebnis';

/** Zeigt die Moduswahl und optional den nächsten Volltextsuchbereich. Aktiver Modus bleibt beim Klick erhalten. */
export { SuchmodusLeiste } from './SuchmodusLeiste';

/** Zeigt im abgeschlossenen leeren Öffnen-Ergebnis die Aktion zur Volltextsuche mit dem Originaltext. */
export { VolltextWechselangebot } from './SuchwechselZeile';

/** Zeigt die allgemeine, vom Aufrufer aktivierte Wechselaktion der Volltextsuche zum Öffnen. */
export { OeffnenWechselangebot } from './SuchwechselZeile';
