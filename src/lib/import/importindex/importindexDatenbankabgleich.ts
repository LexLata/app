// Importindizes aller Normgeber unabhängig anhand eines Datenbankindexsnapshots abgleichen.
import { IMPORTINDEX_KATEGORIEN, type ImportindexKategorie } from '@/lib/domain/gesetz/normgeber';
import type { Datenbankindex } from '@/lib/import/intern/datenbankvertrag/datenbankvertrag.index';
import {
  datenbankabruffehlerErgebnis,
  istDatenbankFreigegeben,
  ladeDatenbankImportindex,
} from '@/lib/import/intern/datenbankzugriff/datenbankzugriff.index';
import {
  ImportindexFormatFehler,
  uebernehmeDatenbankImportindex,
} from '@/lib/import/intern/importindexbestand/importindexbestand.index';
import type { ImportFehler } from '@/lib/import/intern/importvertrag.types';

type Teilergebnis =
  | { art: 'aktualisiert' | 'bestaetigt' | 'nichtErforderlich' | 'abgebrochen' | 'ueberholt' }
  | { art: 'nichtVerfuegbar'; grund: 'keinAngebot' }
  | { art: 'fehler'; fehler: ImportFehler };

/** Abgleichergebnis eines Importindex; `abgebrochen` auch bei entfallener Datenbankfreigabe. */
export type ImportindexDatenbankabgleichErgebnis = {
  kategorie: ImportindexKategorie;
} & Teilergebnis;

/** Prüft alle drei Importindizes mit demselben Snapshot. Ein Fehler eines Normgebers
 * berührt die übrigen nicht; Fehler und fehlende Angebote erhalten den Bestand.
 * Kein Rückfall auf Originalquellen. Wirft nicht. */
export function gleicheImportindizesMitDatenbankAb(
  index: Datenbankindex,
  signal?: AbortSignal,
): Promise<ImportindexDatenbankabgleichErgebnis[]> {
  return Promise.all(
    IMPORTINDEX_KATEGORIEN.map(
      async (kategorie): Promise<ImportindexDatenbankabgleichErgebnis> => ({
        kategorie,
        ...(await gleicheImportindexAb(kategorie, index, signal)),
      }),
    ),
  );
}

async function gleicheImportindexAb(
  kategorie: ImportindexKategorie,
  index: Datenbankindex,
  signal?: AbortSignal,
): Promise<Teilergebnis> {
  // Abschaltung der Datenbank wirkt wie Abbruch vor Übernahme oder Abruf.
  const abgebrochen = () => (signal?.aborted ?? false) || !istDatenbankFreigegeben();
  try {
    if (abgebrochen()) return { art: 'abgebrochen' };
    const angebot = index.importindizes.find((eintrag) => eintrag.normgeber === kategorie);
    if (!angebot) return { art: 'nichtVerfuegbar', grund: 'keinAngebot' };
    // Ohne Download nur entscheiden oder bei gleicher N bestätigen.
    const ohneDatei = await uebernehmeDatenbankImportindex(kategorie, angebot, {
      pruefeAbbruch: abgebrochen,
    });
    if (ohneDatei.art !== 'downloadErforderlich') return teilergebnis(ohneDatei);

    if (abgebrochen()) return { art: 'abgebrochen' };
    const datei = await ladeDatenbankImportindex(index, kategorie, signal);
    if (datei.art === 'nicht_verfuegbar') return { art: 'nichtVerfuegbar', grund: 'keinAngebot' };
    if (datei.art === 'fehler') return datenbankabruffehlerErgebnis(datei.fehler);
    if (abgebrochen()) return { art: 'abgebrochen' };
    return teilergebnis(
      await uebernehmeDatenbankImportindex(kategorie, datei, {
        erwarteterBestand: ohneDatei.rohbestand,
        pruefeAbbruch: abgebrochen,
      }),
    );
  } catch (ursache) {
    if (abgebrochen()) return { art: 'abgebrochen' };
    return fehler(
      ursache instanceof ImportindexFormatFehler ? 'format' : 'speichern',
      ursache instanceof Error ? ursache.message : String(ursache),
    );
  }
}

type Uebernahme = Exclude<
  Awaited<ReturnType<typeof uebernehmeDatenbankImportindex>>,
  { art: 'downloadErforderlich' }
>;

function teilergebnis(uebernahme: Uebernahme): Teilergebnis {
  switch (uebernahme.art) {
    case 'ungueltigesAngebot':
      return fehler('format', 'Die Zeitangaben des Datenbankangebots sind ungültig.');
    case 'aktualisiert':
    case 'bestaetigt':
    case 'nichtErforderlich':
    case 'ueberholt':
      return { art: uebernahme.art };
  }
}

function fehler(grund: ImportFehler['grund'], meldung: string): Teilergebnis {
  return { art: 'fehler', fehler: { grund, meldung } };
}
