// gesetzeStart.ts
// Gemeinsamer Ablauf der Dateiaufträge `gesetzesxml`, `quelldateien` und `praefixstrukturen`: plant, archiviert bei
// `--neu` vorhandene Ergebnisse, übergibt je Normgeber einen Dateiauftrag an einen Appstart, prüft
// dessen Abschlussantwort und Exitcode, räumt Auftrag und Antwort (auch liegengebliebene früherer
// Läufe) auf und summiert alle Normgeber.
import { randomBytes } from 'node:crypto';
import { lstatSync, mkdirSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import type { LaufAntwort } from '@/lib/plattform/entwicklerlaufAuftrag';
import { erwarteterExitcode, liesLaufAntwort } from './gesetzeAntwort';
import { formatiereLaufsumme, type Laufsumme } from './gesetzeLaufsumme';
import { pruefeEchtenPfad } from './gesetzeArbeitsbestand';
import {
  archiviere,
  aufrufauswahl,
  liesAusstehendeArchivierung,
  planeArchivierung,
  sperrmeldung,
  type PraefixlistenEntfernung,
} from './gesetzeArchiv';
import type { GesetzeAuswahl } from './gesetzeArgumente';
import type { AufgeloesteAuswahl } from './gesetzeAuswahl';
import type { Auftragsdatei, DateiauftragAktion, GesetzePlan } from './gesetzePlanung';
import { planeGesetzesxml } from './gesetzesxmlPlanung';
import { planeQuelldateien } from './quelldateienPlanung';
import {
  entfernePraefixlistenEintraege,
  planePraefixstrukturen,
  praefixlistenKurztitel,
} from './praefixstrukturenPlanung';
import type { GrundbestandQuellen } from './grundbestand';

export const AUFTRAGSORDNER = 'arbeitsdaten/auftraege';

export interface GesetzeStartauftrag {
  repository: string;
  auswahl: AufgeloesteAuswahl;
  /** Auswahl wie aufgerufen; erkennt die Fortsetzung einer unterbrochenen Archivierung. */
  aufrufauswahl: GesetzeAuswahl;
  /** Vorhandene Ergebnisse der Auswahl vor der Verarbeitung archivieren. */
  neu: boolean;
  /** Mitgelieferter Bestand (Importindizes, kuratierte Europaliste) als Rohtext. */
  quellen: GrundbestandQuellen;
  anzahl?: number;
  vorschau: boolean;
  debug: boolean;
}
/** Startet die App einmal mit der absoluten Auftragsdatei; liefert deren Exitcode. */
export type AppStarter = (auftragsdatei: string) => Promise<number>;

type Ergebnis = { kurztitel: string; meldung: string };

const AKTIONEN = {
  gesetzesxml: { titel: 'GesetzesXML erzeugen', fehlt: 'nicht erzeugt' },
  quelldateien: { titel: 'Quelldateien beschaffen', fehlt: 'nicht beschafft' },
  praefixstrukturen: { titel: 'Präfixstrukturen ermitteln', fehlt: 'nicht ermittelt' },
} as const;

/** Aktion `gesetzesxml`: fehlendes GesetzesXML lokal aus vorhandenen Quelldateien erzeugen. */
export const erzeugeGesetzesxml = (
  auftrag: GesetzeStartauftrag,
  starte: AppStarter,
  ausgabe: (zeile: string) => void,
) => fuehreDateiauftraegeAus('gesetzesxml', auftrag, starte, ausgabe);

/** Aktion `quelldateien`: fehlende Quelldateien aus dem Netz beschaffen; kein GesetzesXML. */
export const beschaffeQuelldateien = (
  auftrag: GesetzeStartauftrag,
  starte: AppStarter,
  ausgabe: (zeile: string) => void,
) => fuehreDateiauftraegeAus('quelldateien', auftrag, starte, ausgabe);

/**
 * Aktion `praefixstrukturen`: fehlende Präfixbefunde (Bund/BW) aus vorhandenem GesetzesXML
 * ermitteln; mit `--neu` ganze Listen sichern und nur ausgewählte Einträge entfernen.
 */
export const ermittlePraefixstrukturen = (
  auftrag: GesetzeStartauftrag,
  starte: AppStarter,
  ausgabe: (zeile: string) => void,
) => fuehreDateiauftraegeAus('praefixstrukturen', auftrag, starte, ausgabe);

/**
 * Liefert den Exitcode: 0 nur ohne Eingabefehler, Teilerfolge und Fehlschläge. Eine ausstehende
 * Archivierung wird nur von demselben `--neu`-Aufruf fortgesetzt; andere Aufrufe werfen vor jeder
 * Änderung, die Vorschau meldet sie.
 */
async function fuehreDateiauftraegeAus(
  aktion: DateiauftragAktion,
  auftrag: GesetzeStartauftrag,
  starte: AppStarter,
  ausgabe: (zeile: string) => void,
): Promise<number> {
  const { titel, fehlt } = AKTIONEN[aktion];
  const plane = planer(aktion, auftrag);
  const entferne = aktion === 'praefixstrukturen' ? entfernePraefixlistenEintraege : undefined;
  // Prüft die aktuelle Auswahl vor der ersten Änderung.
  const plan = archiviereVorab(aktion, auftrag, plane(), plane, titel, ausgabe, entferne);
  gibPlanAus(plan, ausgabe);
  const summe = planSumme(plan);
  const fehler: Ergebnis[] = [];
  const teilerfolge: Ergebnis[] = [];
  if (!auftrag.vorschau && plan.auftraege.length)
    raeumeAuftragsordnerAuf(auftrag.repository, ausgabe);
  if (!auftrag.vorschau)
    for (const teil of plan.auftraege) {
      const ergebnis = await fuehreAuftragAus(aktion, auftrag, teil, starte);
      summe.gespeichert += ergebnis.gespeichert;
      summe.teilerfolge += ergebnis.teilerfolge.length;
      summe.fehlgeschlagen += ergebnis.fehlgeschlagen.length;
      for (const k of ergebnis.gespeicherteGesetze)
        ausgabe(`  gespeichert: ${teil.normgeber}:${k}`);
      teilerfolge.push(...ergebnis.teilerfolge.map((e) => mitNormgeber(teil.normgeber, e)));
      fehler.push(...ergebnis.fehlgeschlagen.map((e) => mitNormgeber(teil.normgeber, e)));
    }
  for (const { kurztitel, meldung } of teilerfolge)
    ausgabe(`  Teilerfolg: ${kurztitel}: ${meldung}`);
  for (const { kurztitel, meldung } of [...plan.eingabefehler, ...fehler])
    ausgabe(`  ${fehlt}: ${kurztitel}: ${meldung}`);
  ausgabe(formatiereLaufsumme(summe));
  return summe.fehlend || summe.teilerfolge || summe.fehlgeschlagen ? 1 : 0;
}

function gibPlanAus(plan: GesetzePlan, ausgabe: (zeile: string) => void) {
  for (const name of plan.ausserhalb ?? []) ausgabe(`  außerhalb des Umfangs: ${name}`);
  for (const name of plan.vorhanden) ausgabe(`  vorhanden: ${name}`);
  for (const { normgeber, gesetze } of plan.auftraege)
    for (const g of gesetze) ausgabe(`  geplant: ${normgeber}:${g.kurztitel}`);
  for (const name of plan.zurueckgestellt) ausgabe(`  zurückgestellt: ${name}`);
}

/** Planung der Aktion zum jeweils aktuellen Dateibestand. */
function planer(
  aktion: DateiauftragAktion,
  { repository, auswahl, quellen, anzahl, neu }: GesetzeStartauftrag,
): () => GesetzePlan {
  if (aktion === 'praefixstrukturen')
    return () =>
      planePraefixstrukturen(repository, auswahl, quellen, praefixlistenKurztitel, anzahl, neu);
  const plane = aktion === 'quelldateien' ? planeQuelldateien : planeGesetzesxml;
  return () => plane(repository, auswahl, quellen, anzahl, neu);
}

const planSumme = (plan: GesetzePlan): Laufsumme => ({
  ausgewaehlt:
    plan.vorhanden.length +
    plan.zurueckgestellt.length +
    plan.eingabefehler.length +
    plan.auftraege.reduce((n, a) => n + a.gesetze.length, 0),
  vorhanden: plan.vorhanden.length,
  zurueckgestellt: plan.zurueckgestellt.length,
  gespeichert: 0,
  teilerfolge: 0,
  fehlend: plan.eingabefehler.length,
  fehlgeschlagen: 0,
});

/**
 * Schließt eine ausstehende Archivierung desselben `--neu`-Aufrufs ab und archiviert danach die
 * vorhandenen Ergebnisse der aktuellen Auswahl (Vorschau: nur Meldungen). Liefert den Plan zum
 * Dateibestand nach der Archivierung; andere Aufrufe bei ausstehendem Auftrag werfen.
 */
function archiviereVorab(
  aktion: DateiauftragAktion,
  auftrag: GesetzeStartauftrag,
  geprueft: GesetzePlan,
  plane: () => GesetzePlan,
  titel: string,
  ausgabe: (zeile: string) => void,
  entferne?: PraefixlistenEntfernung,
): GesetzePlan {
  const ausstehend = liesAusstehendeArchivierung(auftrag.repository);
  const fortsetzung =
    ausstehend?.aktion === aktion &&
    auftrag.neu &&
    ausstehend.auswahl === aufrufauswahl(auftrag.aufrufauswahl);
  if (ausstehend && !fortsetzung && !auftrag.vorschau) throw new Error(sperrmeldung(ausstehend));
  ausgabe(`${titel}${auftrag.vorschau ? ' (Vorschau)' : ''}`);
  if (ausstehend && !fortsetzung) ausgabe(sperrmeldung(ausstehend));
  let plan = geprueft;
  if (fortsetzung) {
    ausgabe(
      `  Unterbrochene Archivierung wird abgeschlossen (${ausstehend.schritte.length} Dateien): ${ausstehend.archiv}`,
    );
    ausgabe(
      '  Hinweis: Bereits begonnene Archivschritte werden abgeschlossen; bei geänderter Auswahl bleiben abgewählte Ergebnisse im Archiv.',
    );
    if (auftrag.vorschau) {
      // Die Vorschau zeigt nur, was über den ausstehenden Auftrag hinaus archiviert würde.
      const begonnen = new Set(
        ausstehend.schritte.map((s) => resolve(auftrag.repository, s.quelle)),
      );
      plan.archiv = plan.archiv.filter((pfad) => !begonnen.has(pfad));
      plan.listen = plan.listen
        ?.map(({ datei, entfernen }) => {
          const alt = ausstehend.listen?.find(
            (l) => resolve(auftrag.repository, l.quelle) === datei,
          )?.entfernen;
          return { datei, entfernen: entfernen.filter((k) => !alt?.includes(k)) };
        })
        .filter((l) => l.entfernen.length);
    } else {
      archiviere(auftrag.repository, ausstehend, entferne);
      plan = plane();
    }
  }
  archiviereAuswahl(aktion, auftrag, plan, fortsetzung, ausgabe, entferne);
  return plan;
}

/** Archiviert vorhandene Ergebnisse der aktuellen Auswahl in einen neuen Laufordner. */
function archiviereAuswahl(
  aktion: DateiauftragAktion,
  auftrag: GesetzeStartauftrag,
  { archiv: dateien, listen = [] }: GesetzePlan,
  fortsetzung: boolean,
  ausgabe: (zeile: string) => void,
  entferne?: PraefixlistenEntfernung,
) {
  if (!dateien.length && !listen.length) return;
  const archivierung = planeArchivierung(
    auftrag.repository,
    aktion,
    auftrag.aufrufauswahl,
    dateien,
    listen,
  );
  if (fortsetzung)
    ausgabe('  Archivierungsumfang geändert: weitere vorhandene Ergebnisse der aktuellen Auswahl.');
  const verb = auftrag.vorschau ? 'wird archiviert' : 'archiviert';
  for (const { quelle } of archivierung.schritte) ausgabe(`  ${verb}: ${quelle}`);
  for (const { quelle, entfernen } of archivierung.listen ?? [])
    ausgabe(`  ${verb}: ${quelle} (gesichert; entfernte Einträge: ${entfernen.join(', ')})`);
  if (!auftrag.vorschau) archiviere(auftrag.repository, archivierung, entferne);
  ausgabe(
    `  Archiv: ${auftrag.vorschau ? 'arbeitsdaten/archiv/<laufkennung>' : archivierung.archiv}`,
  );
}

/** Name einer von `fuehreAuftragAus` erzeugten Auftrags- oder Antwortdatei. */
const EIGENE_AUFTRAGSDATEI = /^[0-9a-z]+-[0-9a-f]{12}-(de-bund|de-bw|eu)(\.antwort)?\.json$/;

/**
 * Entfernt Auftrags- und Antwortdateien abgebrochener früherer Läufe. Zulässig, weil je Repository
 * nur ein Entwicklerlauf gleichzeitig läuft. Fremde Inhalte bleiben unverändert und werden gemeldet;
 * ein fehlender Ordner ist kein Fehler.
 */
function raeumeAuftragsordnerAuf(repository: string, ausgabe: (zeile: string) => void) {
  const ordner = resolve(repository, AUFTRAGSORDNER);
  pruefeEchtenPfad(resolve(repository, 'arbeitsdaten'));
  if (!pruefeEchtenPfad(ordner)) return;
  for (const name of readdirSync(ordner).sort()) {
    const pfad = join(ordner, name);
    if (EIGENE_AUFTRAGSDATEI.test(name) && lstatSync(pfad).isFile()) rmSync(pfad);
    else ausgabe(`  Hinweis: fremder Inhalt im Auftragsordner: ${name}`);
  }
}

const mitNormgeber = (normgeber: string, e: Ergebnis) => ({
  kurztitel: `${normgeber}:${e.kurztitel}`,
  meldung: e.meldung,
});

/**
 * Ein Appstart je Normgeber. Bestätigt sind nur Gesetze aus einer gültigen, zum Exitcode passenden
 * Antwort; alle übrigen Gesetze des Auftrags gelten als fehlgeschlagen. Auftrag und Antwort werden
 * in jedem Fall entfernt.
 */
async function fuehreAuftragAus(
  aktion: DateiauftragAktion,
  auftrag: GesetzeStartauftrag,
  { normgeber, gesetze }: GesetzePlan['auftraege'][number],
  starte: AppStarter,
) {
  const ordner = resolve(auftrag.repository, AUFTRAGSORDNER);
  const kennung = `${Date.now().toString(36)}-${randomBytes(6).toString('hex')}`;
  const datei = join(ordner, `${kennung}-${normgeber}.json`);
  const antwortdatei = join(ordner, `${kennung}-${normgeber}.antwort.json`);
  const inhalt: Auftragsdatei = {
    kennung,
    aktion,
    normgeber,
    ...(auftrag.debug && { debug: true }),
    gesetze,
  };
  const kurztitel = gesetze.map((g) => g.kurztitel);
  const unbestaetigt = (meldung: string, bestaetigt: Set<string> = new Set()) =>
    kurztitel.filter((k) => !bestaetigt.has(k)).map((k) => ({ kurztitel: k, meldung }));
  let geschrieben = false;
  try {
    pruefeEchtenPfad(resolve(auftrag.repository, 'arbeitsdaten'));
    mkdirSync(ordner, { recursive: true });
    pruefeEchtenPfad(ordner);
    writeFileSync(datei, JSON.stringify(inhalt), { flag: 'wx' });
    geschrieben = true;
    const exitcode = await starte(datei);
    let antwort: LaufAntwort;
    try {
      antwort = liesLaufAntwort(readFileSync(antwortdatei, 'utf8'), {
        kennung,
        normgeber,
        kurztitel,
      });
    } catch (fehler) {
      const grund =
        (fehler as NodeJS.ErrnoException).code === 'ENOENT'
          ? 'keine Abschlussantwort'
          : fehler instanceof Error
            ? fehler.message
            : String(fehler);
      return leer(unbestaetigt(`${grund} (App-Exitcode ${exitcode})`));
    }
    if (erwarteterExitcode(antwort) !== exitcode)
      return leer(unbestaetigt(`Exitcode ${exitcode} widerspricht der Abschlussantwort`));
    const { gespeicherteGesetze, teilerfolge, fehlgeschlagen } = antwort.bericht;
    const gemeldet = new Set([
      ...gespeicherteGesetze,
      ...[...teilerfolge, ...fehlgeschlagen].map((e) => e.kurztitel),
    ]);
    return {
      gespeichert: gespeicherteGesetze.length,
      gespeicherteGesetze,
      teilerfolge,
      fehlgeschlagen: [
        ...fehlgeschlagen,
        ...unbestaetigt('unbestätigt (Lauf abgebrochen)', gemeldet),
      ],
    };
  } catch (fehler) {
    return leer(unbestaetigt(fehler instanceof Error ? fehler.message : String(fehler)));
  } finally {
    if (geschrieben) {
      rmSync(datei, { force: true });
      rmSync(antwortdatei, { force: true });
    }
  }
}

const leer = (fehlgeschlagen: Ergebnis[]) => ({
  gespeichert: 0,
  gespeicherteGesetze: [] as string[],
  teilerfolge: [] as Ergebnis[],
  fehlgeschlagen,
});
