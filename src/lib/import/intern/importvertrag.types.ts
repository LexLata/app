// Gemeinsame Ergebnis-, Fehler- und Fortschrittstypen für Quellen und Importabschluss.

import type { ImportindexKategorie } from '@/lib/domain/gesetz/normgeber';
import type { GesetzDarstellung } from '@/lib/domain/gesetz/gesetzTypes';
import type { EuFassungsstand, EuNichtBeschaffbar } from '@/lib/domain/gesetz/euFassungswahl';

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

/** EU-Erstimport: ersetzt vor dem Speichern die beschaffte Fassung (tatsächlicher Fassungsstand)
 * durch eine nach der Erstimport-Rangfolge bessere. Erhält die im Direktweg belegt nicht
 * beschaffbaren Fassungen und meldet bei erfolgreichem Ersatz selbst einen verbleibenden
 * Fassungsmangel. Ohne Ersatz (`ergebnis` fehlt) bleibt die beschaffte Fassung;
 * `nichtBeschaffbar` nennt dann zusätzlich die erfolglos versuchten Ersatzangebote. */
export type EuRueckfallErsatz = (
  stand: EuFassungsstand,
  nichtBeschaffbar: readonly EuNichtBeschaffbar[],
) => Promise<{ ergebnis?: ImportEinzelErgebnis; nichtBeschaffbar: readonly EuNichtBeschaffbar[] }>;

export type AktualisierungsKategorie = 'unveraendert' | 'aktualisiert';

/** `keineUebernahme`: regulär geprüft, aber keine geeignete Fassung zum Übernehmen oder
 * Bestätigen verfügbar; kein Fehler, keine neue Quellabrufzeit, der Bestand bleibt unverändert. */
export type AktualisierungsErgebnis =
  | { art: 'erfolg'; gesetz: GesetzDarstellung; kategorie: AktualisierungsKategorie }
  | { art: 'keineUebernahme' }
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
