// Leitet mobile Öffnungsangebote aus der aktuellen Detailprüfung ab.
import { useLayoutEffect, useRef } from 'react';
import type { Navigationsziel } from '@/lib/domain/app/appTypes';
import type { GesetzDarstellung } from '@/lib/domain/gesetz/gesetzTypes';
import { istGleichesGesetz } from '@/lib/domain/gesetz/gesetzesreferenz';
import { loeseNormEindeutigAuf } from '@/lib/domain/norm/norm.index';
import { findeElementZuBezeichnung } from '@/lib/markierungen/eintrag/eintrag.index';
import {
  pruefeKonfliktDetail,
  type KonfliktDetailErgebnis,
} from '@/lib/markierungen/markierungskonflikte/markierungskonflikte.index';
import {
  bestaetigteZeile,
  zuMarkierungsAuswahl,
  type Auswahl,
} from './MarkierungskonfliktFenster.helpers';

type Zielart = 'ausgang' | 'ziel';
export type KonfliktzielOeffnen = (
  ziel: Navigationsziel,
  kontextGueltig: () => boolean,
  pruefeZiel: (gesetz: GesetzDarstellung) => Promise<string | null>,
) => void;

function oeffnungsangebot(auswahl: Auswahl, detail: KonfliktDetailErgebnis, art: Zielart) {
  if (detail.art !== 'markierung' || !detail.markierung) return;
  const zeile = bestaetigteZeile(auswahl, detail);
  if (!zeile) return;
  if (art === 'ausgang') {
    const { ausgangsstelle } = detail.markierung;
    if (!detail.ausgangXmlId) return;
    return {
      gesetzesreferenz: detail.gesetz,
      xmlId: detail.ausgangXmlId,
      loeseAuf: (gesetz: GesetzDarstellung) =>
        findeElementZuBezeichnung(gesetz, ausgangsstelle)?.xmlId,
    };
  }
  const { zielgesetz, verweisziele } = zeile;
  const [verweisziel, ...weitere] = verweisziele;
  if (zeile.zeilenart !== 'zielNormUnpassend' || !zielgesetz || !verweisziel || weitere.length)
    return;
  const { bezeichnung } = verweisziel;
  const angebot = detail.angebote.ziele.find(
    (a) =>
      a.zeilenart === zeile.zeilenart &&
      a.bezeichnung === bezeichnung &&
      istGleichesGesetz(a.gesetz, zielgesetz),
  );
  if (!angebot?.xmlId) return;
  return {
    gesetzesreferenz: zielgesetz,
    xmlId: angebot.xmlId,
    loeseAuf: (gesetz: GesetzDarstellung) => loeseNormEindeutigAuf(gesetz, bezeichnung).norm?.xmlId,
  };
}

export function useKonfliktnavigation(
  auswahl: Auswahl | null,
  detail: KonfliktDetailErgebnis | null,
  oeffne: KonfliktzielOeffnen | undefined,
  darfStarten: (() => boolean) | undefined,
) {
  const kontext = useRef<{ auswahl: typeof auswahl; detail: typeof detail } | null>(null);
  useLayoutEffect(() => {
    kontext.current = { auswahl, detail };
    return () => {
      kontext.current = null;
    };
  }, [auswahl, detail]);

  function bieteAn(art: Zielart) {
    if (!auswahl || !detail || !oeffne) return;
    const angebot = oeffnungsangebot(auswahl, detail, art);
    if (!angebot) return;
    const { gesetzesreferenz, xmlId } = angebot;
    return () => {
      const anlass = kontext.current;
      if (anlass?.auswahl !== auswahl || anlass.detail !== detail) return;
      const gueltig = () => kontext.current === anlass && darfStarten?.() !== false;
      if (!gueltig()) return;
      oeffne({ gesetzesreferenz, xmlId, nurInstalliert: true }, gueltig, async (gesetz) => {
        if (!gueltig()) return null;
        const frisch = await pruefeKonfliktDetail(
          zuMarkierungsAuswahl(auswahl),
          undefined,
          'nur-lesen',
        );
        const ziel = oeffnungsangebot(auswahl, frisch, art);
        if (!ziel || !istGleichesGesetz(ziel.gesetzesreferenz, gesetz) || ziel.xmlId !== xmlId)
          return null;
        return ziel.loeseAuf(gesetz) === xmlId &&
          gesetz.elemente.filter((element) => element.data.xmlId === xmlId).length === 1
          ? xmlId
          : null;
      });
    };
  }

  return { ausgangOeffnen: bieteAn('ausgang'), zielOeffnen: bieteAn('ziel') };
}
