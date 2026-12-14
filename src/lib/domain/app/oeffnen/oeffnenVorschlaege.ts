// oeffnenVorschlaege.ts
// Gemeinsamer Vorschlagsvertrag der Öffnen-Oberflächen: zuerst installierte Treffer und
// Indexbedarf, danach die Zusammenführung mit dem bereitgestellten Importindex.
import { kurztitelVergleichsform } from '@/lib/domain/gesetz/kurztitelVergleich';
import type { GesetzDarstellung } from '@/lib/domain/gesetz/gesetzTypes';
import type { Suchverzeichniseintrag } from './suchbestand/suchverzeichnis';
import {
  holeInstalliertVorbereitung,
  type VorbereitetesGesetz,
} from './suchbestand/oeffnenInstallierte';
import type { Anzeigezeitpunkte } from './oeffnenAnzeige';
import { priorisiereGesetze } from './oeffnenTitel';
import { parseSuchanfrage, type Suchanfrage } from './oeffnenAnfrage';
import { RANGLISTENREFERENZEN } from './gesetzesrangliste';
import {
  holeImportindexVorbereitung,
  type ImportindexEintraege,
  type ImportindexKandidat,
} from './suchbestand/oeffnenVorberechnung';
import {
  berechneSuchtreffer,
  brauchtIndexFuerAnfrage,
  MAX_TREFFER,
  leereInstallierteTreffer,
  type SucheTreffer,
} from './oeffnen';

/** Zwischenresultat ohne Importindex; wiederverwendbar, solange Anfrage und Bestand gleich sind. */
export interface VorlaeufigeVorschlaege {
  /** Bereits zerlegte Eingabe für die gemeinsame Suche und ihre Aufrufer. */
  readonly anfrage: Suchanfrage;
  /** Installierte Treffer; ohne Indexbedarf bereits die endgültige Trefferliste. */
  readonly installierteTreffer: readonly SucheTreffer[];
  /** Ob für die endgültige Trefferliste der Importindex erforderlich ist. */
  readonly brauchtImportindex: boolean;
}

type Anfrageart = 'leer' | 'reine-norm' | 'allgemein';
interface Intern {
  art: Anfrageart;
  ranglistenangebote: (index: ImportindexEintraege, eu: boolean, anzahl: number) => SucheTreffer[];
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
  const anfrage = parseSuchanfrage(suchtext);
  const indexpruefung = brauchtIndexFuerAnfrage(anfrage);
  const art = anfrageart(anfrage, indexpruefung);
  const vorbereitung = holeInstalliertVorbereitung(eintraege);
  const suche = (index: ImportindexEintraege | null, eu: boolean) =>
    berechneSuchtreffer(
      anfrage,
      eintraege,
      aktivesGesetz,
      index,
      eu,
      anzeigezeitpunkte,
      aktivesElementId,
    );
  let installierteTreffer: SucheTreffer[] | undefined;
  const holeInstallierteTreffer = () =>
    (installierteTreffer ??=
      art === 'leer'
        ? leereInstallierteTreffer(vorbereitung.gesetze, anzeigezeitpunkte, true)
        : suche(null, false));
  const brauchtImportindex =
    art === 'leer'
      ? holeInstallierteTreffer().length < MAX_TREFFER
      : art === 'reine-norm'
        ? holeInstallierteTreffer().length === 0
        : indexpruefung;
  const ergebnis: VorlaeufigeVorschlaege = {
    anfrage,
    brauchtImportindex,
    get installierteTreffer() {
      return holeInstallierteTreffer();
    },
  };
  intern.set(ergebnis, {
    art,
    ranglistenangebote: (index, eu, anzahl) =>
      ranglistenImportangebote(
        anfrage.suchtext ?? '',
        vorbereitung.nachReferenz,
        index,
        eu,
        anzahl,
        anzeigezeitpunkte,
      ),
    neuberechnung: suche,
  });
  return ergebnis;
}

export function vervollstaendigeVorschlaege(
  vorlaeufig: VorlaeufigeVorschlaege,
  importindexEintraege: ImportindexEintraege | null,
  euDurchfuehrungsaktSuche = false,
): SucheTreffer[] {
  const daten = intern.get(vorlaeufig);
  if (!daten) throw new Error('Vorläufige Vorschläge stammen nicht aus dem Modul oeffnen.');
  if (!vorlaeufig.brauchtImportindex || !importindexEintraege)
    return [...vorlaeufig.installierteTreffer];
  // Bei vorhandenem Index kann die längste Namensauflösung anders ausfallen.
  if (daten.art === 'allgemein')
    return daten.neuberechnung(importindexEintraege, euDurchfuehrungsaktSuche);
  const { installierteTreffer } = vorlaeufig;
  const angebote = daten.ranglistenangebote(
    importindexEintraege,
    euDurchfuehrungsaktSuche,
    MAX_TREFFER - installierteTreffer.length,
  );
  return [...installierteTreffer, ...angebote];
}

/** Leer: weder Norm- noch Gesetzeseingabe; „§“ allein (auch mit Leerzeichen) gilt als leer.
 * Reine Norm: Normeingabe ohne Gesetzeseingabe und ohne möglichen Zahlentitel. Alles andere
 * geht in die gemeinsame Trefferberechnung. */
function anfrageart(anfrage: Suchanfrage, indexpruefung: boolean): Anfrageart {
  if (!anfrage.suchtext || anfrage.suchtext === '§') return 'leer';
  const norm =
    anfrage.normNummer !== null ||
    anfrage.artikelNummer !== null ||
    anfrage.erwaegungsgrundNummer !== null;
  return !indexpruefung && !anfrage.gesetzQuery && norm ? 'reine-norm' : 'allgemein';
}

/** Importangebote aus der Gesetzesrangliste ohne lesbare installierte Repräsentation, direkt
 * über die Referenz; Sichtbarkeit wie in der bisherigen Suche (Durchführungsaktfilter). */
function ranglistenImportangebote(
  suchtext: string,
  lesbareReferenzen: ReadonlyMap<string, readonly VorbereitetesGesetz[]>,
  index: ImportindexEintraege,
  euDurchfuehrungsaktSuche: boolean,
  anzahl: number,
  anzeigezeitpunkte?: Anzeigezeitpunkte,
): SucheTreffer[] {
  if (anzahl <= 0) return [];
  const q = kurztitelVergleichsform(suchtext);
  const vorbereitung = holeImportindexVorbereitung(index);
  const angebote: ImportindexKandidat[] = [];
  for (const referenz of RANGLISTENREFERENZEN) {
    if (lesbareReferenzen.has(referenz)) continue;
    const k = vorbereitung
      .map((v) => v.nachReferenz.get(referenz))
      .find((k) => k && (euDurchfuehrungsaktSuche || !k.durchfuehrungsakt || k.titel.kurz === q));
    if (k) angebote.push(k);
    if (!anzeigezeitpunkte?.size && angebote.length >= anzahl) break;
  }
  const reihenfolge = anzeigezeitpunkte?.size
    ? priorisiereGesetze(angebote, anzeigezeitpunkte)
    : angebote;
  return reihenfolge
    .slice(0, anzahl)
    .map(({ eintrag, quelle }) => ({ art: 'index', eintrag, quelle }));
}
