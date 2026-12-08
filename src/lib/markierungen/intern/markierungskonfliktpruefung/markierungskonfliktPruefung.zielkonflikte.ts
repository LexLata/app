// Berechnet Zielkonflikte und vergleicht gespeicherte Elementstände mit der aktuellen Fassung.
import { berechneElementstand } from '@/lib/domain/gesetz/darstellung/gesetzDarstellungAuswertung';
import type {
  GesetzDarstellung,
  Gesetzesreferenz,
  NormDarstellung,
  UeberschriftDarstellung,
} from '@/lib/domain/gesetz/gesetzTypes';
import {
  gesetzesreferenzSchluessel,
  istGleichesGesetz,
} from '@/lib/domain/gesetz/gesetzesreferenz';
import { loeseNormEindeutigAuf } from '@/lib/domain/norm/norm.index';
import type {
  MarkierungsEintrag,
  Verweisziel,
} from '@/lib/markierungen/intern/markierungstypen/markierungstypen.index';

/** EIN Zielgesetz-Konflikt (Zielkonflikte) – `gesetz` bezeichnet die vollständige Referenz
 *  des betroffenen Zielgesetzes. Je Gesetz und Verweis höchstens ein Eintrag je Typ;
 *  zielGesetzFehlt schließt die beiden Normkonflikttypen aus. */
export interface ZielKonflikt {
  typ: 'zielGesetzFehlt' | 'zielNormUnpassend' | 'zielNormFehlt';
  gesetz: Gesetzesreferenz;
}

/** Betroffene Zielnorm eines Normkonflikts mit voller Bezeichnung wie im Verweis. */
export interface ZielnormAngabe {
  bezeichnung: string;
  befund?: Exclude<ZielnormBefund, 'passt'>;
}

/**
 * Zielkonflikt mit den betroffenen Zielnormen (Reihenfolge/Duplikate wie im
 * Verweis). Bei Normkonflikten Teil des gespeicherten Prüfstands
 * (markierungskonflikte.xml); bei fehlendem Zielgesetz werden die
 * Bezeichnungen nicht gespeichert.
 */
export interface ZielKonfliktMitNormen extends ZielKonflikt {
  bezeichnungen: ZielnormAngabe[];
}

export function elementstandPasstNochZu(
  norm: NormDarstellung | UeberschriftDarstellung,
  titel: string | undefined,
  textlaenge: number,
): boolean {
  const stand = berechneElementstand(norm);
  return stand.titel === titel && stand.textlaenge === textlaenge;
}

/** Gemeinsamer Befund für Prüfung, Anzeige und Aktionen; ohne Vergleichsmaßstab kein Konflikt. */
export type ZielnormBefund = 'passt' | 'unpassend' | 'nichtEindeutig' | 'fehlt';

export function klassifiziereZielnorm(
  ziel: Verweisziel,
  zielgesetz: GesetzDarstellung,
): ZielnormBefund {
  if (ziel.typ !== 'zielnorm') return 'passt';
  const { norm, anzahlTreffer } = loeseNormEindeutigAuf(zielgesetz, ziel.bezeichnung);
  if (!norm) return anzahlTreffer > 1 ? 'nichtEindeutig' : 'fehlt';
  return elementstandPasstNochZu(norm, ziel.elementstand.titel, ziel.elementstand.textlaenge)
    ? 'passt'
    : 'unpassend';
}

/** Ergänzt ausschließlich die zum Befund gehörende Gruppe des Zielgesetzes. */
function verarbeiteAbschnittsziel(
  ziel: Verweisziel,
  gesetz: Gesetzesreferenz,
  eigenesGesetz: GesetzDarstellung,
  alleGesetze: GesetzDarstellung[],
  konflikte: ZielKonfliktMitNormen[],
): void {
  if (ziel.typ !== 'zielnorm') return;
  const quelle = ziel.gesetz
    ? alleGesetze.find((g) => istGleichesGesetz(g, gesetz))
    : eigenesGesetz;
  const befund = quelle ? klassifiziereZielnorm(ziel, quelle) : undefined;
  if (befund === 'passt') return;
  const typ = !quelle
    ? 'zielGesetzFehlt'
    : befund === 'unpassend'
      ? 'zielNormUnpassend'
      : 'zielNormFehlt';
  let konflikt = konflikte.find((k) => k.typ === typ && istGleichesGesetz(k.gesetz, gesetz));
  if (!konflikt) {
    konflikt = { gesetz, typ, bezeichnungen: [] };
    konflikte.push(konflikt);
  }
  konflikt.bezeichnungen.push({
    bezeichnung: ziel.bezeichnung,
    ...(befund ? { befund } : {}),
  });
}

/** Zielgesetze bleiben in Verweisreihenfolge, je Gesetz stehen veränderte vor fehlenden Normen.
 * `nurGesetze` beschränkt die Neuberechnung nach Aktualisierung eines Zielgesetzes. */
export function berechneZielKonflikte(
  eintrag: MarkierungsEintrag,
  eigenesGesetz: GesetzDarstellung,
  alleGesetze: GesetzDarstellung[],
  nurGesetze?: Set<string>,
): ZielKonfliktMitNormen[] {
  if (eintrag.typ !== 'verweismarkierung') return [];
  const konflikte: ZielKonfliktMitNormen[] = [];
  for (const ziel of eintrag.verweisinhalt.verweisziele) {
    const gesetz = ziel.gesetz ?? eigeneReferenz(eigenesGesetz);
    if (nurGesetze && !nurGesetze.has(gesetzesreferenzSchluessel(gesetz))) continue;
    verarbeiteAbschnittsziel(ziel, gesetz, eigenesGesetz, alleGesetze, konflikte);
  }
  return ordneZielKonflikte(eintrag, eigenesGesetz, konflikte);
}

function eigeneReferenz(eigenesGesetz: Gesetzesreferenz): Gesetzesreferenz {
  return { kurztitel: eigenesGesetz.kurztitel, normgeber: eigenesGesetz.normgeber };
}

/**
 * Ordnet Zielkonflikte einer Markierung: Zielgesetze in der Reihenfolge ihres
 * ersten Vorkommens im Verweis (auch passende Ziele zählen), je Zielgesetz
 * veränderte vor fehlenden Normen. Gemeinsam für Neuberechnung und das
 * Zusammenführen teilweise neu berechneter Zielkonflikte.
 */
export function ordneZielKonflikte<T extends ZielKonflikt>(
  eintrag: MarkierungsEintrag,
  eigenesGesetz: Gesetzesreferenz,
  konflikte: readonly T[],
): T[] {
  const reihenfolge: string[] = [];
  if (eintrag.typ === 'verweismarkierung')
    for (const ziel of eintrag.verweisinhalt.verweisziele) {
      const schluessel = gesetzesreferenzSchluessel(ziel.gesetz ?? eigeneReferenz(eigenesGesetz));
      if (!reihenfolge.includes(schluessel)) reihenfolge.push(schluessel);
    }
  const rang = (k: ZielKonflikt) => {
    const index = reihenfolge.indexOf(gesetzesreferenzSchluessel(k.gesetz));
    return index === -1 ? reihenfolge.length : index;
  };
  return [...konflikte].sort(
    (a, b) =>
      rang(a) - rang(b) || Number(a.typ === 'zielNormFehlt') - Number(b.typ === 'zielNormFehlt'),
  );
}
