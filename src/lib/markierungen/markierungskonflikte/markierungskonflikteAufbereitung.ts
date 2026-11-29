// Reine Aufbereitung von Markierungskonflikten aus bereits geladenen Quellen:
// Vorschau (Übersichtszeilen) und ausschließlich bei Detailprüfung benötigte Angaben.
// Kein Datei- oder AppData-Zugriff.

import type { Textpfad } from '@/lib/domain/textpfad/textpfad.index';
import type {
  EigenerKonflikt,
  ZielKonflikt,
  ZielnormBefund,
} from '@/lib/markierungen/intern/markierungskonfliktpruefung/markierungskonfliktpruefung.index';
import type { MarkierungsEintrag } from '@/lib/markierungen/intern/markierungstypen/markierungstypen.index';
import {
  berechneZielKonflikte,
  bestimmeAusgangsvorschau,
  loeseAusgangsstelleAuf,
} from '@/lib/markierungen/intern/markierungskonfliktpruefung/markierungskonfliktpruefung.index';
import { normAmtlicherTitel } from '@/lib/domain/gesetz/darstellung/gesetzDarstellungAuswertung';
import {
  gesetzesreferenzSchluessel,
  istGleichesGesetz,
} from '@/lib/domain/gesetz/gesetzesreferenz';
import type { GesetzDarstellung } from '@/lib/domain/gesetz/gesetzTypes';
import type {
  GeparsterKonfliktEintrag,
  GespeicherteGesetzKonflikte,
} from '@/lib/markierungen/intern/markierungs-xml/markierungs-xml.index';
import type { Ausgangsstelle } from '@/lib/domain/app/ausgangsstelle';
import type { AnzeigeGesetzKonflikte } from './markierungskonflikteAnzeige';

/** Zielkonflikt mit vollen Bezeichnungen der betroffenen Zielnormen.
 * Ohne verlässliche Quelle bleibt die Liste leer. Die Oberfläche gruppiert
 * die Bezeichnungen auch bei fehlendem Zielgesetz allein aus diesen Angaben. */
interface AnzeigeZielKonflikt extends ZielKonflikt {
  bezeichnungenAnzeige: {
    bezeichnung: string;
    befund?: Exclude<ZielnormBefund, 'passt'>;
  }[];
}

/** Vorschau EINER konfliktbehafteten Markierung: alles, was die Übersicht
 *  (Zeilen, Symbole, Reihenfolge, Tooltips vor Auswahl) benötigt. Entspricht
 *  dem vereinbarten Umfang des gespeicherten Prüfstands. */
export interface KonfliktVorschau {
  /** Ursprüngliche Ausgangsstelle wie im Markierungs-XML gespeichert (Identität
   *  und Navigation), NICHT zur Anzeige. */
  ausgangsstelle: Ausgangsstelle;
  /** Lesbarer Anzeigename: präfigierte Norm oder Überschriftentitel; nie Gliederungskennzahl. */
  bezeichnungAnzeige: string;
  markierungstyp: MarkierungsEintrag['typ'];
  bezugstext?: string;
  eigenerKonflikt?: EigenerKonflikt;
  /** true = mehr als ein Auflösungstreffer der Ausgangsstelle. */
  ausgangsstelleMehrdeutig?: true;
  bereich?: 'amtlicherTitel' | 'nichtamtlicherTitel' | 'bezeichnung';
  textpfad?: Textpfad;
  verweistext?: string;
  /** Zielkonflikte, je Zielgesetz und gespeichertem Typ höchstens ein Eintrag. */
  zielKonflikte: AnzeigeZielKonflikt[];
  /** identitaetsSchluessel() der zugrundeliegenden Markierung; volle Markierung
   *  wird erst bei Aktionsausführung nachgeladen. */
  schluessel: string;
}

/** Ausschließlich bei Detailprüfung benötigte Angaben; nicht Teil der Vorschau. */
export interface KonfliktDetail {
  /** Fachlicher Grund für einen nicht mehr angezeigten nichtamtlichen Titel. */
  nichtamtlicherTitelGrund?: 'normWeggefallen' | 'normHatAmtlichenTitel' | 'normNichtImGesetz';
}

/** Vorschau, bei erfolgter Detailprüfung ergänzt um deren Angaben. */
export type AnzeigeKonfliktEintrag = KonfliktVorschau & KonfliktDetail;

/** Ersatzbezeichnung ohne eindeutig auflösbare Ausgangsstelle. */
function gespeicherterAnzeigename(stelle: Ausgangsstelle): string {
  return stelle.typ === 'ueberschrift' ? 'Überschrift' : stelle.bezeichnung;
}

/** Vorschau einer Markierung aus Live-Markierung und geladenen Gesetzesdarstellungen.
 *  `gesetz` ist das Ausgangsgesetz, sofern vorhanden. */
