// euKonvertierung.ts
// Konvertiert gespeicherte Formex-Archive ohne Netz oder Speicherung.

import { datumAusKalendertag } from '@/lib/utils/datumFormat';
import { formatFassung, type GesetzInfos } from '@/lib/domain/gesetz/gesetzInfos';
import { NORMGEBER_EU } from '@/lib/domain/gesetz/normgeber';
import {
  baueGesetzesXML,
  type GesammelteNorm,
} from '@/lib/import/intern/gesetzesxml-erzeugung/gesetzesxml-erzeugung.index';
import type { ImportindexSucheEintrag } from '@/lib/import/intern/importindexbestand/importindexbestand.index';
import type { ImportFehler } from '@/lib/import/intern/importvertrag.types';
import type { EuFassungsstand } from '@/lib/domain/gesetz/euFassungswahl';
import { EUR_LEX_QUELLE } from './cellar';
import type { EuQuelle } from './euDownload';
import { extrahiereFormexZip } from './formexZip';
import { parseFormex } from './formexParser';
import { brauchtEuOriginal, extrahiereEuErwaegungsgruende } from './erwaegungsgruendeEU';
/** DOC.MAIN.PUB bezeichnet den Akt; Amtsblatt-Daten und Vertragsveröffentlichungen zählen nicht. */
export function leseAusfertigung(docXml: string, basisCelex: string): string {
  if (basisCelex.startsWith('1')) return '';
  const doc = new DOMParser().parseFromString(docXml, 'application/xml');
  const publikation = doc.getElementsByTagName('DOC.MAIN.PUB')[0];
  const datum = Array.from(publikation?.children ?? [])
    .find((e) => e.tagName === 'DATE')
    ?.getAttribute('ISO');
  return (
    datum
      ?.match(/^(\d{4})(\d{2})(\d{2})$/)
      ?.slice(1)
      .join('-') ?? ''
  );
}

/** Die eigene Amtsblattveröffentlichung steht in PUBLICATION.REF, nicht in Zitaten des Texts. */
function leseFundstelle(docXml: string, hauptdatei: string): string | undefined {
  const doc = new DOMParser().parseFromString(docXml, 'application/xml');
  const ref = doc.getElementsByTagName('PUBLICATION.REF')[0];
  const text = (name: string) =>
    Array.from(ref?.children ?? [])
      .find((e) => e.tagName === name)
      ?.textContent?.trim();
  const reihe = text('COLL');
  const nummer = text('NO.OJ');
  const dokument =
    ref?.getElementsByTagName('NO.DOC')[0] ??
    doc.getElementsByTagName('BIB.DOC')[0]?.getElementsByTagName('NO.DOC')[0];
  const jahr = dokument?.getElementsByTagName('YEAR')[0]?.textContent?.trim();
  const laufend = dokument?.getElementsByTagName('NO.CURRENT')[0]?.textContent?.trim();
  const einzelpublikation = jahr && laufend ? `${jahr}/${laufend}` : undefined;
  const iso = ref?.getElementsByTagName('DATE')[0]?.getAttribute('ISO');
  const datum = iso?.match(/^(\d{4})(\d{2})(\d{2})$/);
  const hauptdoc = new DOMParser().parseFromString(hauptdatei, 'application/xml');
  const familienkopf = Array.from(
    hauptdoc.getElementsByTagName('FAM.COMP')[0]?.children ?? [],
  ).find((e) => e.tagName === 'BIB.DATA');
  const primaereReferenz = familienkopf
    ?.getElementsByTagName('BIB.INSTANCE.CONS')[0]
    ?.getElementsByTagName('DOCUMENT.REF.CONS')[0];
  const seite =
    primaereReferenz?.getElementsByTagName('PAGE.FIRST')[0]?.textContent?.trim() ||
    doc
      .getElementsByTagName('DOC.MAIN.PUB')[0]
      ?.getElementsByTagName('PAGE.FIRST')[0]
      ?.textContent?.trim();
  if (!reihe || (!nummer && !einzelpublikation)) return undefined;
  const fundstelle = `ABl. ${reihe}${nummer ? ` ${nummer}` : `, ${einzelpublikation}`}`;
  if (!datum) return einzelpublikation ? fundstelle : undefined;
  if (!datumAusKalendertag(Number(datum[1]), Number(datum[2]), Number(datum[3]))) return undefined;
  return `${fundstelle} vom ${Number(datum[3])}.${Number(datum[2])}.${datum[1]}${nummer && seite ? `, S. ${seite}` : ''}`;
}

interface KonvertierteEuQuelle {
  xml: string;
  fassungsangabe: string;
  fassung: NonNullable<GesetzInfos['fassung']>;
}

