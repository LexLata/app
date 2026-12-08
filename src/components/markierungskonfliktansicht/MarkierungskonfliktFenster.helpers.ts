// MarkierungskonfliktFenster.helpers.ts
//
// Reine Typen/Funktionen ohne JSX, ausgelagert aus MarkierungskonfliktFenster.tsx
// (500-Zeilen-Richtwert) – von der Hauptdatei, der Listen-Darstellung
// (KonfliktListe.tsx) UND der Konfliktseitenleiste
// (Konfliktseitenleiste.tsx) gemeinsam genutzt.

import type {
  AnzeigeGesetzKonflikte,
  AnzeigeKonfliktEintrag,
  KonfliktDetailErgebnis,
  Loeschauftrag,
  MarkierungsAuswahl,
} from '@/lib/markierungen/markierungskonflikte/markierungskonflikte.index';
import type { Gesetzesreferenz } from '@/lib/domain/gesetz/gesetzTypes';
import {
  konfliktzeilenVonEintrag,
  vergleicheKonfliktzeilen,
  type Zeilenart,
} from '@/lib/markierungen/markierungskonflikte/markierungskonflikte.index';
import {
  gesetzesreferenzSchluessel,
  istGleichesGesetz,
} from '@/lib/domain/gesetz/gesetzesreferenz';
import type { ImportBerichtEintrag } from '@/lib/markierungen/markierungskonflikte/markierungskonflikte.index';
import { konfliktTexte } from './konfliktTexte';
import { FEHLERTEXT_KEINE_VERBINDUNG } from '@/lib/import/gesetzesimport/gesetzesimport.index';

// Eine einzelne darstellbare Konfliktzeile UNTER einem Markierungseintrag –
// Auffächerung und Ordnung bestimmt das Modul (konfliktzeilenVonEintrag), hier
// kommen nur Symbol und Texte hinzu.
const SYMBOL_VON_ZEILENART: Record<Zeilenart, KonfliktZeile['symbol']> = {
  bezugstextFehltOderUnpassend: 'fragezeichen',
  pauschalerBezugFehlt: 'kreuz',
  pauschalerBezugUnpassend: 'fragezeichen',
  ausgangsstelleNichtEindeutig: 'fragezeichen',
  zielGesetzFehlt: 'kreuz',
  zielNormUnpassend: 'pfeil',
  zielNormNichtEindeutig: 'pfeil',
  zielNormFehlt: 'kreuz',
};

export interface KonfliktZeile {
  schluessel: string;
  zeilenart: Zeilenart;
  verweisziele: ZielBezeichnungAnzeige[];
  symbol: 'kreuz' | 'fragezeichen' | 'pfeil';
  zielgesetz?: Gesetzesreferenz;
  vorschau: string;
  vorschauPunkt: string;
  erlaeuterung: string;
}

/** Zählt die darstellbaren Konfliktzeilen unabhängig vom Aufklappen der Gesetzesgruppen. */
export function anzahlMarkierungskonflikte(gesetze: AnzeigeGesetzKonflikte[]): number {
  return gesetze.reduce(
    (anzahl, gesetz) =>
      anzahl +
      (gesetz.fehlendesGesetz
        ? 1
        : Number(!!gesetz.nichtamtlicheTitelXmlFehlt) +
          gesetz.eintraege.reduce(
            (summe, eintrag) => summe + konfliktzeilenVonEintrag(eintrag).length,
            0,
          )),
    0,
  );
}

/** Volle Bezeichnung eines betroffenen Verweisziels. */
interface ZielBezeichnungAnzeige {
  bezeichnung: string;
}

type Zeilenordnung = Pick<KonfliktZeile, 'schluessel' | 'zeilenart' | 'zielgesetz'>;

/** Gemeinsame Ordnung für Darstellung und Nachfolgeauswahl. */
export function vergleicheZeilen(a: Zeilenordnung, b: Zeilenordnung): number {
  return vergleicheKonfliktzeilen(a, b);
}

export function zeilenVonEintrag(eintrag: AnzeigeKonfliktEintrag): KonfliktZeile[] {
  return konfliktzeilenVonEintrag(eintrag).map((z) => ({
    ...z,
    symbol: SYMBOL_VON_ZEILENART[z.zeilenart],
    ...konfliktTexte(eintrag, z.zeilenart, z.verweisziele, z.zielgesetz),
  }));
}

// Auswahlzustand für die Konfliktseitenleiste rechts (siehe Absprache: die zuletzt
// angeklickte Markierung/der zuletzt angeklickte Markierungsdatensatz ist
// ausgewählt und blau hervorgehoben).
export type Auswahl =
  | { art: 'datensatz'; gesetz: Gesetzesreferenz }
  | {
      art: 'zeile';
      gesetz: Gesetzesreferenz;
      eintrag: AnzeigeKonfliktEintrag;
      zeile: KonfliktZeile;
    }
  // nichtamtlicheTitelXmlFehlt (siehe markierungskonfliktPruefung.ts) – bezieht sich auf
  // das GANZE Gesetz, nicht auf eine einzelne Markierung, daher weder
  // 'eintrag' noch 'zeile'. Anders als 'datensatz' (gesetzFehlt, eigene
  // Überschrift statt aufklappbarer Liste) wird diese Zeile INNERHALB der
  // aufgeklappten Liste dargestellt wie ein normaler Konflikt (siehe
  // Absprache) – daher eine eigene Art statt Wiederverwendung von 'datensatz'.
  | { art: 'nichtamtlicheTitelXmlFehlt'; gesetz: Gesetzesreferenz };

