// gesetzePlanung.ts
// Gemeinsamer Planungsablauf der Dateiaufträge (`gesetzesxml`, `quelldateien`): Normgeber und
// Auswahl gegen den mitgelieferten Bestand, lokale Arbeitsdateien, globale Anzahlgrenze,
// EU-Quellgruppenprüfung und Auftragsformat. Was vorhanden, geplant oder ungeeignet ist, regelt die
// jeweilige Aktion. Ändert nichts.
import { readFileSync } from 'node:fs';
import type { Gesetzesreferenz } from '@/lib/domain/gesetz/gesetzTypes';
import { kurztitelVergleichsform } from '@/lib/domain/gesetz/kurztitelVergleich';
import { IMPORTINDEX_KATEGORIEN, type ImportindexKategorie } from '@/lib/domain/gesetz/normgeber';
import { pruefeEuQuellgruppe } from '@/lib/import/entwicklerlauf/euHerkunft';
import {
  liesDateibestand,
  type Dateiart,
  type LokalerBestand,
  type LokalesGesetz,
} from './gesetzeArbeitsbestand';
import { GesetzeAufrufFehler } from './gesetzeArgumente';
import type { AufgeloesteAuswahl } from './gesetzeAuswahl';
import { bestandseintraege, type Bestandseintrag, type GrundbestandQuellen } from './grundbestand';

export type DateiauftragAktion = 'gesetzesxml' | 'quelldateien' | 'praefixstrukturen';

/**
 * Temporäre Auftragsdatei `arbeitsdaten/auftraege/<kennung>-<normgeber>.json` je Normgeber (liest
 * und prüft `auftragsdatei.rs` beim Appstart). `dateien` nennt je Dateiart den Kurztitel in
 * physischer Schreibweise; Pflicht- und erlaubte Arten je Aktion und Normgeber legt
 * `auftragsdatei.rs` fest.
 */
export interface Auftragsdatei {
  kennung: string;
  aktion: DateiauftragAktion;
  normgeber: ImportindexKategorie;
  debug?: true;
  gesetze: (Bestandseintrag & { dateien: Partial<Record<Dateiart, string>> })[];
}
export type Geplant = Auftragsdatei['gesetze'][number];
export interface GesetzePlan {
  /** Ausgewählte Gesetze mit bereits vorhandenem Ergebnis; werden nicht bearbeitet (ohne `neu`). */
  vorhanden: string[];
  /** Mit `neu`: absolute Pfade vorhandener Ergebnisse der Auswahl, vor der Verarbeitung zu archivieren. */
  archiv: string[];
  /** Arbeitsaufträge je Normgeber in zentraler Normgeberreihenfolge (ohne leere). */
  auftraege: { normgeber: ImportindexKategorie; gesetze: Geplant[] }[];
  /** Wegen `--anzahl` nicht beauftragt. */
  zurueckgestellt: string[];
  /** Fehlende, mehrdeutige oder ungeeignete Eingaben; keine Arbeitsaufträge. */
  eingabefehler: { kurztitel: string; meldung: string }[];
  /** Nicht zum Umfang der Aktion gehörende Gesetze einer gemischten Auswahl; kein Fehler. */
  ausserhalb?: string[];
  /** Nur `praefixstrukturen` mit `neu`: Präfixlisten (absolut) und daraus zu entfernende Einträge. */
  listen?: { datei: string; entfernen: string[] }[];
}

/** Lokale Dateien einer Dateiart zum geplanten Gesetz (Vergleichsform des Kurztitels). */
export type Dateisuche = (art: Dateiart) => LokalesGesetz | undefined;

