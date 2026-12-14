// gesetzReferenzen.ts
// Referenzgrundlage ausschließlich aus den für den Normgeber erlaubten Verzeichnissen.
import { gesetzesreferenzSchluessel } from '@/lib/domain/gesetz/gesetzesreferenz';
import { NORMGEBER_DE_BUND, NORMGEBER_DE_BW, NORMGEBER_EU } from '@/lib/domain/gesetz/normgeber';
import { leseReferenzVerzeichnis } from '@/lib/import/intern/importindexbestand/importindexbestand.index';
import type {
  ImportindexKategorie,
  VerzeichnisFehler,
} from '@/lib/import/intern/importindexbestand/importindexbestand.index';
import type { GesetzesreferenzMitLangtitel } from '@/lib/import/intern/gesetzesxml-nachbereitung/gesetzesxml-nachbereitung.index';
import type { Normgeber } from '@/lib/domain/gesetz/gesetzTypes';

export async function ermittleGesetzRefs(
  normgeber: Normgeber,
  leseRessource?: (pfad: string) => Promise<string>,
): Promise<{
  referenzen: GesetzesreferenzMitLangtitel[];
  fehler: VerzeichnisFehler[];
}> {
  const quellen = referenzquellenFuer(normgeber);
  if (!quellen.length) return { referenzen: [], fehler: [] };
  const verzeichnisse = await Promise.all(
    quellen.map((quelle) => leseReferenzVerzeichnis(quelle, leseRessource)),
  );
  const nachReferenz = new Map<string, GesetzesreferenzMitLangtitel>();
  for (const [index, verzeichnis] of verzeichnisse.entries()) {
    for (const eintrag of verzeichnis.eintraege) {
      const referenz = {
        kurztitel: eintrag.kurztitel,
        langtitel: eintrag.langtitel,
        normgeber: eintrag.normgeber ?? quellen[index]!,
      };
      const key = gesetzesreferenzSchluessel(referenz);
      if (!nachReferenz.has(key)) nachReferenz.set(key, referenz);
    }
  }
  return {
    referenzen: [...nachReferenz.values()],
    fehler: verzeichnisse.flatMap((v) => v.fehler),
  };
}

/** Für Fremdverweise maßgebliche Importindexquellen eines Ausgangsnormgebers.
 * Ohne Quellen erkennt das Verweistagging keine Fremdgesetze; der Europarat ist keine EU-Stelle.
 */
export function referenzquellenFuer(normgeber: Normgeber): readonly ImportindexKategorie[] {
  if (normgeber === NORMGEBER_DE_BW) return [NORMGEBER_DE_BW, NORMGEBER_DE_BUND, NORMGEBER_EU];
  if (normgeber === NORMGEBER_DE_BUND) return [NORMGEBER_DE_BUND, NORMGEBER_EU];
  if (normgeber === NORMGEBER_EU) return [NORMGEBER_EU];
  return [];
}