// Wandelt die UI-seitige Auswahl in die vom Modul erwartete
// MarkierungsAuswahl um (für loescheAusgewaehlt). Bewusst NICHT identisch
// mit Auswahl: 'zeile' trägt hier den vollen AnzeigeKonfliktEintrag/
// KonfliktZeile für die Darstellung, das Modul braucht davon nur
// kurztitel+schluessel und nennt diesen Fall 'markierung' (siehe
// MarkierungsAuswahl in konfliktaktionen.ts).
export function zuMarkierungsAuswahl(a: Auswahlidentitaet): MarkierungsAuswahl {
  switch (a.art) {
    case 'datensatz':
      return { art: 'datensatz', gesetz: a.gesetz };
    case 'nichtamtlicheTitelXmlFehlt':
      return { art: 'nichtamtlicheTitelXmlFehlt', gesetz: a.gesetz };
    case 'zeile':
      return {
        art: 'markierung',
        gesetz: a.gesetz,
        schluessel: a.eintrag.schluessel,
      };
  }
}

/** Löschauftrag zur Auswahl: eine Konfliktzeile wird nur gelöscht, solange genau
 *  dieser Konflikt (Zeile und Konfliktart) an der aktuell geprüften Markierung besteht. */
export function zuLoeschauftrag(a: Auswahl): Loeschauftrag {
  if (a.art !== 'zeile') return { art: a.art, gesetz: a.gesetz };
  return {
    art: 'markierung',
    gesetz: a.gesetz,
    schluessel: a.eintrag.schluessel,
    konfliktzeile: { schluessel: a.zeile.schluessel, zeilenart: a.zeile.zeilenart },
  };
}

export function auswahlSchluessel(a: Auswahl): string {
  if (a.art === 'datensatz') return `datensatz:${gesetzesreferenzSchluessel(a.gesetz)}`;
  if (a.art === 'nichtamtlicheTitelXmlFehlt')
    return `nichtamtlicheTitelXmlFehlt:${gesetzesreferenzSchluessel(a.gesetz)}`;
  return `zeile:${gesetzesreferenzSchluessel(a.gesetz)}:${a.zeile.schluessel}`;
}

type Auswahlidentitaet =
  | Exclude<Auswahl, { art: 'zeile' }>
  | {
      art: 'zeile';
      gesetz: Gesetzesreferenz;
      eintrag: Pick<AnzeigeKonfliktEintrag, 'schluessel'>;
      zeile: Zeilenordnung;
    };

export function identitaetDerAuswahl(a: Auswahl): Auswahlidentitaet {
  if (a.art !== 'zeile') return a;
  const { schluessel, zeilenart, zielgesetz } = a.zeile;
  return {
    art: a.art,
    gesetz: a.gesetz,
    eintrag: { schluessel: a.eintrag.schluessel },
    zeile: { schluessel, zeilenart, zielgesetz },
  };
}

// Erneuert die Auswahl; verschwundene Zeilen werden nur innerhalb derselben Markierung ersetzt.
export function aktualisiereAuswahl(
  a: Auswahlidentitaet,
  gesetze: AnzeigeGesetzKonflikte[],
): Auswahl | null {
  const gesetz = gesetze.find((g) => istGleichesGesetz(g.gesetz, a.gesetz));
  if (!gesetz) return null;
  if (a.art === 'datensatz') return gesetz.fehlendesGesetz ? a : null;
  if (a.art === 'nichtamtlicheTitelXmlFehlt') return gesetz.nichtamtlicheTitelXmlFehlt ? a : null;
  const eintrag = gesetz.eintraege.find((e) => e.schluessel === a.eintrag.schluessel);
  if (!eintrag) return null;
  const zeilen = zeilenVonEintrag(eintrag);
  const treffer =
    zeilen.find((z) => z.schluessel === a.zeile.schluessel) ??
    zeilen.find((z) => vergleicheZeilen(z, a.zeile) > 0) ??
    zeilen.at(-1);
  return treffer ? { art: 'zeile', gesetz: a.gesetz, eintrag, zeile: treffer } : null;
}

/** Anlass einer Detailprüfung: Auswahl und deren gespeicherter Befund. Ändert sich
 *  nur bei Auswahlwechsel oder tatsächlich geändertem gespeichertem Befund. */
export function detailAnlass(a: Auswahl, gesetze: readonly AnzeigeGesetzKonflikte[]): string {
  const gesetz = gesetze.find((g) => istGleichesGesetz(g.gesetz, a.gesetz));
  const gespeichert =
    a.art === 'zeile'
      ? gesetz?.eintraege.find((e) => e.schluessel === a.eintrag.schluessel)
      : gesetz && [!!gesetz.fehlendesGesetz, !!gesetz.nichtamtlicheTitelXmlFehlt];
  return JSON.stringify([auswahlSchluessel(a), gespeichert ?? null]);
}

