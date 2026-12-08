// oeffnenTitel.ts
// Gemeinsamer Titelabgleich und Relevanzsortierung für installierte und angebotene Gesetze.

import { NORMGEBER_DE_BUND, NORMGEBER_DE_BW, NORMGEBER_EU } from '@/lib/domain/gesetz/normgeber';

import { egNamensvariante } from './oeffnenAnfrage';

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

/** EG-Varianten erweitern die Auswahl. Die Relevanz folgt der ursprünglichen Eingabe. */
function titelstufe(
  kurz: string,
  lang: string,
  gesetzQ: string,
  egVariante: string | null,
): 0 | 1 | 2 | null {
  if (kurz.startsWith(gesetzQ)) return 0;
  if (kurz.includes(gesetzQ)) return 1;
  if (lang.includes(gesetzQ)) return 2;
  if (egVariante && (kurz.includes(egVariante) || lang.includes(egVariante))) return 2;
  return null;
}

/** Titel-Filter + Relevanz-Sortierung – identisch anwendbar auf installierte
 *  Gesetze und auf Importindex-Einträge (gleiche Score-Logik für beide Fälle).
 *  `tieBreak` wird nur herangezogen, wenn Stufe, Anzeige, Rang und alphabetischer Vergleich
 *  Gleichstand ergeben (z. B. Bund-/BW-Gesetz mit identischem Kurztitel) – normale
 *  Relevanz-Unterschiede werden davon nicht überschrieben. */
export function filtereUndSortiereNachTitel<T>(
  listen: readonly (readonly T[])[],
  gesetzQ: string,
  titel: (t: T) => { kurz: string; lang: string },
  tieBreak?: (a: T, b: T) => number,
  anzeige?: (a: T, b: T) => number,
  /** Optionaler Vergleich innerhalb derselben Stufe vor dem alphabetischen Schlüssel. */
  rang?: (t: T) => number,
  zulaessig?: (t: T) => boolean,
): T[] {
  const egVariante = egNamensvariante(gesetzQ);

  const kandidaten = [];
  for (const liste of listen) {
    for (const treffer of liste) {
      const { kurz, lang } = titel(treffer);
      const stufe = titelstufe(kurz, lang, gesetzQ, egVariante);
      if (stufe === null || (zulaessig && !zulaessig(treffer))) continue;
      kandidaten.push({
        treffer,
        stufe,
        schluessel: stufe === 2 ? lang : kurz,
        rang: rang?.(treffer) ?? 0,
      });
    }
  }

  return kandidaten
    .sort(
      (a, b) =>
        a.stufe - b.stufe ||
        (anzeige?.(a.treffer, b.treffer) ?? 0) ||
        a.rang - b.rang ||
        vergleicheTitel(a.schluessel, b.schluessel) ||
        (tieBreak?.(a.treffer, b.treffer) ?? 0),
    )
    .map(({ treffer }) => treffer);
}
