// oeffnenVorschlaege.ts
// Gemeinsamer Vorschlagsvertrag der Öffnen-Oberflächen: zuerst installierte Treffer und
// Indexbedarf, danach die Zusammenführung mit dem bereitgestellten Importindex.
import { kurztitelVergleichsform } from '@/lib/domain/gesetz/kurztitelVergleich';
import { IMPORTINDEX_KATEGORIEN } from '@/lib/domain/gesetz/normgeber';
import { gesetzesreferenzSchluessel } from '@/lib/domain/gesetz/gesetzesreferenz';
import type { GesetzDarstellung } from '@/lib/domain/gesetz/gesetzTypes';
import type {
  Suchverzeichniseintrag,
  LesbarerSuchverzeichniseintrag,
} from './suchbestand/suchverzeichnis';
import { sortiereNachAnzeige, type Anzeigezeitpunkte } from './oeffnenAnzeige';
import { parseSuchanfrage } from './oeffnenAnfrage';
import { RANGLISTENREFERENZEN, gesetzesrang } from './gesetzesrangliste';
import { bereiteImportindexVor } from './suchbestand/oeffnenVorberechnung';
import {
  berechneSuchtreffer,
  brauchtImportindexPruefung,
  MAX_TREFFER,
  type ImportindexEintraege,
  type SucheTreffer,
} from './oeffnen';

/** Zwischenresultat ohne Importindex; wiederverwendbar, solange Anfrage und Bestand gleich sind. */
export interface VorlaeufigeVorschlaege {
  /** Installierte Treffer; ohne Indexbedarf bereits die endgültige Trefferliste. */
  readonly installierteTreffer: readonly SucheTreffer[];
  /** Ob für die endgültige Trefferliste der Importindex erforderlich ist. */
  readonly brauchtImportindex: boolean;
}

type Anfrageart = 'leer' | 'reine-norm' | 'allgemein';
interface Intern {
  art: Anfrageart;
  suchtext: string;
  lesbareReferenzen: ReadonlySet<string>;
  neuberechnung: (index: ImportindexEintraege, eu: boolean) => SucheTreffer[];
}
const intern = new WeakMap<VorlaeufigeVorschlaege, Intern>();

export function berechneVorlaeufigeVorschlaege(
  suchtext: string,
  eintraege: readonly Suchverzeichniseintrag[],
  aktivesGesetz: GesetzDarstellung | null,
  anzeigezeitpunkte?: Anzeigezeitpunkte,
  aktivesElementId?: string | null,
): VorlaeufigeVorschlaege {
  const lesbar = eintraege.filter(
    (e): e is LesbarerSuchverzeichniseintrag => e.status === 'in-ordnung',
  );
  const suche = (index: ImportindexEintraege | null, eu: boolean) =>
    berechneSuchtreffer(
      suchtext,
      eintraege,
      aktivesGesetz,
      index,
      eu,
      anzeigezeitpunkte,
      aktivesElementId,
      'vorschlag',
    );
  const art = anfrageart(suchtext);
  const installierteTreffer =
    art === 'leer' ? leereVorschlaege(lesbar, anzeigezeitpunkte) : suche(null, false);
  const brauchtImportindex =
    art === 'leer'
      ? installierteTreffer.length < MAX_TREFFER
      : art === 'reine-norm'
        ? installierteTreffer.length === 0
        : brauchtImportindexPruefung(suchtext);
  const ergebnis: VorlaeufigeVorschlaege = { installierteTreffer, brauchtImportindex };
  intern.set(ergebnis, {
    art,
    suchtext,
    lesbareReferenzen: new Set(lesbar.map(gesetzesreferenzSchluessel)),
    neuberechnung: suche,
  });
  return ergebnis;
}

