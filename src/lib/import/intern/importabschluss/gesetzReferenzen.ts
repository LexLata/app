// gesetzReferenzen.ts
// Referenzgrundlage ausschließlich aus den für den Normgeber erlaubten Verzeichnissen.
import { gesetzesreferenzSchluessel } from '@/lib/domain/gesetz/gesetzesreferenz';
import {
  NORMGEBER_DE_BUND,
  NORMGEBER_DE_BW,
  NORMGEBER_EU,
  NORMGEBER_EUROPARAT,
} from '@/lib/domain/gesetz/normgeber';
import { leseReferenzVerzeichnis } from '@/lib/import/intern/importindexbestand/importindexbestand.index';
import type {
  ImportindexKategorie,
  VerzeichnisFehler,
} from '@/lib/import/intern/importindexbestand/importindexbestand.index';
import type { GesetzesreferenzMitLangtitel } from '@/lib/import/intern/gesetzesxml-nachbereitung/gesetzesxml-nachbereitung.index';
import { leseAbgeglichenesSuchverzeichnis } from '@/lib/persistenz/gesetz/gesetz.index';
import type { Normgeber } from '@/lib/domain/gesetz/gesetzTypes';

export async function ermittleGesetzRefs(
  normgeber: Normgeber,
  leseInstallierte = leseInstallierteGesetzRefs,
  leseVerzeichnis = leseReferenzVerzeichnis,
): Promise<{
  referenzen: GesetzesreferenzMitLangtitel[];
  fehler: VerzeichnisFehler[];
}> {
  const quellen = referenzquellenFuer(normgeber);
  if (!quellen.length) return { referenzen: [], fehler: [] };
  const installierte = await leseInstallierte();
  const verzeichnisse = await Promise.all(quellen.map((quelle) => leseVerzeichnis(quelle)));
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
  ergaenzeInstallierteReferenzen(nachReferenz, installierte, quellen);
  return {
    referenzen: [...nachReferenz.values()],
    fehler: verzeichnisse.flatMap((v) => v.fehler),
  };
}

function ergaenzeInstallierteReferenzen(
  referenzen: Map<string, GesetzesreferenzMitLangtitel>,
  eintraege: readonly GesetzesreferenzMitLangtitel[],
  quellen: readonly string[],
): void {
  for (const eintrag of eintraege) {
    // Rechtsakte des Europarats (etwa die EMRK) führt das Europa-Verzeichnis der EU-Quelle.
    const quelle = eintrag.normgeber === NORMGEBER_EUROPARAT ? NORMGEBER_EU : eintrag.normgeber;
    if (!quellen.includes(quelle)) continue;
    const key = gesetzesreferenzSchluessel(eintrag);
    if (!referenzen.has(key))
      referenzen.set(key, {
        kurztitel: eintrag.kurztitel,
        normgeber: eintrag.normgeber,
        langtitel: eintrag.langtitel,
      });
  }
}

/** Nur bestätigte Kopfangaben aus dem abgeglichenen Verzeichnis; keine Schreibautorität. */
export async function leseInstallierteGesetzRefs(): Promise<GesetzesreferenzMitLangtitel[]> {
  const stand = await leseAbgeglichenesSuchverzeichnis();
  return stand.eintraege
    .filter((e) => e.status === 'in-ordnung')
    .map((e) => ({ kurztitel: e.kurztitel, normgeber: e.normgeber, langtitel: e.langtitel }));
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