export function baueKonfliktVorschau(
  e: GeparsterKonfliktEintrag,
  live: MarkierungsEintrag,
  gesetz: GesetzDarstellung | undefined,
  alleGesetze: GesetzDarstellung[],
): KonfliktVorschau {
  const ausgang = gesetz ? bestimmeAusgangsvorschau(gesetz, live.ausgangsstelle) : {};
  const bezeichnungAnzeige =
    ausgang.ausgangsstelleAktuell ?? gespeicherterAnzeigename(live.ausgangsstelle);
  // Der gespeicherte Konflikttyp bleibt maßgeblich; die betroffenen Zielnormen
  // werden je Zielgesetz eingeschränkt neu berechnet.
  const zielKonflikte: AnzeigeZielKonflikt[] = e.zielKonflikte.map((z) => {
    const zielkonflikt = { gesetz: z.gesetz, typ: z.typ };
    if (!gesetz) return { ...zielkonflikt, bezeichnungenAnzeige: [] };
    const frisch = berechneZielKonflikte(
      live,
      gesetz,
      alleGesetze,
      new Set([gesetzesreferenzSchluessel(z.gesetz)]),
    );
    return {
      ...zielkonflikt,
      bezeichnungenAnzeige:
        frisch.find((f) => istGleichesGesetz(f.gesetz, z.gesetz) && f.typ === z.typ)
          ?.bezeichnungen ?? [],
    };
  });
  return {
    ausgangsstelle: live.ausgangsstelle,
    bezeichnungAnzeige,
    ...(ausgang.ausgangsstelleMehrdeutig ? { ausgangsstelleMehrdeutig: true as const } : {}),
    markierungstyp: live.typ,
    bezugstext: live.bezug.bezugstext,
    eigenerKonflikt: e.eigenerKonflikt || undefined,
    bereich: live.bezug.textstelle?.pfad.bereich,
    textpfad: live.bezug.textstelle?.pfad,
    verweistext: live.verweisinhalt?.verweistext,
    zielKonflikte,
    schluessel: e.schluessel,
  };
}

/** Detailangaben einer Markierung aus Live-Markierung und geladenem Ausgangsgesetz. */
export function baueKonfliktDetail(
  live: MarkierungsEintrag,
  gesetz: GesetzDarstellung | undefined,
): KonfliktDetail {
  return { nichtamtlicherTitelGrund: titelGrund(live, gesetz) };
}

function titelGrund(
  live: MarkierungsEintrag,
  gesetz: GesetzDarstellung | undefined,
): KonfliktDetail['nichtamtlicherTitelGrund'] {
  if (live.bezug.textstelle?.pfad.bereich !== 'nichtamtlicherTitel') return undefined;
  const { element, anzahlTreffer } = gesetz
    ? loeseAusgangsstelleAuf(gesetz, live.ausgangsstelle)
    : { element: undefined, anzahlTreffer: 0 };
  if (anzahlTreffer > 1) return undefined;
  if (!element) return 'normNichtImGesetz';
  if (!('absaetze' in element)) return undefined;
  if (element.status === 'weggefallen') return 'normWeggefallen';
  if (normAmtlicherTitel(element) !== undefined) return 'normHatAmtlichenTitel';
  return undefined;
}

/**
 * Vorschau und Detailangaben EINER Markierung aus bereits geladenen Quellen.
 * Gibt undefined zurück, wenn die Markierung nicht mehr live existiert
 * (best-effort, falls sich zwischen Verifikation und Lesen etwas geändert hat).
 */
export function baueAnzeigeEintrag(
  e: GeparsterKonfliktEintrag,
  liveNachSchluessel: Map<string, MarkierungsEintrag>,
  gesetz: GesetzDarstellung | undefined,
  alleGesetze: GesetzDarstellung[],
): AnzeigeKonfliktEintrag | undefined {
  const live = liveNachSchluessel.get(e.schluessel);
  if (!live) return undefined;
  return {
    ...baueKonfliktVorschau(e, live, gesetz, alleGesetze),
    ...baueKonfliktDetail(live, gesetz),
  };
}

/** Vollständige Vorschau eines gespeicherten Gesetzesblocks des Prüfstands,
 * ohne Quellenzugriff. Detailangaben (KonfliktDetail) bleiben leer. */
export function baueGespeichertenAnzeigeBlock(
  gespeichert: GespeicherteGesetzKonflikte,
): AnzeigeGesetzKonflikte {
  return {
    gesetz: gespeichert.gesetz,
    fehlendesGesetz: gespeichert.fehlendesGesetz || undefined,
    nichtamtlicheTitelXmlFehlt: gespeichert.nichtamtlicheTitelXmlFehlt || undefined,
    eintraege: gespeichert.eintraege.map(baueGespeicherteVorschau),
  };
}

function baueGespeicherteVorschau(e: GeparsterKonfliktEintrag): KonfliktVorschau {
  return {
    ausgangsstelle: e.ausgangsstelle,
    bezeichnungAnzeige: e.ausgangsstelleAktuell ?? gespeicherterAnzeigename(e.ausgangsstelle),
    ...(e.ausgangsstelleMehrdeutig ? { ausgangsstelleMehrdeutig: true as const } : {}),
    markierungstyp: e.markierungstyp,
    bezugstext: e.bezugstext,
    eigenerKonflikt: e.eigenerKonflikt || undefined,
    bereich: e.textstelle?.pfad.bereich,
    textpfad: e.textstelle?.pfad,
    verweistext: e.verweistext,
    zielKonflikte: e.zielKonflikte.map((z) => ({
      gesetz: z.gesetz,
      typ: z.typ,
      bezeichnungenAnzeige: z.bezeichnungen,
    })),
    schluessel: e.schluessel,
  };
}
