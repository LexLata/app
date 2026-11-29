// Konfliktaktionen: loeschen; nutzt gemeinsame Helfer ohne eigenen Zustand.
import type { AktionsMeldungEmpfaenger } from '@/lib/domain/app/aktionsMeldung';
import type { Gesetzesreferenz } from '@/lib/domain/gesetz/gesetzTypes';
import { gesetzesreferenzSchluessel } from '@/lib/domain/gesetz/gesetzesreferenz';
import {
  loescheEintraegeMitKonfliktquellen,
  loescheMarkierungsDateiOhneGesetz,
} from '@/lib/markierungen/intern/markierungsspeicher/markierungsspeicher.index';
import type {
  GesperrteGesetzquelle,
  Loeschentscheidung,
} from '@/lib/markierungen/intern/markierungsspeicher/markierungsspeicher.index';
import type { MarkierungsEintrag } from '@/lib/markierungen/intern/markierungstypen/markierungstypen.index';
import {
  pruefeKonfliktDetail,
  type MarkierungsAuswahl,
} from '@/lib/markierungen/markierungskonflikte/markierungskonflikteDetail';
import {
  identitaetsSchluessel,
  pruefeMarkierung,
} from '@/lib/markierungen/intern/markierungskonfliktpruefung/markierungskonfliktpruefung.index';
import type { AnzeigeGesetzKonflikte } from '@/lib/markierungen/markierungskonflikte/markierungskonflikteAnzeige';
import {
  baueAnzeigeEintrag,
  type AnzeigeKonfliktEintrag,
} from '@/lib/markierungen/markierungskonflikte/markierungskonflikteAufbereitung';
import { gesetzquellenDerMarkierungen } from '@/lib/markierungen/markierungskonflikte/konfliktspeicher/markierungskonflikteQuellen';
import {
  bewerteEinzelmarkierung,
  pruefeEineMarkierungSelektiv,
} from '@/lib/markierungen/markierungskonflikte/konfliktspeicher/markierungskonflikteSpeicher.selektiv';
import { pruefeAlleMarkierungen } from '@/lib/markierungen/markierungskonflikte/konfliktspeicher/markierungskonflikteSpeicher.pruefsteuerung';
import { meldePersistenzBefund } from '@/lib/persistenz/kern/kern.index';
import {
  bestehtKonfliktzeile,
  type Zeilenvoraussetzung,
} from '@/lib/markierungen/markierungskonflikte/markierungskonflikteZeilen';

import {
  meldeNachpruefungsfehler,
  pruefeNachLoeschung,
  synceMarkierungsAenderung,
} from './konfliktaktionen';
// ---------------------------------------------------------------------------
// Aktionen für EINE MARKIERUNG (alle Typen)
// ---------------------------------------------------------------------------

/** Konfliktvoraussetzung einer Einzellöschung: besteht an der aktuell
 * geprüften Markierung (vollständige Vorschau) noch der gemeinte Konflikt? Bei
 * ausgewählter Markierung der konkret ausgewählte Konflikt. */
export type Konfliktvoraussetzung = (eintrag: AnzeigeKonfliktEintrag) => boolean;

/** Tatsächliches Ergebnis einer geschützten Einzellöschung. */
export type EinzelloeschErgebnis =
  | { status: 'geloescht'; nachgelagerterFehler?: unknown }
  | {
      status: 'nichtGeloescht';
      grund: 'markierungFehlt' | 'identitaetMehrdeutig' | 'gesetzFehlt' | 'konfliktEntfallen';
    }
  | { status: 'fehlgeschlagen'; fehler: unknown };

type Nichtloeschgrund = Extract<EinzelloeschErgebnis, { status: 'nichtGeloescht' }>['grund'];

