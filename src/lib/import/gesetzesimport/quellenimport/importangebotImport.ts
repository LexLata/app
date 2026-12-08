// importangebotImport.ts
// Import eines ausdrücklich gewählten Importangebots mit Warten auf eine fremde Gesetzesvorgangssperre.
import type { AktionsMeldungEmpfaenger } from '@/lib/domain/app/aktionsMeldung';
import type { Gesetzesreferenz } from '@/lib/domain/gesetz/gesetzTypes';
import { leseGesetz, type GesetzLeseErgebnis } from '@/lib/persistenz/gesetz/gesetz.index';
import { warteAufGesetzVorgang } from '@/lib/plattform/gesetz-vorgangssperre/gesetz-vorgangssperre.index';
import { importiereGesetze } from './quellenimport';
import type { GesetzImportEingabe, GesetzImportErgebnis } from './quellenimport.types';

const SPERRE_WARTEN_MS = 30_000;

export interface Importangebot {
  /** Gesetz, das das Angebot bezeichnet; sein Normgeber bestimmt die Quelle. */
  referenz: Gesetzesreferenz;
  /** Quelleingabe des Angebots (Kurztitel oder Kurztitel mit Abrufkennung). */
  eingabe: GesetzImportEingabe;
}

export type ImportangebotErgebnis = GesetzImportErgebnis & { bestand?: GesetzLeseErgebnis };

export async function importiereImportangebot(
  { referenz, eingabe }: Importangebot,
  {
    fortschritt,
    meldungEmpfangen,
    beiWartenAufSperre,
  }: {
    fortschritt?: Parameters<typeof importiereGesetze>[2];
    meldungEmpfangen?: AktionsMeldungEmpfaenger;
    /** Meldet, dass auf ein anderswo gerade gespeichertes Gesetz gewartet wird. */
    beiWartenAufSperre?: () => void;
  } = {},
): Promise<ImportangebotErgebnis> {
  const importieren = () =>
    importiereGesetze([eingabe], referenz.normgeber, fortschritt, meldungEmpfangen);
  const mitBestand = async (ergebnis: GesetzImportErgebnis) =>
    ergaenzeBestand(ergebnis, await leseGesetz(referenz, meldungEmpfangen));

  const importergebnis = await importieren();
  const grund = fehlergrund(importergebnis);
  if (grund === 'bereitsVorhanden') return mitBestand(importergebnis);
  if (grund !== 'beschaeftigt') return importergebnis;

  beiWartenAufSperre?.();
  let freigegeben = false;
  try {
    freigegeben = await warteAufGesetzVorgang(referenz, SPERRE_WARTEN_MS);
  } catch (fehler) {
    console.error('Die Gesetzesimportsperre konnte nicht geprüft werden:', fehler);
  }
  const nachWarten = await mitBestand(importergebnis);
  if (!freigegeben || nachWarten.bestand.status !== 'fehlt') return nachWarten;

  const erneut = await importieren();
  const erneuterGrund = fehlergrund(erneut);
  if (erneuterGrund === 'beschaeftigt' || erneuterGrund === 'bereitsVorhanden')
    return mitBestand(erneut);
  return erneut;
}

function fehlergrund(ergebnis: GesetzImportErgebnis) {
  return ergebnis.fehlgeschlagene[0]?.fehler.grund;
}

/** Fehlt das Gesetz beim frischen Lesen, trifft „bereits vorhanden“ nicht mehr zu;
 *  der Befund entfällt, damit der übliche Weg für ein fehlendes Gesetz gilt. */
function ergaenzeBestand(ergebnis: GesetzImportErgebnis, bestand: GesetzLeseErgebnis) {
  if (bestand.status !== 'fehlt') return { ...ergebnis, bestand };
  const fehlgeschlagene = ergebnis.fehlgeschlagene.filter(
    ({ fehler }) => fehler.grund !== 'bereitsVorhanden',
  );
  return { ...ergebnis, fehlgeschlagene, bestand };
}
