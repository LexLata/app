// oeffnen.index.ts
// Interface der gemeinsamen Gesetzes- und Normsuche.

/** Letzte Anzeige je Gesetzesreferenz-Schlüssel als Zeitstempel in Millisekunden. */
export type { Anzeigezeitpunkte } from './oeffnenAnzeige';

/** Zerlegte Eingabe: Norm-/Artikelnummer oder Erwägungsgrund und optionale Gesetzeseingabe. */
export type { Suchanfrage } from './oeffnenAnfrage';

/** Zerlegt eine Eingabe ohne Laden, Import, Navigation oder Änderung der Eingabedaten. */
export { parseSuchanfrage } from './oeffnenAnfrage';

/** Deutet einen vollständigen Kurztitel oder Alternativnamen im Originaltext.
 * Berücksichtigt eine im Suchauftrag bereits zugeordnete exakte EG-Variante.
 * Liefert null, wenn die Eingabe keinen zulässigen Namen am Ende enthält. */
export { anfrageFuerKurztitel } from './oeffnenAnfrage';

/** Ein installiertes Gesetz oder ein noch nicht installiertes Importangebot. */
export type { SucheTreffer } from './oeffnen';

/** Anzeigetext je Quelle für den Hinweis bei Importangeboten. */
export { IMPORTINDEX_QUELLE_TEXT } from './oeffnen';

/** Gemeinsame Gesetzes- und Normsuche ohne Import oder Navigation, höchstens 30 Treffer.
 * Gesetzeseingabe: Titelrelevanz, dann Installationsstatus, Anzeige und Gesetzesrangliste.
 * Bei reiner Normeingabe hat das aktive Gesetz Vorrang, bei leerer Eingabe werden lesbare
 * installierte Gesetze nach Anzeige und Gesetzesrangliste geordnet.
 * `aktivesElementId` (Darstellungs-ID) gibt den Artikelkontext im gemeinten aktiven Gesetz vor. */
export { berechneTreffer } from './oeffnen';

/** Vorschlagsvertrag der Öffnen-Oberflächen in zwei Schritten.
 * 1. berechneVorlaeufigeVorschlaege(suchtext, eintraege, aktivesGesetz, anzeigezeitpunkte?,
 *    aktivesElementId?) liefert die zerlegte Anfrage, den Indexbedarf und bei Bedarf installierte Treffer;
 *    je Anfrage und Bestand einmal aufrufen und beim Eintreffen des Index wiederverwenden.
 * 2. vervollstaendigeVorschlaege(vorlaeufig, importindexEintraege | null, euDurchfuehrungsaktSuche?)
 *    liefert die endgültige Trefferliste (höchstens 30); ohne Indexbedarf oder Index die
 *    installierten Treffer.
 * Leere Eingabe oder „§“ allein: alle lesbaren installierten Gesetze bis zur Obergrenze.
 * Bei weniger als 30 installierten Treffern wird aus der Gesetzesrangliste aufgefüllt.
 * Reine Normeingabe: aktives Gesetz, dann übrige nach Anzeige und Gesetzesrangliste. Nur ohne Treffer Indexbedarf
 * und Importangebote aus der Gesetzesrangliste. Gesetzeseingabe und mögliche Zahlentitel:
 * gemeinsame Trefferberechnung mit Indexbedarf.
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

/** Bereitet normalisierte Kurztitel aus den jeweils bekannten lesbaren Einträgen vor.
 * EU-Alternativnamen von Durchführungsakten erfordern die entsprechende Sucheinstellung. */
export { bereiteKurztitelFuerWechselangebotVor } from './oeffnenWechselangebot';

/** Prüft normtypischen Beginn oder einen exakten vorbereiteten Kurztitel, ohne ein Ziel aufzulösen. */
export { istEingabeFuerOeffnen } from './oeffnenWechselangebot';

/** Leitet die Suchdaten eines effektiven Importbestands im Arbeitsspeicher ab.
 * Wiederholte Aufrufe mit denselben Quellarrays verwenden deren Vorbereitung erneut.
 * Bei einer Änderung neue Quellarrays übergeben. Schreibt keine Dateien. */
export { bereiteImportindexOeffnenSuchdatenVor } from './suchbestand/oeffnenVorberechnung';

/** Hält die Suchdaten zur gültigen Momentaufnahme lesbarer installierter Gesetze bereit.
 * Dieselbe unveränderte Eintragsliste verwendet dieselbe Vorbereitung. Schreibt keine Dateien. */
export { bereiteInstallierteOeffnenSuchdatenVor } from './suchbestand/oeffnenInstallierte';
