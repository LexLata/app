// oeffnungsziel.ts
// Reine Zielauflösung und Fehlertexte der sofortigen Gesetzesöffnung
// (useGesetzOeffnen): Normziel im geladenen Gesetz bestimmen, Importfehler benennen.
import { TIEFENLINK_ZIEL_HINWEIS } from '@/lib/domain/app/tiefenLink';
import type { Navigationsziel } from '@/lib/domain/app/appTypes';
import type { VerweisKlickziel } from '@/lib/darstellung/darstellung.index';
import { referenzVon } from '@/lib/domain/gesetz/gesetzesreferenz';
import type { GesetzDarstellung, Gesetzesreferenz } from '@/lib/domain/gesetz/gesetzTypes';
import {
  verweisZuXmlId,
  loeseLesezeichenOderFavoritAuf,
  findeFavoritfaehigeNorm,
} from '@/lib/domain/norm/norm.index';
import type { ImportFehlerGrund } from '@/lib/import/gesetzesimport/gesetzesimport.index';

/** Bei fehlender Verbindung gilt eine übergebene quellbezogene Meldung des Imports. */
export function importFehlertext(
  ziel: Navigationsziel,
  grund: ImportFehlerGrund,
  meldung?: string,
): string {
  if (grund === 'nichtVerfuegbar')
    return ziel.tiefenlink
      ? TIEFENLINK_ZIEL_HINWEIS
      : `‚${ziel.gesetzesreferenz.kurztitel}‘ ist für den Import nicht verfügbar.`;
  if (grund === 'laden') return 'Das Gesetz konnte nicht verlässlich geladen werden.';
  if (grund === 'keineVerbindung')
    return meldung || 'Keine Internetverbindung. Das Gesetz konnte nicht importiert werden.';
  return 'Das Gesetz konnte nicht importiert werden.';
}

/** XML-ID des Normziels; null, wenn das Ziel im Gesetz fehlt; undefined ohne Ziel. */
export function normziel(
  gesetz: GesetzDarstellung,
  ziel: Navigationsziel,
): string | null | undefined {
  if (ziel.xmlId !== undefined)
    return gesetz.elemente.some((el) => el.data.xmlId === ziel.xmlId) ? ziel.xmlId : null;
  if (ziel.bezeichnung)
    return ziel.lesezeichen
      ? (loeseLesezeichenOderFavoritAuf(gesetz, ziel.bezeichnung).norm?.xmlId ?? null)
      : verweisZuXmlId(gesetz, ziel.bezeichnung);
  return undefined;
}

export function oeffnungsziel(gesetz: GesetzDarstellung, ziel: Navigationsziel) {
  const xmlId = normziel(gesetz, ziel);
  if (ziel.exaktesNormziel)
    return xmlId && gesetz.elemente.some((el) => el.typ === 'norm' && el.data.xmlId === xmlId)
      ? xmlId
      : null;
  if (!ziel.favoritfaehigeStartnorm) return xmlId;
  return (
    findeFavoritfaehigeNorm(gesetz, xmlId ?? undefined) ??
    gesetz.elemente.find((element) => element.typ === 'norm')?.data.xmlId
  );
}

export function verweisOeffnungsziel(
  ausgangsgesetz: Gesetzesreferenz,
  ausgangsXmlId: string,
  verweisziel: VerweisKlickziel,
): Navigationsziel {
  const zielgesetz =
    verweisziel.typ === 'getaggterVerweis' ? verweisziel.zielgesetz : verweisziel.gesetz;
  const bezeichnung =
    verweisziel.typ === 'getaggterVerweis' ? verweisziel.zielBezeichnung : verweisziel.bezeichnung;
  return {
    gesetzesreferenz: referenzVon(zielgesetz ?? ausgangsgesetz),
    ...(bezeichnung ? { bezeichnung } : {}),
    ausgangsVerlaufEintrag: {
      gesetzesreferenz: referenzVon(ausgangsgesetz),
      xmlId: ausgangsXmlId,
    },
  };
}
