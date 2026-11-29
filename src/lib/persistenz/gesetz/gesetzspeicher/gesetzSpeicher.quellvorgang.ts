// Verfolgt prüfpflichtige Änderungen an Gesetzesdateien von der Vormerkung bis zum Speicherereignis.
import type { AktionsMeldungEmpfaenger } from '@/lib/domain/app/aktionsMeldung';
import type { Gesetzesreferenz } from '@/lib/domain/gesetz/gesetzTypes';
import {
  merkePruefpflichtigeAenderungVor,
  schliessePruefpflichtigeQuelleAb,
} from '@/lib/persistenz/kern/kern.index';
import { nachSpeichernPruefen, type SpeicherSammelbatch } from './gesetzSpeicherEreignisse';

/** Prüfpflichtiger Gesetzvorgang: Vormerkung vor Sperren, Abschluss und Ereignis nach Freigabe.
 *  Ein `sammelbatch` gilt für beide Speicherereignisse dieses Vorgangs. */
export async function mitPruefpflichtigemGesetzVorgang<T>(
  gesetz: Gesetzesreferenz | null,
  aktion: (
    vorgang: string,
    abgeschlossen: (status: 'geaendert' | 'fehlgeschlagen') => void,
  ) => Promise<T>,
  {
    nachVorgang = async () => {},
    meldungEmpfangen,
    sammelbatch,
  }: {
    nachVorgang?: () => Promise<unknown>;
    meldungEmpfangen?: AktionsMeldungEmpfaenger;
    sammelbatch?: SpeicherSammelbatch;
  } = {},
): Promise<T> {
  const ausfuehren = async () => {
    const vorgang = await merkePruefpflichtigeAenderungVor(meldungEmpfangen);
    let status: 'geaendert' | 'unveraendert' | 'fehlgeschlagen' = 'unveraendert';
    let veraendert = false;
    const meldeAenderung = async () => {
      if (veraendert && gesetz)
        await nachSpeichernPruefen(gesetz, true, async () => {}, {
          pruefvorgang: vorgang,
          meldungEmpfangen,
          sammelbatch,
        });
    };
    let ergebnis: T;
    try {
      ergebnis = await aktion(vorgang, (neuerStatus) => {
        status = neuerStatus;
        if (neuerStatus === 'geaendert') veraendert = true;
      });
    } catch (fehler) {
      await schliessePruefpflichtigeQuelleAb(vorgang, 'fehlgeschlagen', meldungEmpfangen);
      await meldeAenderung();
      throw fehler;
    }
    await schliessePruefpflichtigeQuelleAb(vorgang, status, meldungEmpfangen);
    await meldeAenderung();
    await nachVorgang();
    return ergebnis;
  };
  return gesetz ? nachSpeichernPruefen(gesetz, false, ausfuehren, { sammelbatch }) : ausfuehren();
}
