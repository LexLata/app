// Ersetzt Verweis-Tags im GesetzesXML anhand der gemeinsamen Normtexterkennung.
import { istGleichesGesetz } from '@/lib/domain/gesetz/gesetzesreferenz';
import type { NormPraefixFamilie } from '@/lib/domain/gesetz/normPraefixe';
import type { GesetzDarstellung, Gesetzesreferenz } from '@/lib/domain/gesetz/gesetzTypes';
import {
  analysiereNormtext,
  type Gesetzesbezeichnungen,
} from '@/lib/domain/verweiserkennung/verweiserkennung.index';
import { escapeXML } from '@/lib/utils/xmlVerarbeitung';
import {
  entferneBestehendeVerweise,
  findeXmlBereich,
  leseTextblaetter,
} from './verweisTagger.textblaetter';

export type GesetzesreferenzMitLangtitel = Gesetzesreferenz & { langtitel: string };

interface Optionen {
  normpraefix?: NormPraefixFamilie;
  ausgangsstruktur?: GesetzDarstellung;
}

/** Ersetzt vorhandene Verweis-Tags und taggt die Normzahlen in den Textblättern.
 * Die vorbereiteten Bezeichnungen gelten für alle Textblätter; welche Fremdgesetze
 * erkannt werden, bestimmt allein ihr Bestand.
 * Eine vorhandene Ausgangsstruktur dient nur der Prüfung von Eigenverweisen.
 */
export function taggeVerweise(
  xmlString: string,
  aktuellesGesetz: Gesetzesreferenz,
  bezeichnungen: Gesetzesbezeichnungen,
  optionen?: Optionen,
): string {
  const bereinigt = entferneBestehendeVerweise(xmlString);

  let ergebnis = '';
  let letzterIndex = 0;
  for (const { start, ende, oeffnungstag } of findeVerweisstellen(
    bereinigt,
    aktuellesGesetz,
    bezeichnungen,
    optionen,
  )) {
    ergebnis += bereinigt.slice(letzterIndex, start);
    ergebnis += oeffnungstag + bereinigt.slice(start, ende) + '</verweis>';
    letzterIndex = ende;
  }
  return ergebnis + bereinigt.slice(letzterIndex);
}

function oeffneVerweis(normbezeichnung: string, fremdgesetz: Gesetzesreferenz | undefined): string {
  const gesetzAttr = fremdgesetz
    ? ` gesetz="${escapeXML(fremdgesetz.kurztitel)}" normgeber="${escapeXML(fremdgesetz.normgeber)}"`
    : '';
  return `<verweis${gesetzAttr} norm="${escapeXML(normbezeichnung)}">`;
}

function* findeVerweisstellen(
  xml: string,
  aktuellesGesetz: Gesetzesreferenz,
  bezeichnungen: Gesetzesbezeichnungen,
  optionen: Optionen | undefined,
) {
  for (const blatt of leseTextblaetter(xml)) {
    for (const { normbezeichnung, normzahlbereiche, gesetzesauswahl } of analysiereNormtext(
      blatt.text,
      aktuellesGesetz,
      bezeichnungen,
      optionen?.normpraefix,
      optionen?.ausgangsstruktur,
    )) {
      const ziel = gesetzesauswahl?.referenz;
      const fremdgesetz = ziel && !istGleichesGesetz(ziel, aktuellesGesetz) ? ziel : undefined;
      const oeffnungstag = oeffneVerweis(normbezeichnung, fremdgesetz);
      for (const { start, ende } of normzahlbereiche) {
        const quelle = findeXmlBereich(blatt, start, ende);
        if (!quelle) continue;
        yield { ...quelle, oeffnungstag };
      }
    }
  }
}
