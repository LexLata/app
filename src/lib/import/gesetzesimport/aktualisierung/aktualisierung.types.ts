// Kandidatenauswahl und Sammelergebnisse der Gesetzesaktualisierung.

import type { LesbarerSuchverzeichniseintrag } from '@/lib/domain/app/oeffnen/oeffnen.index';
import type { GesetzDarstellung, Gesetzesreferenz } from '@/lib/domain/gesetz/gesetzTypes';
import type { ImportFehler } from '@/lib/import/intern/importvertrag.types';

export interface GesetzAktualisierungsErgebnis {
  aktualisierteReferenzen: Gesetzesreferenz[];
  unveraenderteGesetze: GesetzDarstellung[];
  fehlgeschlagene: { gesetz: Gesetzesreferenz; fehler: ImportFehler }[];
  nachricht: string | null;
}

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
  /** Keine der benötigten Quellen erreichbar; stiller Abbruch, nächster Durchlauf versucht es erneut. */
  | { art: 'keineVerbindung' }
  | { art: 'importindexNichtLesbar' }
  | { art: 'ausgefuehrt'; ergebnis: GesetzAktualisierungsErgebnis };
