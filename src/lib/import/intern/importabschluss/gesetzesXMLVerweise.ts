// Wählt den App-Referenzkontext für das Verweistagging.
import type { AktionsMeldungEmpfaenger } from '@/lib/domain/app/aktionsMeldung';
import type { Normgeber } from '@/lib/domain/gesetz/gesetzTypes';
import { taggeGesetzesXMLMitKontext } from '@/lib/import/intern/gesetzesxml-nachbereitung/gesetzesxml-nachbereitung.index';
import { mitReferenzKontext, type ReferenzKontext } from './referenzKontext';

export async function taggeGesetzesXML(
  xmlString: string,
  kurztitel: string,
  normgeber: Normgeber,
  kontext?: Pick<ReferenzKontext, 'gesetzesbezeichnungenFuer'>,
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
