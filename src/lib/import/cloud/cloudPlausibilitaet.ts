// Vergleicht normalisierte Normtexte und die vorhandene Satzaufteilung zweier GesetzesXMLs.
import { parseGesetzesXML } from '@/lib/darstellung/darstellung.index';
import { gesetzNormen } from '@/lib/domain/gesetz/darstellung/gesetzDarstellungAuswertung';
import type { ListenEintragDarstellung, SatzDarstellung } from '@/lib/domain/gesetz/gesetzTypes';

function norminhalt(xml: string) {
  const texte: string[] = [];
  const saetze: string[] = [];
  const normalisiere = (text: string) => text.normalize('NFC').replace(/\s+/gu, ' ').trim();

  function erfasseSatz(text: string, fortsetzung?: string) {
    const satz = normalisiere([text, fortsetzung].filter(Boolean).join(' '));
    if (satz) saetze.push(satz);
    texte.push(satz);
  }
  function erfasseEintraege(eintraege: ListenEintragDarstellung[]) {
    for (const eintrag of eintraege) {
      if (eintrag.saetze) erfasseSaetze(eintrag.saetze);
      else erfasseSatz(eintrag.text, eintrag.fortsetzung);
      erfasseEintraege(eintrag.untereintraege);
    }
  }
  function erfasseSaetze(einheiten: SatzDarstellung[]) {
    for (const satz of einheiten) {
      erfasseSatz(satz.text, satz.fortsetzung);
      erfasseEintraege(satz.eintraege);
    }
  }
  const gesetz = parseGesetzesXML(xml);
  if (!gesetz) throw new Error('Das GesetzesXML des Vergleichsstands ist nicht lesbar.');
  for (const norm of gesetzNormen(gesetz)) {
    for (const absatz of norm.absaetze) {
      const saetze = absatz.unterabsaetze?.flatMap((unterabsatz) => unterabsatz.saetze);
      erfasseSaetze(saetze ?? absatz.saetze);
    }
    for (const zusatztext of norm.zusatztexte ?? []) texte.push(normalisiere(zusatztext.text));
  }
  return { zeichen: texte.reduce((summe, text) => summe + [...text].length, 0), saetze };
}

/** Ordnet gleiche Vorkommen beider Listen jeweils einmal einander zu. */
export function zaehleGemeinsameVorkommen(alt: readonly string[], neu: readonly string[]) {
  const vorkommen = new Map<string, number>();
  for (const wert of alt) vorkommen.set(wert, (vorkommen.get(wert) ?? 0) + 1);
  let gleich = 0;
  for (const wert of neu) {
    const rest = vorkommen.get(wert) ?? 0;
    if (rest === 0) continue;
    gleich++;
    vorkommen.set(wert, rest - 1);
  }
  return gleich;
}

export function pruefeCloudPlausibilitaet(altXML: string, neuXML: string) {
  const alt = norminhalt(altXML);
  const neu = norminhalt(neuXML);
  const gleicheSaetze = zaehleGemeinsameVorkommen(alt.saetze, neu.saetze);
  const zeichenabweichung = Math.abs(neu.zeichen - alt.zeichen);
  // Nenner ist die größere Satzmenge. Jede Wiederholung kann einmal zugeordnet werden.
  // Zwei leere Satzmengen überlappen vollständig. Eine leere Zeichenbasis toleriert keine Zunahme.
  const gruende = [];
  if (10 * zeichenabweichung > 3 * alt.zeichen) gruende.push('zeichenlaenge' as const);
  if (10 * gleicheSaetze < 7 * Math.max(alt.saetze.length, neu.saetze.length)) {
    gruende.push('satzueberlappung' as const);
  }
  return {
    gruende,
    zeichenAlt: alt.zeichen,
    zeichenNeu: neu.zeichen,
    saetzeAlt: alt.saetze.length,
    saetzeNeu: neu.saetze.length,
    gleicheSaetze,
  };
}
