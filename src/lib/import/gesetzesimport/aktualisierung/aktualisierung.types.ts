// Kandidatenauswahl und Sammelergebnisse der Gesetzesaktualisierung.

import type { LesbarerSuchverzeichniseintrag } from '@/lib/domain/app/oeffnen/oeffnen.index';
import type { GesetzDarstellung, Gesetzesreferenz } from '@/lib/domain/gesetz/gesetzTypes';
import type {
  AktualisierungsErgebnis,
  ImportFehler,
} from '@/lib/import/intern/importvertrag.types';

/** Einzelabschluss mit Abbruchsignal. Ein gelöschter Kandidat wird übersprungen. */
export type EinzelaktualisierungsErgebnis =
  | AktualisierungsErgebnis
  | { art: 'abgebrochen' }
  | { art: 'uebersprungen'; fehler?: ImportFehler };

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
  nachricht: string | null;
} & (
  | { art: 'abgeschlossen' }
  | { art: 'abgebrochen' }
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
  | { art: 'ausgefuehrt'; ergebnis: GesetzAktualisierungsErgebnis };
