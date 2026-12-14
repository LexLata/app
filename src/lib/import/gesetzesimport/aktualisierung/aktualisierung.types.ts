// Kandidatenauswahl und Sammelergebnisse der Gesetzesaktualisierung.

import type { LesbarerSuchverzeichniseintrag } from '@/lib/domain/app/oeffnen/oeffnen.index';
import type { GesetzDarstellung, Gesetzesreferenz } from '@/lib/domain/gesetz/gesetzTypes';
import type { ImportindexDatenbankabgleichErgebnis } from '@/lib/import/importindex/importindex.index';
import type {
  AktualisierungsErgebnis,
  ImportFehler,
} from '@/lib/import/intern/importvertrag.types';

/** Einzelabschluss mit Abbruchsignal. Ein gelöschter Kandidat wird übersprungen. */
export type EinzelaktualisierungsErgebnis =
  | AktualisierungsErgebnis
  | { art: 'abgebrochen' }
  | { art: 'uebersprungen'; fehler?: ImportFehler; geschuetzt?: true };

/** Typisierter manueller Einzelabschluss einschließlich nativer Startentscheidung. */
export type ManuellerEinzelabschluss =
  EinzelaktualisierungsErgebnis | { art: 'startAbgelehnt'; fehler: ImportFehler };

/** Teilabschlüsse bleiben unabhängig vom Gesamtabschluss erhalten. */
export type GesetzAktualisierungsErgebnis = {
  gepruefteReferenzen: Gesetzesreferenz[];
  uebersprungeneReferenzen: Gesetzesreferenz[];
  abgebrocheneReferenzen: Gesetzesreferenz[];
  nichtBegonneneReferenzen: Gesetzesreferenz[];
  aktualisierteReferenzen: Gesetzesreferenz[];
  unveraenderteGesetze: GesetzDarstellung[];
  fehlgeschlagene: { gesetz: Gesetzesreferenz; fehler: ImportFehler }[];
  /** Gespeicherte Q erfolgreich geprüfter Gesetze, etwa zur erneuten Auswertung lokaler Kandidaten. */
  neueQuellabrufzeiten: { gesetz: Gesetzesreferenz; quellabrufzeit: Date }[];
  nachricht: string | null;
} & (
  | { art: 'abgeschlossen' }
  | { art: 'abgebrochen' }
  /** Mit Datenbankwahl gestartet, Index nicht abrufbar; kein Gesetz geprüft.
   * `nichtErreichbar`: Netz- oder Abruffehler; `fehlerhaft`: Format- oder Versionsfehler. */
  | { art: 'datenbankindexFehler'; indexfehler: 'nichtErreichbar' | 'fehlerhaft' }
  | { art: 'startAbgelehnt'; fehler: ImportFehler }
);

/** Auswahl ohne Aktualisierung; ein benötigter unlesbarer Index verwirft den ganzen Bestand. */
export type AktualisierbareGesetzeErgebnis =
  | {
      art: 'ermittelt';
      kandidaten: LesbarerSuchverzeichniseintrag[];
      nichtImImportindex: LesbarerSuchverzeichniseintrag[];
    }
  | { art: 'importindexNichtLesbar' };

/** Registrierung umfasst Indexprüfung und Aktualisierung und wird bei jedem Abschluss freigegeben. */
export type AutomatischeAktualisierungErgebnis =
  | { art: 'zurueckgestellt' }
  | { art: 'abgebrochen' }
  /** Keine der benötigten Quellen erreichbar; stiller Abbruch, nächster Durchlauf versucht es erneut. */
  | { art: 'keineVerbindung' }
  | { art: 'importindexNichtLesbar' }
  /** `nichtErreichbar`: Kandidaten unerreichbarer Quellen, still übergangen und nicht geprüft. */
  | { art: 'ausgefuehrt'; ergebnis: GesetzAktualisierungsErgebnis; nichtErreichbar: number };

/** Automatischer Datenbanklauf mit einem Indexsnapshot für Importindizes und Gesetze. */
export type AutomatischeDatenbankaktualisierungErgebnis =
  | { art: 'zurueckgestellt' }
  | { art: 'abgebrochen' }
  /** Index nicht abrufbar; still, kein Gesetz und kein Importindex geprüft. */
  | { art: 'datenbankindexFehler' }
  | {
      art: 'ausgefuehrt';
      ergebnis: GesetzAktualisierungsErgebnis;
      /** Abgleichergebnisse der Importindizes; leer, wenn sie nicht abgeglichen wurden. */
      importindizes: readonly Pick<ImportindexDatenbankabgleichErgebnis, 'art'>[];
    };
