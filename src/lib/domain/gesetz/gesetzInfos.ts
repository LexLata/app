// gesetzInfos.ts
// Gemeinsame Kopfangaben; Leser sagen nur die tatsächlich benötigte Vollständigkeit zu.
import { liesVerarbeitungszeitstempel, xmlKinder } from '@/lib/utils/xmlVerarbeitung';
import type { Normgeber } from './gesetzTypes';

export interface GesetzInfos {
  kurztitel: string;
  langtitel?: string;
  fundstelle?: string;
  ausfertigung?: string;
  aenderungsvermerk?: string;
  neugefasst?: string;
  fassung?: {
    art: 'konsolidiert' | 'original';
    stichtag?: string;
    erwaegungsgruendeErgaenzt?: boolean;
  };
  datenquelle?: { name?: string; url?: string };
  normgeber: Normgeber;
  quellabrufzeit?: Date;
  letzteNeuerung?: Date;
  quellabrufzeitVorhanden?: true;
  letzteNeuerungVorhanden?: true;
  importweg?: 'datenbank' | 'direkt';
}

/** Geschützt ist ein Gesetz, wenn beide Zeitstempelelemente fehlen. */
export function istVorAktualisierungGeschuetzt(
  gesetz: Pick<GesetzInfos, 'quellabrufzeitVorhanden' | 'letzteNeuerungVorhanden'>,
): boolean {
  return !gesetz.quellabrufzeitVorhanden && !gesetz.letzteNeuerungVorhanden;
}

/** Der XML-Bauer benötigt die bisherigen Pflichtangaben und technischen Zusätze. */
export type GesetzInfosFuerXML = Omit<
  GesetzInfos,
  'quellabrufzeitVorhanden' | 'letzteNeuerungVorhanden'
> &
  Required<Pick<GesetzInfos, 'langtitel' | 'normgeber'>> & {
    hatGliederungsartikel?: boolean;
  };

/** Liest ausschließlich die strukturierten Fassungsangaben. */
export function leseFassung(infos: Element): GesetzInfos['fassung'] {
  const element = infos.querySelector(':scope > fassung');
  const art = element?.getAttribute('art');
  if (art !== 'konsolidiert' && art !== 'original') return undefined;
  return {
    art,
    stichtag: element?.getAttribute('stichtag') || undefined,
    erwaegungsgruendeErgaenzt:
      element?.getAttribute('erwaegungsgruendeErgaenzt') === 'true' || undefined,
  };
}

/** Bisheriger Wortlaut für die Anzeige einer EU-Fassung. */
export function formatFassung(fassung: NonNullable<GesetzInfos['fassung']>): string {
  const text =
    fassung.art === 'konsolidiert' && fassung.stichtag
      ? `Konsolidierte Fassung vom ${fassung.stichtag.split('-').reverse().join('.')} (keine Rechtswirkung)`
      : fassung.art === 'original'
        ? 'Originaltext'
        : 'Konsolidierte Fassung (keine Rechtswirkung)';
  return text + (fassung.erwaegungsgruendeErgaenzt ? '; Erwägungsgründe aus dem Originaltext' : '');
}

/** Liest den bestätigten UTC-Wert getrennt von der XML-Elementpräsenz. */
export function leseGesetzZeitstempel(wert: string | undefined): Date | undefined {
  if (!wert?.endsWith('Z') || wert.startsWith('0000-')) return undefined;
  const zeit = liesVerarbeitungszeitstempel(wert);
  return zeit && zeit.getTime() <= Date.now() ? zeit : undefined;
}

export function leseGesetzZeitangaben(
  infos: Element,
): Pick<
  GesetzInfos,
  | 'quellabrufzeit'
  | 'letzteNeuerung'
  | 'quellabrufzeitVorhanden'
  | 'letzteNeuerungVorhanden'
  | 'importweg'
> {
  const q = xmlKinder(infos, 'quellabrufzeit');
  const n = xmlKinder(infos, 'letzteNeuerung');
  const wege = xmlKinder(infos, 'importweg');
  const weg = wege.length === 1 && !wege[0]?.children.length ? wege[0]?.textContent : undefined;
  return {
    quellabrufzeit: leseEindeutigenZeitstempel(q),
    letzteNeuerung: leseEindeutigenZeitstempel(n),
    quellabrufzeitVorhanden: q.length > 0 ? true : undefined,
    letzteNeuerungVorhanden: n.length > 0 ? true : undefined,
    importweg: weg === 'datenbank' || weg === 'direkt' ? weg : undefined,
  };
}

function leseEindeutigenZeitstempel(elemente: Element[]): Date | undefined {
  const element = elemente[0];
  return elemente.length === 1 && element && element.children.length === 0
    ? leseGesetzZeitstempel(element.textContent?.trim())
    : undefined;
}
