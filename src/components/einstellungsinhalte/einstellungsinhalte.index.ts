// einstellungsinhalte.index.ts
// Fachliche Einstellungskategorien, gemeinsam für das Desktop-Einstellungsfenster
// und die mobilen Einstellungen, gebunden an den gemeinsamen Bearbeitungszustand.
// Die Hülle liefert den Bearbeitungszustand (mit ihrem Übernahmezeitpunkt), die
// Sprungziel-IDs und die plattformbezogenen Teile.

/** Die vier Kategorien Allgemein, Gesetzestext, Werkzeuge und Erweitert als
 *  Abschnitte mit den IDs `<idPraefix>allgemein|gesetzestext|werkzeuge|erweitert`.
 *  Jede Bedienung ruft `bearbeitung.aendere` bzw. `bearbeitung.zuruecksetzen` auf.
 *  `plattform.art` wählt die plattformbezogenen Teile: Desktop mit App-Update-Suche,
 *  Leisten- und Fensteroptionen; Mobile mit Gesetzestext-Vorschau, Seitenleiste und
 *  Tastatur. */
export { Einstellungskategorien } from './Einstellungskategorien';
