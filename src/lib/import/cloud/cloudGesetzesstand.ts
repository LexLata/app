// Ermittelt Staging-Daten aus einer Quelldatei und dem freigegebenen Vergleichsstand.
import { istGleichesGesetz } from '@/lib/domain/gesetz/gesetzesreferenz';
import type { Gesetzesreferenz } from '@/lib/domain/gesetz/gesetzTypes';
import {
  gesetzesXMLOhneVeraenderlicheFelder,
  mitGesetzesXMLImportmetadaten,
  ohneGesetzesXMLImportmetadaten,
} from '@/lib/domain/gesetz/gesetzesXMLReferenz';
import {
  verarbeiteQuellenXML,
  type QuellenXMLVerarbeitung,
} from '@/lib/import/intern/gesetzesxml-nachbereitung/gesetzesxml-nachbereitung.index';
import { isoZeitstempel } from '@/lib/utils/xmlVerarbeitung';

interface Zeitangaben {
  quellabrufzeit: Date;
  letzteNeuerung: Date;
}

interface AlterGesetzesstand extends Zeitangaben {
  xml: string;
}

type GesetzesstandErgebnis =
  | { art: 'neu' | 'geaendert'; xml: string; zeitangaben: Zeitangaben }
  | { art: 'unveraendert'; zeitangaben: Zeitangaben }
  | { art: 'fehler'; meldung: string };

/** Berechnet einen Vorschlag für Staging. Der übergebene Altstand stammt aus der Bestandsprüfung. */
export async function bestimmeGesetzesstand<Eintrag extends Gesetzesreferenz>(
  quelle: string,
  eintrag: Eintrag,
  abrufbeginn: Date,
  altstand: AlterGesetzesstand | undefined,
  verarbeitung: QuellenXMLVerarbeitung<Eintrag>,
  jetzt: () => Date,
): Promise<GesetzesstandErgebnis> {
  try {
    // Ein ungültiger Abrufbeginn wirft hier und wird als Fehler gemeldet.
    const quellabrufzeit = new Date(isoZeitstempel(abrufbeginn));
    const pruefzeit = jetzt();
    if (!Number.isFinite(pruefzeit.getTime()) || abrufbeginn > pruefzeit)
      throw new Error('Der Abrufbeginn ist ungültig oder liegt in der Zukunft.');
    if (altstand && quellabrufzeit < altstand.quellabrufzeit)
      throw new Error('Der Abrufbeginn liegt vor dem bestätigten Altstand.');

    const { xml, gesetz } = await verarbeiteQuellenXML(quelle, eintrag, verarbeitung);
    if (!istGleichesGesetz(eintrag, gesetz) || !gesetz.elemente.some(({ typ }) => typ === 'norm'))
      throw new Error('Die Quelle enthält keine Normen oder ein anderes Gesetz.');

    if (
      altstand &&
      gesetzesXMLOhneVeraenderlicheFelder(xml, eintrag) ===
        gesetzesXMLOhneVeraenderlicheFelder(altstand.xml, eintrag)
    ) {
      return {
        art: 'unveraendert',
        zeitangaben: { quellabrufzeit, letzteNeuerung: altstand.letzteNeuerung },
      };
    }

    return {
      art: altstand ? 'geaendert' : 'neu',
      xml: mitGesetzesXMLImportmetadaten(ohneGesetzesXMLImportmetadaten(xml), {
        letzteNeuerung: isoZeitstempel(quellabrufzeit),
      }),
      zeitangaben: { quellabrufzeit, letzteNeuerung: quellabrufzeit },
    };
  } catch (fehler) {
    return { art: 'fehler', meldung: fehler instanceof Error ? fehler.message : String(fehler) };
  }
}
