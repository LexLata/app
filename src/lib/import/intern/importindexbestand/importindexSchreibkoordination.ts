// importindexSchreibkoordination.ts
// Serialisiert Schreibabschnitte je Kategorie im Fenster und appweit über die native Dateisperre.
import { mitDateiSperre } from '@/lib/persistenz/kern/kern.index';
import { dateinameFuerKategorie } from './importindexValidierung';
import type { ImportindexKategorie } from './importindexVertrag.types';
const warteschlangen = new Map<ImportindexKategorie, Promise<void>>();

/** Die Arbeit erhält das Sperrtoken für Schreibzugriffe auf die Importindexdatei.
 * Andere Fenster warten auf dieselbe native Sperre; der Bestand ist daher erst
 * innerhalb der Arbeit verlässlich zu lesen. */
export async function mitImportindexSchreibabschnitt<T>(
  kategorie: ImportindexKategorie,
  arbeit: (token: string) => Promise<T>,
): Promise<T> {
  const vorher = warteschlangen.get(kategorie) ?? Promise.resolve();
  let freigeben!: () => void;
  const fertig = new Promise<void>((resolve) => {
    freigeben = resolve;
  });
  const ende = vorher.then(() => fertig);
  warteschlangen.set(kategorie, ende);
  await vorher;
  try {
    return await mitDateiSperre(`importindizes/${dateinameFuerKategorie(kategorie)}`, arbeit);
  } finally {
    freigeben();
    if (warteschlangen.get(kategorie) === ende) warteschlangen.delete(kategorie);
  }
}
