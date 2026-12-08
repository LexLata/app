// gesetzesXMLVerweise.ts
// Gemeinsames Verweistagging für Gesetzesimport und Entwicklerlauf.
import { parseGesetzesXML } from '@/lib/darstellung/darstellung.index';
import type { AktionsMeldungEmpfaenger } from '@/lib/domain/app/aktionsMeldung';
import type { Normgeber } from '@/lib/domain/gesetz/gesetzTypes';
import { taggeVerweise } from '@/lib/import/intern/gesetzesxml-nachbereitung/gesetzesxml-nachbereitung.index';
import { messeSync } from '@/lib/utils/perfMessung';
import { mitReferenzKontext, type ReferenzKontext } from './referenzKontext';

export async function taggeGesetzesXMLMitKontext(
  xmlString: string,
  kurztitel: string,
  normgeber: Normgeber,
  kontext: Pick<ReferenzKontext, 'gesetzesbezeichnungenFuer'>,
): Promise<string> {
  const gesetz = parseGesetzesXML(xmlString);
  if (!gesetz || normgeber !== gesetz.normgeber) {
    throw new Error('GesetzesXML ist nicht lesbar oder enthält einen unpassenden Normgeber.');
  }
  const bezeichnungen = await kontext.gesetzesbezeichnungenFuer(gesetz.normgeber);
  return messeSync('taggeVerweise', () =>
    taggeVerweise(xmlString, { kurztitel, normgeber: gesetz.normgeber }, bezeichnungen, {
      normpraefix: gesetz.normpraefix,
      ausgangsstruktur: gesetz,
    }),
  );
}

export async function taggeGesetzesXML(
  xmlString: string,
  kurztitel: string,
  normgeber: Normgeber,
  kontext?: ReferenzKontext,
  meldungEmpfangen?: AktionsMeldungEmpfaenger,
): Promise<string> {
  return kontext
    ? taggeGesetzesXMLMitKontext(xmlString, kurztitel, normgeber, kontext)
    : mitReferenzKontext(
        (eigenerKontext) =>
          taggeGesetzesXMLMitKontext(xmlString, kurztitel, normgeber, eigenerKontext),
        meldungEmpfangen,
      );
}