/**
 * Löscht genau die Markierung `schluessel`, wenn sie eindeutig vorhanden ist und
 * die gemeinsame Einzelmarkierungsprüfung unter den Quellsperren (Markierungsbestand,
 * Ausgangs- und Zielgesetze samt nichtamtlicher Titeldateien) die
 * `voraussetzung` bestätigt. Prüfung und Löschung bilden einen geschützten Schritt;
 * Quellenfehler verhindern die Löschung. Bleibt die Markierung erhalten, wird ihr
 * Befund im Prüfstand gezielt berichtigt (keine globale Verifikation).
 */
export async function loescheEinzelmarkierung(
  gesetz: Gesetzesreferenz,
  schluessel: string,
  voraussetzung: Konfliktvoraussetzung,
  meldungEmpfangen?: AktionsMeldungEmpfaenger,
): Promise<EinzelloeschErgebnis> {
  const nicht = (grund: Nichtloeschgrund) => ({ loeschen: new Set<string>(), ergebnis: grund });
  const geschrieben = await loescheEintraegeMitKonfliktquellen<Nichtloeschgrund | 'geloescht'>(
    gesetz,
    (alle) =>
      gesetzquellenDerMarkierungen(
        gesetz,
        alle.filter((e) => identitaetsSchluessel(e) === schluessel),
      ),
    (alle, quellen) => {
      const treffer = alle.filter((e) => identitaetsSchluessel(e) === schluessel);
      const markierung = treffer[0];
      if (!markierung) return nicht('markierungFehlt');
      if (treffer.length > 1) return nicht('identitaetMehrdeutig');
      const alleGesetze = [...quellen.values()]
        .flatMap((q) => (q.gesetz ? [q.gesetz] : []))
        .sort((a, b) => a.kurztitel.localeCompare(b.kurztitel, 'de'));
      const eigenerSchluessel = gesetzesreferenzSchluessel(gesetz);
      const { eigenesGesetz, nachher } = bewerteEinzelmarkierung(
        undefined,
        gesetz,
        schluessel,
        [...alle],
        alleGesetze,
        new Set(
          quellen.get(eigenerSchluessel)?.nichtamtlicheTitelVorhanden ? [eigenerSchluessel] : [],
        ),
      );
      if (!eigenesGesetz) return nicht('gesetzFehlt');
      const befund = nachher?.eintraege.find((e) => e.schluessel === schluessel);
      const eintrag =
        befund &&
        baueAnzeigeEintrag(befund, new Map([[schluessel, markierung]]), eigenesGesetz, alleGesetze);
      if (!eintrag || !voraussetzung(eintrag)) return nicht('konfliktEntfallen');
      return { loeschen: new Set([schluessel]), ergebnis: 'geloescht' };
    },
    meldungEmpfangen,
  );
  if (geschrieben.status === 'fehlgeschlagen')
    return { status: 'fehlgeschlagen', fehler: geschrieben.fehler };
  if (geschrieben.ergebnis !== 'geloescht') {
    // Der gespeicherte Befund ist überholt: nur diese Markierung gezielt nachprüfen.
    await pruefeNachLoeschung(
      () => pruefeEineMarkierungSelektiv(gesetz, schluessel, undefined, meldungEmpfangen),
      meldungEmpfangen,
      false,
    );
    return { status: 'nichtGeloescht', grund: geschrieben.ergebnis };
  }
  // Die Einzelprüfung nach dem Schreiben wurde bereits abgewartet.
  if (geschrieben.nachgelagerterFehler !== undefined) {
    meldeNachpruefungsfehler(geschrieben.nachgelagerterFehler, meldungEmpfangen);
  }
  await synceMarkierungsAenderung(gesetz, meldungEmpfangen);
  return geschrieben.nachgelagerterFehler === undefined
    ? { status: 'geloescht' }
    : { status: 'geloescht', nachgelagerterFehler: geschrieben.nachgelagerterFehler };
}

// ---------------------------------------------------------------------------
// GESETZESWEITE Löschgegenstände (Datensatz, nichtamtliche Titel)
// ---------------------------------------------------------------------------

