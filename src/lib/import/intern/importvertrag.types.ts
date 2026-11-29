// Gemeinsame Ergebnis-, Fehler- und Fortschrittstypen für Quellen und Importabschluss.

import type { ImportindexKategorie } from '@/lib/domain/gesetz/normgeber';
import type { GesetzDarstellung } from '@/lib/domain/gesetz/gesetzTypes';

export type ImportFehlerGrund =
  | 'laden'
  | 'nichtVerfuegbar'
  | 'nichtImIndex'
  | 'keineVerbindung'
  | 'download'
  | 'entpacken'
  | 'format'
  | 'speichern'
  | 'bereitsVorhanden'
  | 'beschaeftigt'
  | 'sonstiger';

export interface ImportFehler {
  grund: ImportFehlerGrund;
  meldung: string;
}

/** Fortschrittsmeldung innerhalb eines einzelnen Importvorgangs. */
export interface ImportFortschritt {
  phase: 'download' | 'entpacken' | 'parsen' | 'vertaggen' | 'speichern' | 'fertig';
  meldung: string;
}

export type ImportEinzelErgebnis =
  { art: 'erfolg'; gesetz: GesetzDarstellung } | { art: 'fehler'; fehler: ImportFehler };

export type AktualisierungsKategorie = 'unveraendert' | 'aktualisiert';

export type AktualisierungsErgebnis =
  | { art: 'erfolg'; gesetz: GesetzDarstellung; kategorie: AktualisierungsKategorie }
  | { art: 'fehler'; fehler: ImportFehler };

/** Das konkrete Reparaturziel; gleichnamige Gesetze anderer Quellen sind eigenständig. */
export interface GesetzReparaturZiel {
  dateiBasis: string;
  kurztitel: string;
  quelle: ImportindexKategorie;
}

/** Optionale Zielprüfung für Quellenimporte. Der Callback prüft den aktuellen
 * Dateizustand unmittelbar vor dem Schreiben und bricht bei Bedarf durch Werfen ab. */
export interface GesetzImportZielpruefung {
  ziel: GesetzReparaturZiel;
  vorSchreiben: () => Promise<void>;
}
