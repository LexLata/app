// Bildet eine Attrappe im Ergebnisformat von importiereImportangebot auf importiereGesetzesreferenz ab, den
// Import der Öffnungssteuerung. Übernommene Gesetze gelten danach als Bestand (ladeGesetzFuerTest),
// auch wenn die Attrappe keine Datei schreibt.
import type { Mock } from 'vitest';
import type { AktionsMeldungEmpfaenger } from '@/lib/domain/app/aktionsMeldung';
import type { GesetzDarstellung, Gesetzesreferenz } from '@/lib/domain/gesetz/gesetzTypes';
import {
  gesetzesreferenzSchluessel,
  istGleichesGesetz,
} from '@/lib/domain/gesetz/gesetzesreferenz';
import { leseGesetz, type GesetzLeseErgebnis } from '@/lib/persistenz/gesetz/gesetz.index';
import type {
  GesetzesreferenzImportErgebnis,
  ImportFehlerGrund,
  importiereGesetzesreferenz,
} from '@/lib/import/gesetzesimport/gesetzesimport.index';

const importiert = new Map<string, GesetzDarstellung>();

/** Vergisst die von Attrappen übernommenen Gesetze. */
export function vergissReferenzimporte() {
  importiert.clear();
}

/** Bestand für die Öffnungssteuerung: übernommene Gesetze, sonst der native Bestand. */
export async function ladeGesetzFuerTest(
  referenz: Gesetzesreferenz,
  meldungEmpfangen?: AktionsMeldungEmpfaenger,
): Promise<GesetzLeseErgebnis> {
  const gesetz = importiert.get(gesetzesreferenzSchluessel(referenz));
  if (gesetz) return { status: 'geladen', gesetz, befunde: [] };
  return leseGesetz(referenz, meldungEmpfangen);
}

type Importergebnis = {
  erfolgreiche: Array<Partial<GesetzDarstellung> & Gesetzesreferenz>;
  fehlgeschlagene: Array<{ fehler?: { grund?: ImportFehlerGrund; meldung: string } }>;
};

/** uebernehmen ersetzt die Übernahme in den Bestand von ladeGesetzFuerTest, etwa durch
 * eine native Datei für den echten Lader. */
export function alsReferenzimport(
  importieren: Mock,
  uebernehmen?: (gesetz: GesetzDarstellung) => void,
): typeof importiereGesetzesreferenz {
  const ersatz = async (
    referenz: Gesetzesreferenz,
    _fortschritt?: unknown,
    meldungEmpfangen?: AktionsMeldungEmpfaenger,
    {
      abrufkennung,
      beiWartenAufSperre,
    }: { abrufkennung?: string; beiWartenAufSperre?: () => void } = {},
  ): Promise<GesetzesreferenzImportErgebnis> => {
    const bestandspruefung: GesetzLeseErgebnis = { status: 'fehlt', befunde: [] };
    const abschluss = { ladeabschluss: bestandspruefung, bestandspruefung };
    let ergebnis: Importergebnis;
    try {
      ergebnis = await importieren(
        { referenz, eingabe: { kurztitel: referenz.kurztitel, abrufkennung } },
        { meldungEmpfangen, ...(beiWartenAufSperre ? { beiWartenAufSperre } : {}) },
      );
    } catch {
      const meldung = 'Das Gesetz konnte nicht importiert werden.';
      return { art: 'fehler', fehler: { grund: 'sonstiger', meldung }, ...abschluss };
    }
    const uebernommen = ergebnis.erfolgreiche.find((gesetz) => istGleichesGesetz(gesetz, referenz));
    if (uebernommen) {
      const gesetz: GesetzDarstellung = {
        langtitel: uebernommen.kurztitel,
        elemente: [],
        hatGliederungsartikel: false,
        ...uebernommen,
      };
      if (uebernehmen) uebernehmen(gesetz);
      else importiert.set(gesetzesreferenzSchluessel(referenz), gesetz);
      return { art: 'erfolg', gesetz, ...abschluss };
    }
    const fehler = ergebnis.fehlgeschlagene[0]?.fehler;
    return {
      art: 'fehler',
      fehler: { grund: fehler?.grund ?? 'sonstiger', meldung: fehler?.meldung ?? '' },
      ...abschluss,
    };
  };
  return ersatz;
}
