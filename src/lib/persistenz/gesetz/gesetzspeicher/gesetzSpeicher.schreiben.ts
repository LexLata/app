// Schreibt und löscht Gesetzesdateien unter der Sperre für die jeweilige Gesetzesreferenz.
import type { AktionsMeldungEmpfaenger } from '@/lib/domain/app/aktionsMeldung';
import type { Gesetzesreferenz } from '@/lib/domain/gesetz/gesetzTypes';
import { mitGesetzesXMLReferenz } from '@/lib/domain/gesetz/gesetzesXMLReferenz';
import {
  appDatenLoeschen,
  appDatenSchreiben,
  appDatenGesetzesmetadatenAktualisieren,
  ermittleGesetzDateipfad,
  mitGesetzDateiSperre,
  referenzAusDateiBasis,
  sicherstelleOrdner,
} from '@/lib/persistenz/kern/kern.index';
import { GESETZE_ORDNER } from './gesetzSpeicher.typen';

/** Schreibt unter Gesetzessperre und bestätigt Referenz und XML vor der Freigabe.
 * Bei einem Prüfzeitpunkt-Refresh bleibt die XML-Referenz unverändert. */
export async function schreibeGesetzDatei(
  gesetz: Gesetzesreferenz,
  xmlString: string,
  inhaltGeaendert: boolean,
  {
    vorgang,
    erwartetesXML,
    meldungEmpfangen,
    nachSchreiben,
  }: {
    vorgang?: string;
    erwartetesXML?: string;
    meldungEmpfangen?: AktionsMeldungEmpfaenger;
    nachSchreiben: (referenz: Gesetzesreferenz, xml: string) => Promise<void>;
  },
): Promise<void> {
  await mitGesetzDateiSperre(
    gesetz,
    GESETZE_ORDNER,
    '.xml',
    async (token) => {
      await sicherstelleOrdner(GESETZE_ORDNER);
      const pfad = await ermittleGesetzDateipfad(gesetz, GESETZE_ORDNER);
      const referenz = referenzAusDateiBasis(pfad.slice(GESETZE_ORDNER.length + 1, -4))!;
      const xml = inhaltGeaendert ? mitGesetzesXMLReferenz(xmlString, referenz) : xmlString;
      if (inhaltGeaendert) await appDatenSchreiben(pfad, xml, token, vorgang);
      else {
        if (erwartetesXML === undefined)
          throw new Error('Der geprüfte Stand der Gesetzesdatei fehlt.');
        await appDatenGesetzesmetadatenAktualisieren(pfad, xml, token, erwartetesXML);
      }
      await nachSchreiben(referenz, xml);
    },
    meldungEmpfangen,
  );
}

/** Entfernt die Gesetzesdatei unter ihrer Sperre. Bei Erfolg läuft die Bestätigung vor Freigabe. */
export async function loescheGesetzDatei(
  gesetz: Gesetzesreferenz,
  vorgang: string,
  nachLoeschen: () => Promise<void>,
): Promise<void> {
  await mitGesetzDateiSperre(gesetz, GESETZE_ORDNER, '.xml', async (token) => {
    await appDatenLoeschen(await ermittleGesetzDateipfad(gesetz, GESETZE_ORDNER), token, vorgang);
    await nachLoeschen();
  });
}
