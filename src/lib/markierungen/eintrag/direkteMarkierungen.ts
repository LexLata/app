// Direkte Eintragsbearbeitung und lesende Zugänge für die Gesetzestextansicht.
import type { Ausgangsstelle } from '@/lib/domain/app/ausgangsstelle';
import type { GesetzDarstellung, Gesetzesreferenz } from '@/lib/domain/gesetz/gesetzTypes';
import { ausgangsnormKennung } from '@/lib/domain/norm/norm.index';
import type { AuswahlErgebnis, Textstelle } from '@/lib/domain/textpfad/textpfad.index';
import { findeElementZuBezeichnung } from '@/lib/markierungen/intern/markierungskonfliktpruefung/markierungskonfliktpruefung.index';
import {
  hinzufuegenMarkierung,
  ladeMarkierungen,
  pruefeMarkierungAnStelle,
  type HinzufuegenErgebnis,
} from '@/lib/markierungen/intern/markierungsspeicher/markierungsspeicher.index';
import type { MarkierungsEintrag } from '@/lib/markierungen/intern/markierungstypen/markierungstypen.index';

function ausgangsstelleZurXmlId(gesetz: GesetzDarstellung, xmlId: string) {
  const element = gesetz.elemente.find((el) => el.data.xmlId === xmlId);
  return element ? ausgangsnormKennung(gesetz, element) : null;
}

/**
 * Legt eine Unterstreichung oder Hervorhebung aus einer aufgelösten Textauswahl an.
 * Prüft die Ausgangsstelle in der Darstellung und erneut an den aktuellen Quellen.
 * Erwartbare Ablehnungen sind ein Befund, Speicherfehler werden weitergereicht.
 */
export async function legeDirekteMarkierungAn(
  gesetz: GesetzDarstellung,
  auswahl: AuswahlErgebnis,
  typ: 'unterstreichung' | 'hervorhebung',
): Promise<HinzufuegenErgebnis> {
  const ausgangsstelle = ausgangsstelleZurXmlId(gesetz, auswahl.xmlId);
  if (
    !ausgangsstelle ||
    findeElementZuBezeichnung(gesetz, ausgangsstelle)?.xmlId !== auswahl.xmlId
  ) {
    return { erfolgreich: false, ablehnungsgrund: 'ausgangsstelle-nicht-eindeutig' };
  }

  const { kurztitel, normgeber } = gesetz;
  return hinzufuegenMarkierung(
    { kurztitel, normgeber },
    {
      typ,
      ausgangsstelle,
      bezug: { typ: 'bezugstext', textstelle: auswahl.textstelle, bezugstext: auswahl.bezugstext },
    },
  );
}

/** Lädt die gespeicherten Markierungen und ordnet nur eindeutige Ausgangsstellen nach XML-ID zu. */
export async function ladeMarkierungenNachXmlId(
  gesetz: GesetzDarstellung,
): Promise<Map<string, MarkierungsEintrag[]>> {
  const eintraege = await ladeMarkierungen(gesetz);
  const zuordnung = new Map<string, MarkierungsEintrag[]>();
  for (const eintrag of eintraege) {
    const xmlId = findeElementZuBezeichnung(gesetz, eintrag.ausgangsstelle)?.xmlId;
    if (!xmlId) continue;
    const liste = zuordnung.get(xmlId);
    if (liste) liste.push(eintrag);
    else zuordnung.set(xmlId, [eintrag]);
  }
  return zuordnung;
}

function pruefeMarkierungsVorschau(
  eintraege: MarkierungsEintrag[],
  ausgangsstelle: Ausgangsstelle,
  textstelle: Textstelle,
) {
  return pruefeMarkierungAnStelle(eintraege, {
    ausgangsstelle,
    bezug: { typ: 'bezugstext', textstelle, bezugstext: '' },
  });
}

/** Liefert die unverbindliche Auswahlvorschau für den bereits geladenen Anzeigestand. */
export function beurteileMarkierungsauswahl(
  gesetz: GesetzDarstellung,
  auswahl: Pick<AuswahlErgebnis, 'xmlId' | 'textstelle'>,
  markierungenNachXmlId: ReadonlyMap<string, MarkierungsEintrag[]>,
) {
  const ausgangsstelle = ausgangsstelleZurXmlId(gesetz, auswahl.xmlId);
  if (!ausgangsstelle) return null;
  return pruefeMarkierungsVorschau(
    markierungenNachXmlId.get(auswahl.xmlId) ?? [],
    ausgangsstelle,
    auswahl.textstelle,
  );
}

/**
 * Prüft vor dem Öffnen eines Hilfsfensters unverbindlich auf Überlappung.
 * Erwartet eine bereits geprüfte Ausgangsstelle. Lesefehler werden weitergereicht.
 */
export async function istMarkierungsvorschauBlockiert(
  gesetz: Gesetzesreferenz,
  ausgangsstelle: Ausgangsstelle,
  textstelle: Textstelle,
): Promise<boolean> {
  const eintraege = await ladeMarkierungen(gesetz);
  return pruefeMarkierungsVorschau(eintraege, ausgangsstelle, textstelle).blockiertNeueMarkierung;
}
