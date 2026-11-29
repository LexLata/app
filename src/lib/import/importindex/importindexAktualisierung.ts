// importindexAktualisierung.ts
// Quellenwahl für die Live-Aktualisierung des Importindex; die Implementierung
// (Bund, BW oder Europa) wird erst im Vorgang dynamisch geladen.

import {
  NORMGEBER_DE_BW,
  NORMGEBER_EU,
  type ImportindexKategorie,
} from '@/lib/domain/gesetz/normgeber';
import type { ImportindexErstellungErgebnis } from '@/lib/import/intern/importindexbestand/importindexbestand.index';

/** Vertrag aus Aufrufersicht: importindex.index.ts. */
export async function aktualisiereImportindex(
  kategorie: ImportindexKategorie,
): Promise<ImportindexErstellungErgebnis> {
  if (kategorie === NORMGEBER_EU) {
    const { erstelleEuImportindex } = await import('./importindexErstellungEU');
    return erstelleEuImportindex();
  }
  if (kategorie === NORMGEBER_DE_BW) {
    const { erstelleLandesrechtBWImportindexNeu } = await import('./importindexErstellungBW');
    return erstelleLandesrechtBWImportindexNeu();
  }
  const { erstelleBundesImportindex } = await import('./importindexErstellungBund');
  return erstelleBundesImportindex();
}
