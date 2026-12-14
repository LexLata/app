// oeffnenTitel.ts
// Gemeinsamer Titelabgleich und Relevanzsortierung für installierte und angebotene Gesetze.

import {
  IMPORTINDEX_KATEGORIEN,
  NORMGEBER_DE_BUND,
  NORMGEBER_DE_BW,
  NORMGEBER_EU,
  type ImportindexKategorie,
} from '@/lib/domain/gesetz/normgeber';

import { vergleicheNachAnzeige, type Anzeigezeitpunkte } from './oeffnenAnzeige';
import { kurztitelVergleichsform } from '@/lib/domain/gesetz/kurztitelVergleich';
import type { Suchname } from './suchbestand/oeffnenNamen';

const vergleicheTitel = new Intl.Collator('de').compare;
const vergleicheNormgeber = new Intl.Collator('de', { sensitivity: 'base' }).compare;
const STANDARD_NORMGEBER_VORRANG = [NORMGEBER_DE_BUND, NORMGEBER_EU, NORMGEBER_DE_BW];

// Ausnahmen gelten für die vollständige Gesetzeseingabe nach dem Anfrage-Parsing.
const NORMGEBER_VORRANG: ReadonlyMap<string, readonly string[]> = new Map([
  ['euv', [NORMGEBER_EU, NORMGEBER_DE_BUND, NORMGEBER_DE_BW]],
]);

/** Gemeinsame Rangfolge namensgleicher Treffer mit kuratierten Ausnahmen nach Gesetzeseingabe. */
export function vergleicheSuchNormgeber(a: string, b: string, gesetzQuery = ''): number {
  const rangfolge =
    NORMGEBER_VORRANG.get(gesetzQuery.trim().toLowerCase()) ?? STANDARD_NORMGEBER_VORRANG;
  const rang = (n: string) => {
    const i = rangfolge.indexOf(n);
    return i < 0 ? rangfolge.length : i;
  };
  return rang(a) - rang(b) || vergleicheNormgeber(a, b);
}

const TITELSTUFE = {
  kurztitel: 0,
  suchname: 1,
  egVariante: 2,
  kurztitelBeginn: 3,
  kurztitelBestandteil: 4,
  langtitelOderEgTeiltreffer: 5,
  ohneGesetzeseingabe: 6,
} as const;

export function titelstufe(
  { kurz, lang }: PriorisierbaresGesetz['titel'],
  gesetzQ: string,
  egVariante: string | null,
  erlaubtExaktenKurztitel: boolean,
): number | null {
  if (!gesetzQ) return TITELSTUFE.ohneGesetzeseingabe;
  if (kurz.startsWith(gesetzQ))
    return erlaubtExaktenKurztitel && kurz === gesetzQ
      ? TITELSTUFE.kurztitel
      : TITELSTUFE.kurztitelBeginn;
  if (kurz.includes(gesetzQ)) return TITELSTUFE.kurztitelBestandteil;
  if (
    lang.includes(gesetzQ) ||
    (egVariante && (kurz.includes(egVariante) || lang.includes(egVariante)))
  )
    return TITELSTUFE.langtitelOderEgTeiltreffer;
  return null;
}

export function exakteTitelstufe(
  kurz: string,
  grundstufe: number | null,
  originalname: Suchname | undefined,
  egName: Suchname | undefined,
): number | null {
  if (grundstufe === TITELSTUFE.kurztitel) return grundstufe;
  if (originalname)
    return kurztitelVergleichsform(originalname.name.trim()) === kurz
      ? TITELSTUFE.kurztitel
      : TITELSTUFE.suchname;
  return egName ? TITELSTUFE.egVariante : grundstufe;
}

interface PriorisierbaresGesetz {
  referenz: string;
  titel: { kurz: string; lang: string };
  rang: number;
  normgeber: string;
  stufe?: number;
  quelle?: ImportindexKategorie;
  originalReferenz?: string;
  reihenfolge?: number;
}

/** Ordnet Gesetzeskandidaten vor der Auflösung ihrer Trefferzeilen. Stabile Sortierung
 * erhält bei Gleichstand die Reihenfolge im Suchverzeichnis bzw. Importindex. */
export function priorisiereGesetze<T extends PriorisierbaresGesetz>(
  kandidaten: T[],
  zeitpunkte?: Anzeigezeitpunkte,
  gesetzQuery = '',
  aktivesGesetz?: T,
): T[] {
  const anzeige = vergleicheNachAnzeige(zeitpunkte);
  return kandidaten.sort(
    (a, b) =>
      (a.stufe ?? 0) - (b.stufe ?? 0) ||
      (aktivesGesetz ? Number(b === aktivesGesetz) - Number(a === aktivesGesetz) : 0) ||
      Number(!!a.quelle) - Number(!!b.quelle) ||
      anzeige(a, b) ||
      a.rang - b.rang ||
      (a.stufe === TITELSTUFE.langtitelOderEgTeiltreffer
        ? vergleicheTitel(a.titel.lang, b.titel.lang)
        : vergleicheTitel(a.titel.kurz, b.titel.kurz)) ||
      (a.normgeber === b.normgeber
        ? 0
        : vergleicheSuchNormgeber(a.normgeber, b.normgeber, gesetzQuery)) ||
      vergleicheQuellenfolge(a, b) ||
      (a.reihenfolge ?? 0) - (b.reihenfolge ?? 0),
  );
}

function vergleicheQuellenfolge(a: PriorisierbaresGesetz, b: PriorisierbaresGesetz): number {
  if (a.quelle === b.quelle || !a.quelle || !b.quelle) return 0;
  // Exakte Treffer folgen der bisherigen Quellenfolge, Teiltreffer der Indexreihenfolge.
  const quellen =
    (a.stufe ?? TITELSTUFE.ohneGesetzeseingabe) <= TITELSTUFE.egVariante
      ? STANDARD_NORMGEBER_VORRANG
      : IMPORTINDEX_KATEGORIEN;
  return quellen.indexOf(a.quelle) - quellen.indexOf(b.quelle);
}
