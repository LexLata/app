// Bereitet Neuanlage und Bearbeitung unabhängig von Fenster und Textauswahl im DOM vor.

import { referenzVon } from '@/lib/domain/gesetz/gesetzesreferenz';
import type { GesetzDarstellung, Gesetzesreferenz } from '@/lib/domain/gesetz/gesetzTypes';
import type { Ausgangsstelle } from '@/lib/domain/app/ausgangsstelle';
import { bezeichnungAusgangsstelle } from '@/lib/domain/app/ausgangsstelle';
import type { AktionsMeldungEmpfaenger } from '@/lib/domain/app/aktionsMeldung';
import { ausgangsnormKennung, vollstaendigeBezeichnung } from '@/lib/domain/norm/norm.index';
import type { AuswahlErgebnis, AuswahlFehler } from '@/lib/domain/textpfad/textpfad.index';
import {
  ausgangsstelleNichtEindeutigMeldung,
  findeElementZuBezeichnung,
} from '@/lib/markierungen/eintrag/eintrag.index';
import type {
  KommentarAnfrage,
  VerweismarkierungAnfrage,
} from '@/lib/markierungen/hilfsfenster-aktionen/hilfsfenster-aktionen.index';
import type { MarkierungsEintrag } from '@/lib/markierungen/markierungsmodell.types';
import type { GesetzLader } from '@/lib/gesetz-laden/gesetz-laden.index';

function anzeigeBezeichnung(
  gesetz: GesetzDarstellung,
  ausgangsstelle: Ausgangsstelle,
  xmlId: string,
) {
  return ausgangsstelle.typ === 'ueberschrift'
    ? gesetz.elemente.find(
        (el) =>
          el.typ === 'ueberschrift' &&
          el.data.gliederungskennzahl === bezeichnungAusgangsstelle(ausgangsstelle),
      )?.data.bezeichnung
    : (vollstaendigeBezeichnung(gesetz, xmlId) ?? undefined);
}

export async function bereiteNeueMarkierungsAnfrageVor(
  gesetz: GesetzDarstellung,
  auswahlErgebnis: AuswahlErgebnis | AuswahlFehler | undefined,
  optionen: { aktivesElementId?: string | null; istAktuell?: () => boolean } = {},
): Promise<Omit<VerweismarkierungAnfrage, 'bearbeiten'> | null> {
  const { aktivesElementId, istAktuell } = optionen;
  if (istAktuell?.() === false) return null;
  if (auswahlErgebnis && 'fehler' in auswahlErgebnis) {
    await meldeAuswahlfehler(auswahlErgebnis.fehler, istAktuell);
    return null;
  }

  const element = auswahlErgebnis
    ? gesetz.elemente.find((e) => e.data.xmlId === auswahlErgebnis.xmlId)
    : gesetz.elemente.find((e) => e.data.id === aktivesElementId);
  if (!element) return null;
  const ausgangsstelle = ausgangsnormKennung(gesetz, element);
  if (!ausgangsstelle || !element.data.xmlId) return null;
  if (!findeElementZuBezeichnung(gesetz, ausgangsstelle)) {
    const { zeigeBanner } = await import('@/lib/banner/banner.index');
    if (istAktuell?.() === false) return null;
    zeigeBanner({
      art: 'bedienhinweis',
      text: ausgangsstelleNichtEindeutigMeldung,
      typ: 'warnung',
    });
    return null;
  }
  const auswahl = auswahlErgebnis
    ? { textstelle: auswahlErgebnis.textstelle, bezugstext: auswahlErgebnis.bezugstext }
    : undefined;
  if (await pruefeKonkurrenzUndZeigeBanner(gesetz, auswahl, ausgangsstelle, istAktuell))
    return null;
  if (istAktuell?.() === false) return null;
  return {
    gesetz: referenzVon(gesetz),
    ausgangsstelle,
    ausgangsBezeichnung: anzeigeBezeichnung(gesetz, ausgangsstelle, element.data.xmlId),
    auswahl,
    aktuellesElement: auswahl ? element.data : undefined,
  };
}

async function meldeAuswahlfehler(fehler: AuswahlFehler['fehler'], istAktuell?: () => boolean) {
  if (fehler === 'leer') return;
  if (fehler === 'markierungsanhang') {
    const { zeigeUeberlappungsBanner } = await import('@/lib/markierungen/eintrag/eintrag.index');
    await zeigeUeberlappungsBanner(istAktuell);
    return;
  }
  const { zeigeBanner } = await import('@/lib/banner/banner.index');
  if (istAktuell?.() === false) return;
  zeigeBanner({
    art: 'bedienhinweis',
    text: 'Eine Markierung kann nicht über mehrere Normteile hinweg reichen.',
    typ: 'warnung',
  });
}