/** Gesetzesweiter Löschgegenstand: ganzer Datensatz eines fehlenden Gesetzes oder
 * sämtliche Markierungen nichtamtlicher Titel bei fehlender Titeldatei. */
export type GesetzesweiterLoeschgegenstand = Exclude<MarkierungsAuswahl, { art: 'markierung' }>;

/** Tatsächliches Ergebnis einer geschützten gesetzesweiten Löschung. Bei
 * `datensatz` ist keine Anzahl bekannt (Datei wird nicht gelesen). */
export type GesetzesweitesLoeschErgebnis =
  | { status: 'geloescht'; anzahl?: number; nachgelagerterFehler?: unknown }
  | {
      status: 'nichtGeloescht';
      grund: 'gesetzVorhanden' | 'titeldateiVorhanden' | 'keineTitelmarkierungen';
    }
  | { status: 'fehlgeschlagen'; fehler: unknown };

const istTitelmarkierung = (e: MarkierungsEintrag) =>
  e.bezug.textstelle?.pfad.bereich === 'nichtamtlicherTitel';

/**
 * Löscht den gesetzesweiten Gegenstand nur, wenn seine Voraussetzung unter den
 * Quellsperren weiterhin besteht: Datensatz bei bestätigt fehlendem Gesetz
 * (Sperre Markierungs- und Gesetzdatei), Titelmarkierungen bei bestätigt fehlender
 * Titeldatei (Sperre Markierungs-, Gesetz- und Titeldatei). Zwischenzeitlich
 * hinzugekommene Einträge des Gegenstands werden mitgelöscht; Quellenfehler
 * verhindern die Löschung. Bleibt der Gegenstand erhalten, wird nur der
 * gesetzesweite Befund gezielt berichtigt (Detailprüfung).
 */
export async function loescheGesetzesweit(
  gegenstand: GesetzesweiterLoeschgegenstand,
  meldungEmpfangen?: AktionsMeldungEmpfaenger,
): Promise<GesetzesweitesLoeschErgebnis> {
  const { gesetz } = gegenstand;
  const geschrieben =
    gegenstand.art === 'datensatz'
      ? await loescheMarkierungsDateiOhneGesetz(gesetz, meldungEmpfangen)
      : await loescheEintraegeMitKonfliktquellen<
          'titeldateiVorhanden' | 'keineTitelmarkierungen' | number
        >(
          gesetz,
          () => [gesetz],
          (alle, quellen) => {
            if (quellen.get(gesetzesreferenzSchluessel(gesetz))?.nichtamtlicheTitelVorhanden)
              return { loeschen: new Set<string>(), ergebnis: 'titeldateiVorhanden' };
            const titel = alle.filter(istTitelmarkierung);
            if (titel.length === 0)
              return { loeschen: new Set<string>(), ergebnis: 'keineTitelmarkierungen' };
            return { loeschen: new Set(titel.map(identitaetsSchluessel)), ergebnis: titel.length };
          },
          meldungEmpfangen,
        );
  if (geschrieben.status === 'fehlgeschlagen')
    return { status: 'fehlgeschlagen', fehler: geschrieben.fehler };
  const { ergebnis } = geschrieben;
  if (
    geschrieben.status === 'unveraendert' &&
    ergebnis !== 'geloescht' &&
    typeof ergebnis !== 'number'
  ) {
    // Der gespeicherte gesetzesweite Befund ist überholt: gezielt berichtigen.
    await pruefeNachLoeschung(
      () => pruefeKonfliktDetail(gegenstand, meldungEmpfangen),
      meldungEmpfangen,
      false,
    );
    return { status: 'nichtGeloescht', grund: ergebnis };
  }
  // Die Konfliktprüfung nach dem Schreiben wurde bereits abgewartet.
  const nachgelagerterFehler = geschrieben.nachgelagerterFehler;
  if (nachgelagerterFehler !== undefined)
    meldeNachpruefungsfehler(nachgelagerterFehler, meldungEmpfangen);
  await synceMarkierungsAenderung(gesetz, meldungEmpfangen);
  return {
    status: 'geloescht',
    ...(typeof ergebnis === 'number' ? { anzahl: ergebnis } : {}),
    ...(nachgelagerterFehler !== undefined ? { nachgelagerterFehler } : {}),
  };
}