/** Aktionsspezifische Regeln für `planeDateiauftraege`. */
export interface Planungsregeln {
  /** Zu lesende Dateiarten je Normgeber. */
  arten(normgeber: ImportindexKategorie): Dateiart[];
  /** Breite Auswahl: Gesetze mit lokalen Dateien dieser Arten; `alle`: der gesamte Bestand. */
  breit(normgeber: ImportindexKategorie): Dateiart[] | 'alle';
  /**
   * Liefert `vorhanden`, einen Eingabefehler oder das geplante Gesetz. `archiv` ist nur mit `neu`
   * gesetzt: vorhandene Ergebnisse werden dort vermerkt statt Vorrang zu haben.
   */
  planeGesetz(
    normgeber: ImportindexKategorie,
    eintrag: Bestandseintrag,
    dateien: Dateisuche,
    archiv: string[] | false,
  ): string | Geplant;
}

export const anzeige = (normgeber: string, kurztitel: string) => `${normgeber}:${kurztitel}`;

/** Dateiarten einer EU-Quellgruppe. */
export const EU_QUELLGRUPPE: Dateiart[] = ['herkunft', 'konsolidiert', 'original'];

/**
 * Plant ohne Änderungen. Explizit gewählte Gesetze, die im Bestand fehlen oder mehrdeutig sind,
 * werfen `GesetzeAufrufFehler` vor jeder Planung. `anzahl` gilt global über alle Normgeber.
 */
export function planeDateiauftraege(
  repository: string,
  auswahl: AufgeloesteAuswahl,
  quellen: GrundbestandQuellen,
  regeln: Planungsregeln,
  anzahl = Number.MAX_SAFE_INTEGER,
  neu = false,
): GesetzePlan {
  const plan: GesetzePlan = {
    vorhanden: [],
    archiv: [],
    auftraege: [],
    zurueckgestellt: [],
    eingabefehler: [],
  };
  const normgeber = IMPORTINDEX_KATEGORIEN.filter((n) =>
    auswahl.art === 'breit'
      ? auswahl.normgeber.includes(n)
      : auswahl.referenzen.some((r) => r.normgeber === n),
  );
  const ausgewaehlt = new Map(normgeber.map((n) => [n, waehleAus(n, auswahl, quellen)]));
  let frei = anzahl;
  for (const n of normgeber) {
    const bestaende = liesBestaende(repository, n, regeln.arten(n), plan.eingabefehler);
    const eintraege =
      ausgewaehlt.get(n) ??
      breiteAuswahl(n, quellen, regeln.breit(n), bestaende, plan.eingabefehler);
    const gesetze: Geplant[] = [];
    for (const eintrag of eintraege) {
      const schluessel = kurztitelVergleichsform(eintrag.kurztitel);
      const dateien: Dateisuche = (art) =>
        [...(bestaende.get(art)?.gesetze.values() ?? [])].find(
          (g) => kurztitelVergleichsform(g.referenz.kurztitel) === schluessel,
        );
      const ergebnis = regeln.planeGesetz(n, eintrag, dateien, neu && plan.archiv);
      const name = anzeige(n, eintrag.kurztitel);
      if (ergebnis === 'vorhanden') plan.vorhanden.push(name);
      else if (typeof ergebnis === 'string')
        plan.eingabefehler.push({ kurztitel: name, meldung: ergebnis });
      else if (frei > 0) {
        gesetze.push(ergebnis);
        frei--;
      } else plan.zurueckgestellt.push(name);
    }
    if (gesetze.length) plan.auftraege.push({ normgeber: n, gesetze });
  }
  return plan;
}

/** Erste mehrdeutige Arbeitsdatei der Arten als Eingabefehler, sonst `undefined`. */
export function mehrdeutigeDatei(dateien: Dateisuche, arten: Dateiart[]): string | undefined {
  for (const art of arten) {
    const gesetz = dateien(art);
    if (gesetz && gesetz.dateien.length > 1)
      return `mehrdeutige Arbeitsdatei (${art}): ${gesetz.dateien.join(', ')}`;
  }
  return undefined;
}

/**
 * Prüft die lokale EU-Quellgruppe mit derselben fachlichen Herkunftsprüfung wie die App; liefert
 * den Grund, warum sie unvollständig oder ungeeignet ist, sonst `undefined`. Mehrdeutige Dateien
 * schließt der Aufrufer vorher aus.
 */