/** Meldet eine Überlappung und verhindert in diesem Fall das Öffnen des Hilfsfensters. */
async function pruefeKonkurrenzUndZeigeBanner(
  gesetz: GesetzDarstellung,
  auswahl: VerweismarkierungAnfrage['auswahl'],
  ausgangsstelle: Ausgangsstelle,
  istAktuell?: () => boolean,
): Promise<boolean> {
  if (!auswahl) return false;
  const { istMarkierungsvorschauBlockiert, zeigeUeberlappungsBanner } =
    await import('@/lib/markierungen/eintrag/eintrag.index');
  if (!(await istMarkierungsvorschauBlockiert(gesetz, ausgangsstelle, auswahl.textstelle))) {
    return false;
  }
  if (istAktuell?.() !== false) await zeigeUeberlappungsBanner(istAktuell);
  return true;
}

/** Die Anzeigenbezeichnung ist optional; die gespeicherte Ausgangsstelle bleibt maßgeblich. */
async function loeseAusgangsBezeichnungAuf(
  gesetz: Gesetzesreferenz,
  ladeGesetz: GesetzLader,
  ausgangsstelle: Ausgangsstelle,
  meldungEmpfangen: AktionsMeldungEmpfaenger,
): Promise<string | undefined> {
  try {
    const ergebnis = await ladeGesetz(gesetz, meldungEmpfangen);
    if (ergebnis.status !== 'geladen') return undefined;
    const element = findeElementZuBezeichnung(ergebnis.gesetz, ausgangsstelle);
    return element?.xmlId
      ? anzeigeBezeichnung(ergebnis.gesetz, ausgangsstelle, element.xmlId)
      : undefined;
  } catch {
    return undefined;
  }
}

function textbezugVon({ bezug }: MarkierungsEintrag) {
  return bezug.textstelle
    ? { textstelle: bezug.textstelle, bezugstext: bezug.bezugstext }
    : undefined;
}

export async function bereiteVerweisBearbeitungVor(
  gesetz: Gesetzesreferenz,
  ladeGesetz: GesetzLader,
  eintrag: MarkierungsEintrag,
  meldungEmpfangen: AktionsMeldungEmpfaenger,
): Promise<VerweismarkierungAnfrage | null> {
  if (!eintrag.verweisinhalt) return null;
  return {
    gesetz: referenzVon(gesetz),
    ausgangsstelle: eintrag.ausgangsstelle,
    ausgangsBezeichnung: await loeseAusgangsBezeichnungAuf(
      gesetz,
      ladeGesetz,
      eintrag.ausgangsstelle,
      meldungEmpfangen,
    ),
    bearbeiten: {
      textbezug: textbezugVon(eintrag),
      verweistext: eintrag.verweisinhalt.verweistext,
      vorher: { verweisinhalt: eintrag.verweisinhalt, elementstand: eintrag.bezug.elementstand },
    },
  };
}

export async function bereiteKommentarBearbeitungVor(
  gesetz: Gesetzesreferenz,
  ladeGesetz: GesetzLader,
  eintrag: MarkierungsEintrag,
  meldungEmpfangen: AktionsMeldungEmpfaenger,
  liesAktivesGesetz?: () => GesetzDarstellung | undefined,
): Promise<KommentarAnfrage | null> {
  if (eintrag.kommentarText === undefined) return null;
  const ausgangsBezeichnung = await loeseAusgangsBezeichnungAuf(
    gesetz,
    ladeGesetz,
    eintrag.ausgangsstelle,
    meldungEmpfangen,
  );
  const aktiv = liesAktivesGesetz?.();
  return {
    gesetz: referenzVon(gesetz),
    ausgangsstelle: eintrag.ausgangsstelle,
    ausgangsBezeichnung,
    aktuellesElement: aktiv ? findeElementZuBezeichnung(aktiv, eintrag.ausgangsstelle) : undefined,
    bearbeiten: {
      textbezug: textbezugVon(eintrag),
      kommentarText: eintrag.kommentarText,
      vorher: { kommentarText: eintrag.kommentarText, elementstand: eintrag.bezug.elementstand },
    },
  };
}