function bereiteEuKonvertierungVor(
  eintrag: ImportindexSucheEintrag,
  quelle: EuQuelle,
):
  | {
      schreibe(quellabrufzeit: Date, ergaenzung?: GesammelteNorm[]): KonvertierteEuQuelle;
      brauchtErgaenzung: boolean;
    }
  | { fehler: ImportFehler } {
  const { herkunft, archive } = quelle;
  const basis = archive[herkunft.fassung];
  if (!basis) return { fehler: { grund: 'format', meldung: 'Basisarchiv fehlt.' } };
  const archiv = extrahiereFormexZip(basis);
  if ('fehler' in archiv)
    return {
      fehler: { grund: archiv.grund ?? 'entpacken', meldung: archiv.fehler },
    };
  const gelesen = parseFormex(archiv.hauptdatei);
  if ('fehler' in gelesen) return { fehler: { grund: 'format', meldung: gelesen.fehler } };
  const ausfertigung = leseAusfertigung(archiv.docXml, herkunft.basisCelex);
  const fundstelle = leseFundstelle(archiv.docXml, archiv.hauptdatei);
  const celex = herkunft.fassung === 'konsolidiert' ? herkunft.celex : eintrag.abrufkennung;

  const schreibe = (quellabrufzeit: Date, ergaenzung: GesammelteNorm[] = []) => {
    const fassung: NonNullable<GesetzInfos['fassung']> = {
      art: herkunft.fassung,
      stichtag: herkunft.datum,
      erwaegungsgruendeErgaenzt: ergaenzung.length > 0 || undefined,
    };
    const xml = baueGesetzesXML(
      {
        quellabrufzeit,
        kurztitel: eintrag.kurztitel,
        langtitel: eintrag.langtitel,
        normgeber: NORMGEBER_EU,
        datenquelle: {
          name: EUR_LEX_QUELLE,
          url: `https://eur-lex.europa.eu/legal-content/DE/TXT/?uri=CELEX:${celex}`,
        },
        ausfertigung,
        fundstelle,
        fassung,
      },
      [...ergaenzung, ...gelesen],
    );
    return { xml, fassungsangabe: formatFassung(fassung), fassung };
  };

  return {
    schreibe,
    brauchtErgaenzung: brauchtEuOriginal(
      'konsolidiert-mit-erwaegungsgruenden',
      herkunft.fassung === 'konsolidiert',
      gelesen,
    ),
  };
}

/** Erzeugt das GesetzesXML vor der Nachbereitung und meldet fehlende nötige Ergänzungen.
 * `stand` beschreibt die tatsächliche Beschaffenheit für die Fassungswahl. */
export function konvertiereEuQuelle(
  eintrag: ImportindexSucheEintrag,
  quelle: EuQuelle,
  quellabrufzeit: Date,
):
  | (KonvertierteEuQuelle & { originalFehlt: boolean; stand: EuFassungsstand })
  | { fehler: ImportFehler } {
  const vorbereitet = bereiteEuKonvertierungVor(eintrag, quelle);
  if ('fehler' in vorbereitet) return vorbereitet;
  const noetig = quelle.herkunft.ergaenzung !== 'nicht-noetig' && vorbereitet.brauchtErgaenzung;
  const ergaenzung =
    noetig && quelle.archive.original
      ? extrahiereEuErwaegungsgruende(quelle.archive.original)
      : undefined;
  const normen = ergaenzung && 'normen' in ergaenzung ? ergaenzung.normen : [];
  const { herkunft } = quelle;
  const kombiniert = normen.length > 0 || !vorbereitet.brauchtErgaenzung;
  const stand: EuFassungsstand =
    herkunft.fassung === 'original'
      ? { fassung: 'original' }
      : {
          fassung: kombiniert ? 'konsolidiert-mit-erwaegungsgruenden' : 'konsolidiert',
          ...(herkunft.datum ? { stichtag: herkunft.datum } : {}),
          ...(kombiniert ? { erwaegungsgruendeErgaenzt: normen.length > 0 } : {}),
        };
  return {
    ...vorbereitet.schreibe(quellabrufzeit, normen),
    originalFehlt: noetig && !normen.length,
    stand,
  };
}

/** Erzeugt beide Konsolidierungsangebote aus derselben geparsten Konsolidierung. */
export function konvertiereEuKonsolidierung(
  eintrag: ImportindexSucheEintrag,
  quelle: EuQuelle,
  abrufbeginn: Date,
):
  | {
      xml: string;
      brauchtErgaenzung: boolean;
      mitErwaegungsgruenden(
        original: Uint8Array,
        gemeinsamerAbrufbeginn: Date,
      ): { xml: string } | { keineErwaegungsgruende: true } | { fehler: ImportFehler };
    }
  | { fehler: ImportFehler } {
  const vorbereitet = bereiteEuKonvertierungVor(eintrag, quelle);
  if ('fehler' in vorbereitet) return vorbereitet;
  const { xml } = vorbereitet.schreibe(abrufbeginn);
  return {
    xml,
    brauchtErgaenzung: vorbereitet.brauchtErgaenzung,
    mitErwaegungsgruenden(original: Uint8Array, gemeinsamerAbrufbeginn: Date) {
      const ergaenzung = extrahiereEuErwaegungsgruende(original);
      if ('fehler' in ergaenzung) return { fehler: ergaenzung.fehler };
      if (!ergaenzung.normen.length) return { keineErwaegungsgruende: true as const };
      return { xml: vorbereitet.schreibe(gemeinsamerAbrufbeginn, ergaenzung.normen).xml };
    },
  };
}