/** Löschauftrag zur Auswahl; eine Einzelmarkierung nennt die ausgewählte
 * Konfliktzeile (Zeilenschlüssel und Konfliktart), die bei Ausführung noch bestehen muss. */
export type Loeschauftrag =
  | Exclude<MarkierungsAuswahl, { art: 'markierung' }>
  | (Extract<MarkierungsAuswahl, { art: 'markierung' }> & { konfliktzeile: Zeilenvoraussetzung });

/** Tatsächliches Ergebnis einer Auswahllöschung. */
export type AuswahlLoeschErgebnis = EinzelloeschErgebnis | GesetzesweitesLoeschErgebnis;

/** Löscht je nach Auftrag geschützt einen gesetzesweiten Gegenstand
 * (`loescheGesetzesweit`) oder eine Einzelmarkierung (`loescheEinzelmarkierung`)
 * und liefert das tatsächliche Ergebnis für die Rückmeldung. */
export function loescheAusgewaehlt(
  auswahl: Loeschauftrag,
  meldungEmpfangen?: AktionsMeldungEmpfaenger,
): Promise<AuswahlLoeschErgebnis> {
  return auswahl.art === 'markierung'
    ? loescheEinzelmarkierung(
        auswahl.gesetz,
        auswahl.schluessel,
        (eintrag) => bestehtKonfliktzeile(eintrag, auswahl.konfliktzeile),
        meldungEmpfangen,
      )
    : loescheGesetzesweit(auswahl, meldungEmpfangen);
}

/** Tatsächliches Ergebnis der Sammellöschung. Zählungen ergeben sich allein aus
 * den ohnehin unter Sperre gelesenen Beständen; ganze Datensätze werden nicht
 * gezählt. `fehler`: Abbruch nach bereits erreichtem Teilfortschritt. */
export interface SammelloeschErgebnis {
  /** Gelöschte Einzel- und Titelmarkierungen (ohne ganze Datensätze). */
  geloescht: number;
  datensaetzeGeloescht: Gesetzesreferenz[];
  /** Ursprünglich gemeinte Einzelmarkierungen ohne fortbestehenden Konflikt. */
  konfliktfrei: number;
  /** Ursprünglich gemeinte Einzelmarkierungen, die fehlen oder nicht eindeutig sind. */
  nichtVorhanden: number;
  /** Datensätze, deren Gesetz wieder vorhanden ist. */
  gesetzVorhanden: Gesetzesreferenz[];
  /** Gesetze, deren nichtamtliche Titeldatei wieder vorhanden ist. */
  titeldateiVorhanden: Gesetzesreferenz[];
  fehler?: unknown;
}

/** Ursprünglich gemeinter Umfang je Gesetz (vollständige Gesetzesreferenz). */
interface Sammelauftrag {
  gesetz: Gesetzesreferenz;
  datensatz: boolean;
  titel: boolean;
  schluessel: Set<string>;
}

type Sammelzaehlung = Pick<
  SammelloeschErgebnis,
  'geloescht' | 'konfliktfrei' | 'nichtVorhanden'
> & { titeldateiVorhanden: boolean };

