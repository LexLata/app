// Auffächerung eines Konflikteintrags in einzelne Konfliktzeilen (je Konfliktart
// und Zielgesetz) ohne Dateizugriff und ohne Texte. Gemeinsame Grundlage für
// Darstellung, Auswahlfortschreibung und die Konfliktvoraussetzung einer
// Einzellöschung (Desktop und Mobile).

import { gesetzesreferenzSchluessel } from '@/lib/domain/gesetz/gesetzesreferenz';
import type { Gesetzesreferenz } from '@/lib/domain/gesetz/gesetzTypes';
import type { AnzeigeKonfliktEintrag } from './markierungskonflikteAufbereitung';

export type Zeilenart =
  | 'bezugstextFehltOderUnpassend'
  | 'pauschalerBezugFehlt'
  | 'pauschalerBezugUnpassend'
  | 'ausgangsstelleNichtEindeutig'
  | 'zielGesetzFehlt'
  | 'zielNormUnpassend'
  | 'zielNormNichtEindeutig'
  | 'zielNormFehlt';

/** Eine Konfliktzeile: genau ein Konflikt einer Markierung, ggf. zu einem Zielgesetz. */
export interface Konfliktzeile {
  /** Zeilenschlüssel; eigene Zeilen behalten ihn bei Wechsel der Konfliktart. */
  schluessel: string;
  zeilenart: Zeilenart;
  zielgesetz?: Gesetzesreferenz;
  verweisziele: { bezeichnung: string }[];
}

/** Ausgewählte Konfliktzeile als Voraussetzung einer Einzellöschung. */
export type Zeilenvoraussetzung = Pick<Konfliktzeile, 'schluessel' | 'zeilenart'>;

const ZIEL_REIHENFOLGE: Partial<Record<Zeilenart, number>> = {
  zielGesetzFehlt: 0,
  zielNormUnpassend: 1,
  zielNormNichtEindeutig: 2,
  zielNormFehlt: 3,
};

/** Gemeinsame Ordnung für Darstellung und Nachfolgeauswahl. */
export function vergleicheKonfliktzeilen(
  a: Pick<Konfliktzeile, 'schluessel' | 'zeilenart' | 'zielgesetz'>,
  b: Pick<Konfliktzeile, 'schluessel' | 'zeilenart' | 'zielgesetz'>,
): number {
  if (!!a.zielgesetz !== !!b.zielgesetz) return a.zielgesetz ? 1 : -1;
  if (a.zielgesetz && b.zielgesetz) {
    const gesetz =
      a.zielgesetz.kurztitel.localeCompare(b.zielgesetz.kurztitel, 'de') ||
      a.zielgesetz.normgeber.localeCompare(b.zielgesetz.normgeber, 'de');
    if (gesetz) return gesetz;
    const art = (ZIEL_REIHENFOLGE[a.zeilenart] ?? 0) - (ZIEL_REIHENFOLGE[b.zeilenart] ?? 0);
    if (art) return art;
  }
  return a.schluessel.localeCompare(b.schluessel, 'de');
}

function zielZeilenarten(ziel: AnzeigeKonfliktEintrag['zielKonflikte'][number]): Zeilenart[] {
  return ziel.typ === 'zielNormFehlt' && ziel.bezeichnungenAnzeige.length
    ? [
        ...(ziel.bezeichnungenAnzeige.some((z) => z.befund === 'nichtEindeutig')
          ? ['zielNormNichtEindeutig' as const]
          : []),
        ...(ziel.bezeichnungenAnzeige.some((z) => z.befund !== 'nichtEindeutig')
          ? ['zielNormFehlt' as const]
          : []),
      ]
    : [ziel.typ];
}

/** Konfliktzeilen eines Eintrags in Darstellungsreihenfolge. */
export function konfliktzeilenVonEintrag(eintrag: AnzeigeKonfliktEintrag): Konfliktzeile[] {
  // Eigene Zeilen behalten ihren Schlüssel beim Typwechsel. Zielzeilen tragen
  // die Zeilenart im Schlüssel; entfällt eine, bestimmt die Ordnung die Nachfolge.
  const basis = eintrag.schluessel;
  const zeilen: Konfliktzeile[] = [];
  if (eintrag.eigenerKonflikt) {
    const zeilenart =
      eintrag.eigenerKonflikt !== 'pauschalerBezugUnpassend' && eintrag.ausgangsstelleMehrdeutig
        ? 'ausgangsstelleNichtEindeutig'
        : eintrag.eigenerKonflikt;
    zeilen.push({ schluessel: `${basis}:eigen`, zeilenart, verweisziele: [] });
  }
  for (const ziel of eintrag.zielKonflikte) {
    for (const zeilenart of zielZeilenarten(ziel)) {
      const verweisziele = ziel.bezeichnungenAnzeige
        .filter((z) =>
          zeilenart === 'zielNormNichtEindeutig'
            ? z.befund === 'nichtEindeutig'
            : zeilenart === 'zielNormFehlt'
              ? z.befund !== 'nichtEindeutig'
              : true,
        )
        .map(({ bezeichnung }) => ({ bezeichnung }));
      zeilen.push({
        schluessel: `${basis}:ziel:${gesetzesreferenzSchluessel(ziel.gesetz)}:${zeilenart}`,
        zeilenart,
        zielgesetz: ziel.gesetz,
        verweisziele,
      });
    }
  }
  return zeilen.sort(vergleicheKonfliktzeilen);
}

/** Besteht an dem (aktuell geprüften) Eintrag genau diese Konfliktzeile mit derselben Konfliktart? */
export function bestehtKonfliktzeile(
  eintrag: AnzeigeKonfliktEintrag,
  zeile: Zeilenvoraussetzung,
): boolean {
  return konfliktzeilenVonEintrag(eintrag).some(
    (z) => z.schluessel === zeile.schluessel && z.zeilenart === zeile.zeilenart,
  );
}