export function pruefeLokaleEuQuellgruppe(
  dateien: Dateisuche,
  abrufkennung: string,
): string | undefined {
  const herkunft = dateien('herkunft')?.dateien[0];
  const text = herkunft === undefined ? null : readFileSync(herkunft, 'utf8');
  const ergebnis = pruefeEuQuellgruppe(text, abrufkennung, {
    konsolidiert: dateien('konsolidiert') !== undefined,
    original: dateien('original') !== undefined,
  });
  return 'grund' in ergebnis ? ergebnis.grund : undefined;
}

/** Liest die Dateiarten des Normgebers; nicht zuordenbare Dateien sind Eingabefehler. */
function liesBestaende(
  repository: string,
  normgeber: ImportindexKategorie,
  arten: Dateiart[],
  eingabefehler: GesetzePlan['eingabefehler'],
) {
  const bestaende = new Map(
    arten.map((art) => [art, liesDateibestand(repository, art, normgeber)]),
  );
  for (const bestand of bestaende.values())
    for (const { pfad, grund } of bestand.ungeeignet)
      eingabefehler.push({ kurztitel: pfad, meldung: grund });
  return bestaende;
}

/** Explizite Auswahl: alle Referenzen vor jeder Planung eindeutig im Bestand auflösen. */
function waehleAus(
  normgeber: ImportindexKategorie,
  auswahl: AufgeloesteAuswahl,
  quellen: GrundbestandQuellen,
): Bestandseintrag[] | undefined {
  if (auswahl.art === 'breit') return undefined;
  const bestand = bestandseintraege(normgeber, quellen);
  return auswahl.referenzen
    .filter((r) => r.normgeber === normgeber)
    .map((referenz: Gesetzesreferenz) => {
      const schluessel = kurztitelVergleichsform(referenz.kurztitel);
      const treffer = bestand.filter((e) => kurztitelVergleichsform(e.kurztitel) === schluessel);
      const [einzig] = treffer;
      if (treffer.length === 1 && einzig) return einzig;
      throw new GesetzeAufrufFehler(
        `${treffer.length ? 'Mehrdeutig' : 'Nicht im Bestand'}: ${anzeige(normgeber, referenz.kurztitel)}`,
      );
    });
}

/**
 * Breite Auswahl, nach Kurztitel sortiert: der gesamte Bestand oder die Gesetze mit lokalen Dateien
 * der genannten Arten. Mehrdeutige oder fehlende Bestandseinträge sind Eingabefehler.
 */
function breiteAuswahl(
  normgeber: ImportindexKategorie,
  quellen: GrundbestandQuellen,
  arten: Dateiart[] | 'alle',
  bestaende: Map<Dateiart, LokalerBestand>,
  eingabefehler: GesetzePlan['eingabefehler'],
): Bestandseintrag[] {
  const eintraege = bestandseintraege(normgeber, quellen);
  const bestand = Map.groupBy(eintraege, (e) => kurztitelVergleichsform(e.kurztitel));
  const kandidaten = new Map(
    arten === 'alle'
      ? eintraege.map((e) => [kurztitelVergleichsform(e.kurztitel), e.kurztitel] as const)
      : arten.flatMap((art) =>
          [...(bestaende.get(art)?.gesetze.values() ?? [])].map(
            ({ referenz }) =>
              [kurztitelVergleichsform(referenz.kurztitel), referenz.kurztitel] as const,
          ),
        ),
  );
  const gewaehlt = new Map<string, Bestandseintrag>();
  for (const [schluessel, kurztitel] of kandidaten) {
    const treffer = bestand.get(schluessel) ?? [];
    const [einzig] = treffer;
    if (treffer.length === 1 && einzig) gewaehlt.set(schluessel, einzig);
    else
      eingabefehler.push({
        kurztitel: anzeige(normgeber, kurztitel),
        meldung: treffer.length ? 'mehrdeutig im Bestand' : 'nicht im Bestand',
      });
  }
  return [...gewaehlt.entries()]
    .sort(([a], [b]) => a.localeCompare(b, 'de'))
    .map(([, eintrag]) => eintrag);
}