/** Die bestätigte Zeile der Auswahl im Detailergebnis; null, wenn sie entfallen ist. */
export function bestaetigteZeile(a: Auswahl, detail: KonfliktDetailErgebnis): KonfliktZeile | null {
  if (a.art !== 'zeile' || detail.art !== 'markierung' || !detail.eintrag) return null;
  return zeilenVonEintrag(detail.eintrag).find((z) => z.schluessel === a.zeile.schluessel) ?? null;
}

/** Bestätigt das Detailergebnis den ausgewählten Konflikt? */
export function istAuswahlBestaetigt(a: Auswahl, detail: KonfliktDetailErgebnis | null): boolean {
  if (!detail) return false;
  if (detail.art === 'markierung') return bestaetigteZeile(a, detail) !== null;
  return detail.art === a.art && detail.besteht;
}

/** Ergänzt die nur bei Detailprüfung ermittelten Angaben in der Darstellung des Gesetzes. */
export function ergaenzeKonfliktDetail(
  g: AnzeigeGesetzKonflikte,
  detail: KonfliktDetailErgebnis | null,
): AnzeigeGesetzKonflikte {
  if (detail?.art !== 'markierung' || !istGleichesGesetz(g.gesetz, detail.gesetz)) return g;
  const grund = detail.eintrag?.nichtamtlicherTitelGrund;
  if (!grund) return g;
  return {
    ...g,
    eintraege: g.eintraege.map((e) =>
      e.schluessel === detail.schluessel ? { ...e, nichtamtlicherTitelGrund: grund } : e,
    ),
  };
}
// ---------------------------------------------------------------------------
// Gruppierte Darstellung des Internet-Import-Berichts (Sammel-Import über
// "Fehlende Rechtstexte aus dem Internet importieren", siehe
// importFehlenderNormen() in konfliktaktionen.ts)
// ---------------------------------------------------------------------------

/** "A" | "A und B" | "A, B und C" – analog zum bauKlausel()-Muster in
 *  dateiImport.ts, hier aber unabhängig davon neu implementiert (siehe
 *  Absprache: eigene, kleinere Dimension – Ergebnisart statt Datei-Kategorie
 *  – eine gemeinsame Nutzung hätte beide Callsites unnötig verrenkt). */
function undListe(namen: string[]): string {
  if (namen.length === 0) return '';
  // namen[0] beweisbar sicher durch die length === 1-Prüfung direkt davor.
  if (namen.length === 1) return namen[0]!;
  return `${namen.slice(0, -1).join(', ')} und ${namen[namen.length - 1]}`;
}

/**
 * Fasst einen Import-Bericht zu wenigen zusammenfassenden Zeilen zusammen,
 * statt jedes Gesetz einzeln aufzulisten (siehe Absprache):
 * - Erfolgreiche Importe: eine Zeile ("✓ HGB (und GG) importiert").
 * - 'nichtImIndex': eine Zeile ("HGB und GG wurden nicht im Importindex
 *   gefunden.").
 * - 'keineVerbindung': eine Zeile je unterschiedlicher Meldung, damit die
 *   betroffenen Quellen sichtbar bleiben, ohne Wiederholung pro Gesetz.
 * - 'sonstiger': bewusst NICHT gruppiert, jede Zeile einzeln mit ihrem
 *   konkreten Text, da diese Fehler inhaltlich unterschiedlich und für sich
 *   aussagekräftig sind (z.B. ZIP-Entpacken fehlgeschlagen, XML nicht
 *   lesbar).
 */
export function formatiereInternetImportBericht(eintraege: ImportBerichtEintrag[]): string[] {
  const zeilen: string[] = [];

  const erfolgreiche = eintraege.filter((e) => e.erfolg).map((e) => e.gesetz.kurztitel);
  if (erfolgreiche.length > 0) {
    zeilen.push(`✓ ${undListe(erfolgreiche)} importiert.`);
  }

  const nichtImIndex = eintraege
    .filter((e) => e.kategorie === 'nichtImIndex')
    .map((e) => e.gesetz.kurztitel);
  if (nichtImIndex.length > 0) {
    const verb = nichtImIndex.length === 1 ? 'wurde' : 'wurden';
    zeilen.push(`${undListe(nichtImIndex)} ${verb} nicht im Importindex gefunden.`);
  }

  const verbindungsMeldungen = new Set(
    eintraege
      .filter((e) => e.kategorie === 'keineVerbindung')
      .map((e) => e.fehler || FEHLERTEXT_KEINE_VERBINDUNG),
  );
  zeilen.push(...verbindungsMeldungen);

  for (const e of eintraege) {
    if (e.kategorie === 'sonstiger' && e.fehler) {
      zeilen.push(`✗ ${e.gesetz.kurztitel}: ${e.fehler}`);
    }
  }

  return zeilen;
}