export function vervollstaendigeVorschlaege(
  vorlaeufig: VorlaeufigeVorschlaege,
  importindexEintraege: ImportindexEintraege | null,
  euDurchfuehrungsaktSuche = false,
): SucheTreffer[] {
  const { installierteTreffer, brauchtImportindex } = vorlaeufig;
  const daten = intern.get(vorlaeufig);
  if (!daten) throw new Error('Vorläufige Vorschläge stammen nicht aus dem Modul oeffnen.');
  if (!brauchtImportindex || !importindexEintraege) return [...installierteTreffer];
  // Gesetzeseingaben und Zahlentitel hängen von der indexabhängigen Namensauflösung ab.
  if (daten.art === 'allgemein')
    return daten.neuberechnung(importindexEintraege, euDurchfuehrungsaktSuche);
  const angebote = ranglistenImportangebote(
    daten,
    importindexEintraege,
    euDurchfuehrungsaktSuche,
    MAX_TREFFER - installierteTreffer.length,
  );
  return [...installierteTreffer, ...angebote];
}

/** Leer: weder Norm- noch Gesetzeseingabe; „§“ allein (auch mit Leerzeichen) gilt als leer.
 * Reine Norm: Normeingabe ohne Gesetzeseingabe und ohne möglichen Zahlentitel. Alles andere
 * folgt der bisherigen Suche im Vorschlagsmodus. */
function anfrageart(suchtext: string): Anfrageart {
  const eingabe = kurztitelVergleichsform(suchtext).trim();
  if (!eingabe || eingabe === '§') return 'leer';
  if (brauchtImportindexPruefung(suchtext)) return 'allgemein';
  const a = parseSuchanfrage(suchtext);
  const norm =
    a.normNummer !== null || a.artikelNummer !== null || a.erwaegungsgrundNummer !== null;
  return !a.gesetzQuery && norm ? 'reine-norm' : 'allgemein';
}

/** Zuletzt angezeigte lesbare Gesetze (neueste zuerst), danach weitere aus der
 * Gesetzesrangliste in Rangfolge. */
function leereVorschlaege(
  lesbar: LesbarerSuchverzeichniseintrag[],
  zeitpunkte?: Anzeigezeitpunkte,
): SucheTreffer[] {
  const angezeigt = (g: LesbarerSuchverzeichniseintrag) =>
    (zeitpunkte?.get(gesetzesreferenzSchluessel(g)) ?? 0) > 0;
  const historie = sortiereNachAnzeige(lesbar.filter(angezeigt), zeitpunkte);
  const inRangliste = lesbar
    .filter((g) => !angezeigt(g) && gesetzesrang(g) < RANGLISTENREFERENZEN.length)
    .sort((a, b) => gesetzesrang(a) - gesetzesrang(b));
  const gesehen = new Set<string>();
  const treffer: SucheTreffer[] = [];
  for (const g of [...historie, ...inRangliste]) {
    const schluessel = gesetzesreferenzSchluessel(g);
    if (gesehen.has(schluessel)) continue;
    gesehen.add(schluessel);
    treffer.push({
      art: 'installiert',
      gesetzesreferenz: { kurztitel: g.kurztitel, normgeber: g.normgeber },
      langtitel: g.langtitel,
    });
    if (treffer.length >= MAX_TREFFER) break;
  }
  return treffer;
}

/** Importangebote aus der Gesetzesrangliste ohne lesbare installierte Repräsentation, direkt
 * über die Referenz; Sichtbarkeit wie in der bisherigen Suche (Durchführungsaktfilter). */
function ranglistenImportangebote(
  daten: Intern,
  index: ImportindexEintraege,
  euDurchfuehrungsaktSuche: boolean,
  anzahl: number,
): SucheTreffer[] {
  if (anzahl <= 0) return [];
  const q = kurztitelVergleichsform(daten.suchtext).trim();
  const vorbereitung = IMPORTINDEX_KATEGORIEN.map((quelle) =>
    bereiteImportindexVor(index[quelle], quelle),
  );
  const angebote: SucheTreffer[] = [];
  for (const referenz of RANGLISTENREFERENZEN) {
    if (daten.lesbareReferenzen.has(referenz)) continue;
    const k = vorbereitung
      .map((v) => v.nachReferenz.get(referenz))
      .find((k) => k && (euDurchfuehrungsaktSuche || !k.durchfuehrungsakt || k.titel.kurz === q));
    if (k) angebote.push({ art: 'index', eintrag: k.eintrag, quelle: k.quelle });
    if (angebote.length >= anzahl) break;
  }
  return angebote;
}
