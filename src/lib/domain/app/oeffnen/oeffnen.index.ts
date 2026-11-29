// oeffnen.index.ts
// Interface der gemeinsamen Gesetzes- und Normsuche.

/** Letzte Anzeige je Gesetzesreferenz-Schlüssel als Zeitstempel in Millisekunden. */
export type { Anzeigezeitpunkte } from './oeffnenAnzeige';

/** Zerlegte Eingabe: Norm-/Artikelnummer oder Erwägungsgrund und optionale Gesetzeseingabe. */
export type { Suchanfrage } from './oeffnenAnfrage';

/** Zerlegt eine Eingabe ohne Laden, Import, Navigation oder Änderung der Eingabedaten. */
export { parseSuchanfrage } from './oeffnenAnfrage';

/** Ein installiertes Gesetz oder ein noch nicht installiertes Importangebot. */
export type { SucheTreffer } from './oeffnen';

/** Anzeigetext je Quelle für den Hinweis bei Importangeboten. */
export { IMPORTINDEX_QUELLE_TEXT } from './oeffnen';

/** Bisherige Suche für Suchlink-Navigation und sonstige Aufrufer außerhalb der
 * Öffnen-Oberflächen; ohne Import oder Navigation, höchstens 30 Treffer. Anzeigezeitpunkte
 * ordnen nach letzter Anzeige, bei gleichen oder fehlenden Zeitpunkten bleibt die bisherige
 * Rangfolge. aktivesElementId gibt den Artikelkontext nur im gemeinten aktiven Gesetz vor
 * (Darstellungs-ID). Leere Eingabe: installierte Gesetze, zuletzt angezeigte zuerst. */
export { berechneTreffer } from './oeffnen';

/** Vorschlagsvertrag der Öffnen-Oberflächen in zwei Schritten.
 * 1. berechneVorlaeufigeVorschlaege(suchtext, eintraege, aktivesGesetz, anzeigezeitpunkte?,
 *    aktivesElementId?) liefert ohne Importindex installierteTreffer und brauchtImportindex;
 *    je Anfrage und Bestand einmal berechnen und beim Eintreffen des Index wiederverwenden.
 * 2. vervollstaendigeVorschlaege(vorlaeufig, importindexEintraege | null, euDurchfuehrungsaktSuche?)
 *    liefert die endgültige Trefferliste (höchstens 30); ohne Indexbedarf oder Index die
 *    installierten Treffer.
 * Leere Eingabe oder „§“ allein: zuletzt angezeigte lesbare Gesetze, weitere installierte aus
 * der Gesetzesrangliste, dann deren Importangebote; Indexbedarf nur unter 30 Vorschlägen.
 * Reine Normeingabe: aktives Gesetz, dann übrige nach Anzeige; nur ohne Treffer Indexbedarf
 * und Importangebote aus der Gesetzesrangliste. Gesetzeseingabe und mögliche Zahlentitel:
 * bisherige Suche mit Indexbedarf; Importangebote gleicher Relevanz nach der Rangliste.
 * Importangebote zeigen nie eine Normnummer. */
export { berechneVorlaeufigeVorschlaege, vervollstaendigeVorschlaege } from './oeffnenVorschlaege';

/** Eindeutige Listenschlüssel je Treffer, auch bei gleichen Treffern. */
export { trefferSchluessel } from './oeffnenTrefferSchluessel';

/** Einzelziel einer Norm; liefert null, wenn keine Norm passt oder Normpräfixe fehlen. */
export { loeseNormzielAuf } from './oeffnen';

/** Prüft, ob die Gesetzeseingabe eine zusätzliche Importindexprüfung benötigt. */
export { brauchtImportindexPruefung } from './oeffnen';

/** Vollständiger persistierbarer Eintrag; unlesbare Dateien haben keine Suchdaten. */
export type {
  Suchverzeichniseintrag,
  LesbarerSuchverzeichniseintrag,
  Suchnorm,
  Dateistempel,
} from './suchbestand/suchverzeichnis';
export { leiteSuchverzeichniseintragAb } from './suchbestand/suchverzeichnis';
