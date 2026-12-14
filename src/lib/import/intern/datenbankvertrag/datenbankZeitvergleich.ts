// Q bestimmt die Reihenfolge bestätigter Quellenbeobachtungen.
type Zeitangaben = { quellabrufzeit?: Date; letzteNeuerung?: Date };

/** Die App duldet Zeitangaben bis 1 Stunde nach der lokalen Uhr (abweichende Geräteuhr).
 * Die Cloud prüft streng gegen ihre Uhr. Gleicher Wert nativ: `UHRTOLERANZ_SEKUNDEN`. */
const APP_UHRTOLERANZ_MS = 60 * 60 * 1000;

/** Prüfzeitpunkt der App für Zeitangaben: lokale Uhr zuzüglich Toleranz. */
export function appPruefzeitpunkt(jetzt = Date.now()): Date {
  return new Date(jetzt + APP_UHRTOLERANZ_MS);
}

/** Nur in der App verwendet; daher standardmäßig mit App-Toleranz. */
export function vergleicheDatenbankzeiten(
  lokal: Zeitangaben,
  datenbank: Required<Zeitangaben>,
  jetzt = appPruefzeitpunkt().getTime(),
): 'keineUebernahme' | 'bestaetigen' | 'herunterladen' | 'ungueltigesAngebot' {
  const dbQ = gueltigeZeit(datenbank.quellabrufzeit, jetzt);
  const dbN = gueltigeZeit(datenbank.letzteNeuerung, jetzt);
  if (dbQ === undefined || dbN === undefined || dbN > dbQ) return 'ungueltigesAngebot';

  const lokaleQ = gueltigeZeit(lokal.quellabrufzeit, jetzt);
  const lokaleN = gueltigeZeit(lokal.letzteNeuerung, jetzt);
  if (lokaleQ === undefined) return 'herunterladen';
  if (dbQ <= lokaleQ) return 'keineUebernahme';
  return dbN === lokaleN ? 'bestaetigen' : 'herunterladen';
}

function gueltigeZeit(datum: Date | undefined, jetzt: number): number | undefined {
  if (!datum) return undefined;
  const zeit = datum.getTime();
  return zeit <= jetzt && datum.getUTCFullYear() > 0 ? zeit : undefined;
}
