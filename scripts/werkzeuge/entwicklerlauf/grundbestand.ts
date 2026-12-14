// grundbestand.ts
// Liest die Einträge des maßgeblichen Bestands für den Entwicklerlauf.
import {
  NORMGEBER_DE_BUND,
  NORMGEBER_EU,
  type ImportindexKategorie,
} from '@/lib/domain/gesetz/normgeber';
import { parseKuratierteListe } from '@/lib/import/intern/importindexbestand/europaKuratiert';
import {
  eintraegeAusImportindex,
  validiereImportindex,
} from '@/lib/import/intern/importindexbestand/importindexValidierung';

/** Rohtexte des Bestands; gelesen mit denselben strengen Lesern wie in der App. */
export interface GrundbestandQuellen {
  importindexBund: string;
  importindexBW: string;
  europaKuratiert: string;
}

/** Eintrag des maßgeblichen Bestands mit den Angaben, die ein Dateiauftrag braucht. */
export interface Bestandseintrag {
  kurztitel: string;
  langtitel: string;
  abrufkennung: string;
}

/**
 * Einträge des maßgeblichen Bestands: für `de-bund`/`de-bw` der Importindex, für `eu` die
 * kuratierte Europaliste (Abrufkennung = CELEX). Ungültige Quellen werfen.
 */
export function bestandseintraege(
  normgeber: ImportindexKategorie,
  quellen: GrundbestandQuellen,
): Bestandseintrag[] {
  if (normgeber === NORMGEBER_EU)
    return parseKuratierteListe(quellen.europaKuratiert).map(({ kurztitel, langtitel, celex }) => ({
      kurztitel,
      langtitel,
      abrufkennung: celex,
    }));
  const xml = normgeber === NORMGEBER_DE_BUND ? quellen.importindexBund : quellen.importindexBW;
  return eintraegeAusImportindex(validiereImportindex(xml, normgeber)).map(
    ({ kurztitel, langtitel, abrufkennung }) => ({ kurztitel, langtitel, abrufkennung }),
  );
}