/** Fasst die angezeigten Gruppen je Gesetz zusammen; Einzelmarkierungen dedupliziert. */
function sammelauftraege(gesetze: AnzeigeGesetzKonflikte[]): Sammelauftrag[] {
  const auftraege = new Map<string, Sammelauftrag>();
  for (const g of gesetze) {
    const schluessel = gesetzesreferenzSchluessel(g.gesetz);
    const auftrag = auftraege.get(schluessel) ?? {
      gesetz: g.gesetz,
      datensatz: false,
      titel: false,
      schluessel: new Set<string>(),
    };
    auftrag.datensatz ||= !!g.fehlendesGesetz;
    auftrag.titel ||= !!g.nichtamtlicheTitelXmlFehlt;
    for (const e of g.eintraege) auftrag.schluessel.add(e.schluessel);
    if (auftrag.datensatz || auftrag.titel || auftrag.schluessel.size > 0)
      auftraege.set(schluessel, auftrag);
  }
  return [...auftraege.values()];
}

/** Entscheidet unter den Quellsperren eines Gesetzes: Titelmarkierungen bei
 * weiterhin fehlender Titeldatei vollständig (Vorrang), übrige ursprünglich
 * gemeinte Einzelmarkierungen nur bei eindeutiger Identität und fortbestehendem
 * Konflikt (gleiche fachliche Prüfung wie die Konfliktprüfung). */
function entscheideSammelauftrag(
  auftrag: Sammelauftrag,
  alle: readonly MarkierungsEintrag[],
  quellen: ReadonlyMap<string, GesperrteGesetzquelle>,
): Loeschentscheidung<Sammelzaehlung> {
  const eigene = quellen.get(gesetzesreferenzSchluessel(auftrag.gesetz));
  const titelLoeschen = auftrag.titel && !eigene?.nichtamtlicheTitelVorhanden;
  const loeschen = new Set<string>(
    titelLoeschen ? alle.filter(istTitelmarkierung).map(identitaetsSchluessel) : [],
  );
  const nachIdentitaet = new Map<string, MarkierungsEintrag[]>();
  for (const e of alle) {
    const s = identitaetsSchluessel(e);
    nachIdentitaet.set(s, [...(nachIdentitaet.get(s) ?? []), e]);
  }
  const alleGesetze = [...quellen.values()].flatMap((q) => (q.gesetz ? [q.gesetz] : []));
  const titelVorhanden = new Set(
    [...quellen].filter(([, q]) => q.nichtamtlicheTitelVorhanden).map(([s]) => s),
  );
  let konfliktfrei = 0;
  let nichtVorhanden = 0;
  for (const schluessel of auftrag.schluessel) {
    if (loeschen.has(schluessel)) continue;
    const [markierung, ...weitere] = nachIdentitaet.get(schluessel) ?? [];
    if (!markierung || weitere.length > 0) {
      nichtVorhanden += 1;
      continue;
    }
    // Fehlt das Ausgangsgesetz inzwischen, besteht der Konflikt der Markierung fort.
    const besteht =
      !eigene?.gesetz ||
      pruefeMarkierung(markierung, eigene.gesetz, alleGesetze, titelVorhanden).length > 0;
    if (besteht) loeschen.add(schluessel);
    else konfliktfrei += 1;
  }
  return {
    loeschen,
    ergebnis: {
      geloescht: alle.filter((e) => loeschen.has(identitaetsSchluessel(e))).length,
      konfliktfrei,
      nichtVorhanden,
      titeldateiVorhanden: auftrag.titel && !titelLoeschen,
    },
  };
}

/** Führt den Auftrag eines Gesetzes geschützt aus und trägt das tatsächliche
 * Ergebnis ein; liefert einen Abbruchfehler. */
