// datenordner.ts
// Ermittelt den LexLata-Datenordner und öffnet ihn im Dateimanager (Desktop).
// Das Öffnen übernimmt der native Befehl datenordner_oeffnen: Er nimmt nur einen
// relativen Ordner an, prüft ihn und öffnet nur existierende Ordner im
// Datenordner. Die Oberfläche selbst hat keine Opener-Berechtigung.
//
// Den Datenordner löst ausschließlich Rust auf (app_daten_basis_pfad() in
// lib.rs, auf allen Plattformen); dieselbe Funktion verwenden alle nativen
// Dateioperationen. Die Oberfläche bezieht den absoluten Pfad nur über den
// Befehl datenordner_pfad, ohne eigene Pfadregel oder Rückgriff. Ein
// erfolgreich gelieferter Pfad wird für die Laufzeit der App gecacht (ändert
// sich nie); ein Fehler oder ungültiger Pfad wird nicht gecacht, der nächste
// Aufruf fragt erneut nativ an.
// Dateizugriffe darin bündelt persistenz/kern/dateizugriff/appDatenZugriff.ts.
import { rufeBefehl } from './tauri-befehle/tauri-befehle.index';

let basisPfadPromise: Promise<string> | null = null;

async function holeBasisPfad(): Promise<string> {
  const pfad = await rufeBefehl('datenordner_pfad');
  if (typeof pfad !== 'string' || pfad === '') {
    throw new Error('Datenordner konnte nicht ermittelt werden: ungültiger Pfad');
  }
  return pfad;
}

/** Absoluter Pfad des LexLata-Datenordners (vom nativen Befehl). */
export function appDatenBasisPfad(): Promise<string> {
  if (!basisPfadPromise) {
    const anfrage = holeBasisPfad();
    basisPfadPromise = anfrage;
    anfrage.catch(() => {
      if (basisPfadPromise === anfrage) basisPfadPromise = null;
    });
  }
  return basisPfadPromise;
}

/** Öffnet den Datenordner; mit einer Datei (relativ zum Datenordner) den
 * Ordner, in dem sie liegt. Ordner außerhalb des Datenordners lehnt der native
 * Befehl ab (abgelehntes Promise). */
export async function oeffneDatenordner(datei?: string): Promise<void> {
  const ordner = datei?.split(/[\\/]/).slice(0, -1).join('/');
  await rufeBefehl('datenordner_oeffnen', ordner ? { relativerOrdner: ordner } : {});
}
