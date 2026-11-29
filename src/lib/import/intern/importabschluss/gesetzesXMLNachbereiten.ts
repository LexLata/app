// gesetzesXMLNachbereiten.ts
// Koordiniert Satzaufbau, Referenzkontext und Meldungen beim Dateiimport.

import {
  entferneBestehendeVerweise,
  tokenisiereGesetzesXML,
} from '@/lib/import/intern/gesetzesxml-nachbereitung/gesetzesxml-nachbereitung.index';
import { taggeGesetzesXML } from './gesetzesXMLVerweise';
import type { ReferenzKontext } from './referenzKontext';
import type { NachbereitungBeiImport } from '@/lib/einstellungen/einstellungen.index';
import type { AktionsMeldungEmpfaenger } from '@/lib/domain/app/aktionsMeldung';
import { meldePersistenzBefund } from '@/lib/persistenz/kern/kern.index';
import { leseGesetzInfos } from '@/lib/persistenz/gesetz/gesetz.index';

/** Die beiden Schritte sind unabhängig; im kombinierten Modus kommt der
 * Satzaufbau nach Entfernen der alten Verweis-Hüllen vor dem Verweistagging.
 * Nur Sätze erhält hingegen vorhandene Verweise. Ohne lesbare GesetzInfos bleibt das
 * Zwischenergebnis erhalten. Der Dateiimport reicht den gewählten Modus durch. */
export async function nachbereiteGesetzesXML(
  xmlString: string,
  kontext?: ReferenzKontext,
  modus: NachbereitungBeiImport = 'saetze-und-verweise',
  meldeFehler?: (meldung: string) => void,
  meldungEmpfangen?: AktionsMeldungEmpfaenger,
): Promise<string> {
  if (modus === 'aus') return xmlString;
  const rohXML =
    modus === 'saetze-und-verweise' ? entferneBestehendeVerweise(xmlString) : xmlString;
  const meldeSatzaufbauFehler = (text: string) => {
    meldeFehler?.(text);
    if (meldungEmpfangen) {
      meldePersistenzBefund(
        { text, typ: 'warnung', art: 'fehler', anlass: 'lesen', aenderungsstand: 'keine' },
        meldungEmpfangen,
      );
    }
  };
  const tokenisiert =
    modus === 'verweise' ? rohXML : tokenisiereGesetzesXML(rohXML, meldeSatzaufbauFehler);
  if (modus === 'saetze') return tokenisiert;
  const infos = leseGesetzInfos(tokenisiert);
  if (!infos) return tokenisiert;

  return taggeGesetzesXML(tokenisiert, infos.kurztitel, infos.normgeber, kontext, meldungEmpfangen);
}