async function fuehreSammelauftragAus(
  auftrag: Sammelauftrag,
  ergebnis: SammelloeschErgebnis,
  zuSynchronisieren: Gesetzesreferenz[],
  meldungEmpfangen?: AktionsMeldungEmpfaenger,
): Promise<{ fehler: unknown } | undefined> {
  const { gesetz } = auftrag;
  if (auftrag.datensatz) {
    const datensatz = await loescheGesetzesweit({ art: 'datensatz', gesetz }, meldungEmpfangen);
    if (datensatz.status === 'fehlgeschlagen') return { fehler: datensatz.fehler };
    if (datensatz.status === 'geloescht') ergebnis.datensaetzeGeloescht.push(gesetz);
    else ergebnis.gesetzVorhanden.push(gesetz);
    return undefined;
  }
  const geschrieben = await loescheEintraegeMitKonfliktquellen<Sammelzaehlung>(
    gesetz,
    (alle) =>
      gesetzquellenDerMarkierungen(
        gesetz,
        alle.filter((e) => auftrag.schluessel.has(identitaetsSchluessel(e))),
      ),
    (alle, quellen) => entscheideSammelauftrag(auftrag, alle, quellen),
    meldungEmpfangen,
  );
  if (geschrieben.status === 'fehlgeschlagen') return { fehler: geschrieben.fehler };
  // Ein Fehler der Folgeprüfung wird von der abschließenden Vollprüfung erfasst.
  const zaehlung = geschrieben.ergebnis;
  ergebnis.geloescht += zaehlung.geloescht;
  ergebnis.konfliktfrei += zaehlung.konfliktfrei;
  ergebnis.nichtVorhanden += zaehlung.nichtVorhanden;
  if (zaehlung.titeldateiVorhanden) ergebnis.titeldateiVorhanden.push(gesetz);
  if (geschrieben.status === 'geaendert') zuSynchronisieren.push(gesetz);
  return undefined;
}

/**
 * Sammellöschung des ursprünglich gemeinten Umfangs `gesetze`, gesetzesweise ohne
 * globale Transaktion: ganze Datensätze und Titelmarkierungen über die geschützten
 * gesetzesweiten Regeln (Vorrang, einschließlich hinzugekommener Einträge),
 * Einzelmarkierungen nur bei fortbestehendem Konflikt. Danach die bestehende
 * vollständige Nachprüfung (berichtigt auch gelöste Befunde) und Synchronisierung.
 */
export async function loescheAlleMitKonflikten(
  gesetze: AnzeigeGesetzKonflikte[],
  meldungEmpfangen?: AktionsMeldungEmpfaenger,
): Promise<SammelloeschErgebnis> {
  const ergebnis: SammelloeschErgebnis = {
    geloescht: 0,
    datensaetzeGeloescht: [],
    konfliktfrei: 0,
    nichtVorhanden: 0,
    gesetzVorhanden: [],
    titeldateiVorhanden: [],
  };
  // Datensatzlöschungen synchronisiert loescheGesetzesweit selbst.
  const zuSynchronisieren: Gesetzesreferenz[] = [];
  for (const auftrag of sammelauftraege(gesetze)) {
    const fehler = await fuehreSammelauftragAus(
      auftrag,
      ergebnis,
      zuSynchronisieren,
      meldungEmpfangen,
    );
    if (fehler) {
      ergebnis.fehler = fehler.fehler;
      break;
    }
  }
  const geaendert = ergebnis.geloescht > 0 || ergebnis.datensaetzeGeloescht.length > 0;

  if (ergebnis.fehler !== undefined) {
    if (geaendert)
      meldePersistenzBefund(
        {
          text: 'Ein Teil der Markierungen wurde gelöscht. Die übrigen Markierungen konnten nicht vollständig gelöscht werden.',
          typ: 'warnung',
          art: 'hinweis',
          anlass: 'synchronisation',
          aenderungsstand: 'teilweise',
        },
        meldungEmpfangen,
      );
    for (const gesetz of zuSynchronisieren) {
      try {
        await synceMarkierungsAenderung(gesetz, meldungEmpfangen);
      } catch (syncfehler) {
        console.error('Teillöschung konnte nicht synchronisiert werden:', syncfehler);
      }
    }
    return ergebnis;
  }

  await pruefeNachLoeschung(
    () => pruefeAlleMarkierungen(meldungEmpfangen),
    meldungEmpfangen,
    geaendert,
  );
  for (const gesetz of zuSynchronisieren) await synceMarkierungsAenderung(gesetz, meldungEmpfangen);
  return ergebnis;
}
