// Schreibt die lokale Ergebnisliste eines Normgeberlaufs; den Laufbericht erstellt publikationsbericht.
import { mkdir, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { NORMGEBER_DE_BUND, type ImportindexKategorie } from '@/lib/domain/gesetz/normgeber';
import { pruefeCloudAusgabepfad } from './cloudBestand';
import type { BundHerkunft } from './bund-quelle/bund-quelle.index';
import type { CloudImportindexErgebnis } from './cloudImportindex';
import type { CloudGesetzesergebnis } from './cloudErgebnisse';
import { cloudBerichtskennung } from './publikation/publikationsbericht';

interface Listendaten {
  normgeber: ImportindexKategorie;
  basiscommit?: string;
  release?: string;
}

/** Ergebnis eines Normgeberlaufs; Bundesläufe tragen ihren laufbezogenen Herkunftsnachweis. */
export type Durchlauf = (
  { ergebnisse: CloudGesetzesergebnis[] } | { importindex: CloudImportindexErgebnis }
) & { herkunft?: BundHerkunft };

/** Startet die Zeitmessung; der Abschluss schreibt `ergebnisse.json` in das geprüfte Staging. */
export function beginneCloudErgebnisliste({ normgeber, ...daten }: Listendaten) {
  const { basiscommit, release } = cloudBerichtskennung(daten);
  const beginn = new Date();
  const start = performance.now();
  return async (bestand: string, staging: string, durchlauf: Durchlauf) => {
    if ((normgeber === NORMGEBER_DE_BUND) !== Boolean(durchlauf.herkunft))
      throw new Error('Der Herkunftsnachweis gehört genau zu jedem Bundeslauf.');
    const ende = new Date();
    const dauerMs = Math.round(performance.now() - start);
    const ziel = await pruefeCloudAusgabepfad(bestand, staging);
    await mkdir(ziel, { recursive: true });
    const liste = {
      version: 1,
      basiscommit,
      release,
      beginn,
      ende,
      dauerMs,
      normgeber,
      ...(durchlauf.herkunft && { herkunft: durchlauf.herkunft }),
      ergebnisse: 'importindex' in durchlauf ? [durchlauf.importindex] : durchlauf.ergebnisse,
    };
    const pfad = join(ziel, 'ergebnisse.json');
    await writeFile(pfad, JSON.stringify(liste, null, 2) + '\n', { flag: 'wx' });
    return pfad;
  };
}
