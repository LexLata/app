// gesetzeKopieren.ts
// Aktion `kopieren`: lokales GesetzesXML der Auswahl als Abzug in einen dedizierten Ordner.
// Ohne Appstart, Netz, Konvertierung oder frühere Laufberichte; Originale bleiben unberührt.
import {
  constants,
  copyFileSync,
  lstatSync,
  mkdirSync,
  readdirSync,
  renameSync,
  rmSync,
} from 'node:fs';
import { basename, join, resolve } from 'node:path';
import { gesetzesreferenzSchluessel } from '@/lib/domain/gesetz/gesetzesreferenz';
import type { Gesetzesreferenz } from '@/lib/domain/gesetz/gesetzTypes';
import { kurztitelVergleichsform } from '@/lib/domain/gesetz/kurztitelVergleich';
import { IMPORTINDEX_KATEGORIEN, type ImportindexKategorie } from '@/lib/domain/gesetz/normgeber';
import {
  kurztitelAusStamm,
  liesGesetzesxmlBestand,
  pruefeAusgabeordner,
  pruefeEchtenPfad,
  type LokalerBestand,
} from './gesetzeArbeitsbestand';
import { liesAusstehendeArchivierung, sperrmeldung } from './gesetzeArchiv';
import type { AufgeloesteAuswahl } from './gesetzeAuswahl';
import { formatiereLaufsumme } from './gesetzeLaufsumme';

export const STANDARD_KOPIERZIEL = 'arbeitsdaten/grundbestand';
const KOPIE = /^(.+)_(de-bund|de-bw|eu)\.xml$/;
const ZWISCHENDATEI = /^\.gesetze-kopie-[0-9a-z]+\.tmp$/;

export interface KopierAuftrag {
  repository: string;
  auswahl: AufgeloesteAuswahl;
  /** Wie angegeben; relativ zum Repository. Standard: `arbeitsdaten/grundbestand`. */
  ziel?: string;
  vorschau: boolean;
}

interface Kopie {
  referenz: Gesetzesreferenz;
  quelle: string;
  name: string;
}
interface Plan {
  repository: string;
  ziel: string;
  kopien: Kopie[];
  /** Fehlende, mehrdeutige oder ungeeignete Eingaben; keine Arbeitsaufträge. */
  eingabefehler: { kurztitel: string; meldung: string }[];
  /** Erkannte Kopien im Ziel nach Gesetzesreferenz-Schlüssel. */
  vorhanden: Map<string, string>;
  zwischendateien: string[];
}

const anzeige = ({ normgeber, kurztitel }: Gesetzesreferenz) => `${normgeber}:${kurztitel}`;

/**
 * Plant und führt die Kopie aus; liefert den Exitcode (1 bei fehlender, mehrdeutiger oder
 * ungeeigneter Eingabe oder Kopierfehler). Ziel mit fremdem Inhalt oder unzulässigem Pfad wirft
 * vor jeder Änderung, ebenso eine ausstehende Archivierung. Die Vorschau ändert nichts.
 */
export function kopiereGesetze(auftrag: KopierAuftrag, ausgabe: (zeile: string) => void): number {
  const plan = planeKopie(auftrag);
  const ausstehend = liesAusstehendeArchivierung(auftrag.repository);
  if (ausstehend && !auftrag.vorschau) throw new Error(sperrmeldung(ausstehend));
  ausgabe(`Kopieren${auftrag.vorschau ? ' (Vorschau)' : ''}: Ziel ${plan.ziel}`);
  if (ausstehend) ausgabe(sperrmeldung(ausstehend));
  const { kopiert, fehlgeschlagen } = auftrag.vorschau
    ? zeigeVorschau(plan, ausgabe)
    : fuehreKopieAus(plan, ausgabe);
  const veraltet = [...plan.vorhanden].filter(([schluessel]) => !kopiert.has(schluessel));
  for (const [, name] of veraltet)
    if (auftrag.vorschau) ausgabe(`  wird entfernt: ${name}`);
    else rmSync(join(plan.ziel, name));
  const fehler = [...plan.eingabefehler, ...fehlgeschlagen];
  for (const { kurztitel, meldung } of fehler) ausgabe(`  nicht kopiert: ${kurztitel}: ${meldung}`);
  // Gemeinsames Summenformat aller Aktionen; „Gespeichert“ sind hier die kopierten Gesetze.
  ausgabe(
    formatiereLaufsumme({
      ausgewaehlt: plan.kopien.length + plan.eingabefehler.length,
      vorhanden: 0,
      zurueckgestellt: 0,
      gespeichert: auftrag.vorschau ? 0 : kopiert.size,
      teilerfolge: 0,
      fehlend: plan.eingabefehler.length,
      fehlgeschlagen: fehlgeschlagen.length,
    }),
  );
  ausgabe(
    auftrag.vorschau
      ? `Geplant: ${plan.kopien.length} / Vorhandene Kopien im Ziel: ${plan.vorhanden.size}`
      : `Entfernte veraltete Kopien: ${veraltet.length}`,
  );
  return fehler.length ? 1 : 0;
}

type Fehlschlag = { kurztitel: string; meldung: string };

function zeigeVorschau(plan: Plan, ausgabe: (zeile: string) => void) {
  for (const kopie of plan.kopien) ausgabe(`  geplant: ${anzeige(kopie.referenz)} → ${kopie.name}`);
  const kopiert = new Set(plan.kopien.map((k) => gesetzesreferenzSchluessel(k.referenz)));
  return { kopiert, fehlgeschlagen: [] as Fehlschlag[] };
}

/** Einzelne Kopierfehler hindern andere Gesetze nicht. */
function fuehreKopieAus(plan: Plan, ausgabe: (zeile: string) => void) {
  mkdirSync(plan.ziel, { recursive: true });
  const kopiert = new Set<string>();
  const fehlgeschlagen: Fehlschlag[] = [];
  for (const kopie of plan.kopien) {
    try {
      schreibeKopie(plan, kopie);
      kopiert.add(gesetzesreferenzSchluessel(kopie.referenz));
      ausgabe(`  kopiert: ${anzeige(kopie.referenz)} → ${kopie.name}`);
    } catch (fehler) {
      fehlgeschlagen.push({
        kurztitel: anzeige(kopie.referenz),
        meldung: fehler instanceof Error ? fehler.message : String(fehler),
      });
    }
  }
  for (const name of plan.zwischendateien) rmSync(join(plan.ziel, name));
  return { kopiert, fehlgeschlagen };
}

function planeKopie({ repository, auswahl, ziel }: KopierAuftrag): Plan {
  const zielordner = resolve(repository, ziel ?? STANDARD_KOPIERZIEL);
  pruefeAusgabeordner(repository, zielordner);
  const plan: Plan = {
    repository,
    ziel: zielordner,
    kopien: [],
    eingabefehler: [],
    vorhanden: new Map(),
    zwischendateien: [],
  };
  const normgeber =
    auswahl.art === 'breit'
      ? auswahl.normgeber
      : IMPORTINDEX_KATEGORIEN.filter((n) => auswahl.referenzen.some((r) => r.normgeber === n));
  const bestaende = new Map<ImportindexKategorie, LokalerBestand>(
    normgeber.map((n) => [n, liesGesetzesxmlBestand(repository, n)]),
  );
  for (const bestand of bestaende.values())
    for (const { pfad, grund } of bestand.ungeeignet)
      plan.eingabefehler.push({ kurztitel: pfad, meldung: grund });
  const referenzen =
    auswahl.art === 'explizit'
      ? auswahl.referenzen
      : auswahl.normgeber.flatMap((n) =>
          [...(bestaende.get(n)?.gesetze.values() ?? [])]
            .map((g) => g.referenz)
            .sort((a, b) =>
              kurztitelVergleichsform(a.kurztitel).localeCompare(
                kurztitelVergleichsform(b.kurztitel),
                'de',
              ),
            ),
        );
  const namen = new Set<string>();
  for (const referenz of referenzen) {
    const gesetz = bestaende
      .get(referenz.normgeber as ImportindexKategorie)
      ?.gesetze.get(gesetzesreferenzSchluessel(referenz));
    const [quelle, ...weitere] = gesetz?.dateien ?? [];
    const fehler = (meldung: string) =>
      plan.eingabefehler.push({ kurztitel: anzeige(referenz), meldung });
    if (!quelle) fehler('kein GesetzesXML vorhanden');
    else if (weitere.length) fehler(`mehrdeutiges GesetzesXML: ${gesetz?.dateien.join(', ')}`);
    else {
      const name = `${basename(quelle, '.xml')}_${referenz.normgeber}.xml`;
      const vergleich = kurztitelVergleichsform(name);
      if (namen.has(vergleich)) fehler(`Namenskollision im Ziel: ${name}`);
      else if (Buffer.byteLength(name) > 255) fehler(`Dateiname zu lang: ${name}`);
      else plan.kopien.push({ referenz: gesetz?.referenz ?? referenz, quelle, name });
      namen.add(vergleich);
    }
  }
  liesZielbestand(plan);
  return plan;
}

/** Erfasst erkannte Kopien; fremde oder nicht eindeutig zuzuordnende Inhalte brechen ab. */
function liesZielbestand(plan: Plan) {
  if (!pruefeEchtenPfad(plan.ziel)) return;
  for (const name of readdirSync(plan.ziel)) {
    const art = lstatSync(join(plan.ziel, name));
    const treffer = KOPIE.exec(name);
    const kurztitel = treffer?.[1] === undefined ? undefined : kurztitelAusStamm(treffer[1]);
    if (art.isFile() && ZWISCHENDATEI.test(name)) {
      plan.zwischendateien.push(name);
      continue;
    }
    if (!art.isFile() || !treffer?.[2] || kurztitel === undefined)
      throw new Error(
        `Ausgabeordner enthält fremden Inhalt; bitte prüfen: ${join(plan.ziel, name)}`,
      );
    const schluessel = gesetzesreferenzSchluessel({ normgeber: treffer[2], kurztitel });
    if (plan.vorhanden.has(schluessel))
      throw new Error(`Ausgabeordner enthält mehrdeutige Kopien: ${name}`);
    plan.vorhanden.set(schluessel, name);
  }
}

/** Atomarer Ersatz über eine Zwischendatei im Zielordner; eine alte Schreibweise wird entfernt. */
function schreibeKopie(plan: Plan, { referenz, quelle, name }: Kopie) {
  pruefeAusgabeordner(plan.repository, plan.ziel);
  if (!lstatSync(quelle).isFile()) throw new Error(`keine reguläre Datei: ${quelle}`);
  const zwischen = join(plan.ziel, `.gesetze-kopie-${Math.random().toString(36).slice(2)}.tmp`);
  try {
    copyFileSync(quelle, zwischen, constants.COPYFILE_EXCL);
    const alt = plan.vorhanden.get(gesetzesreferenzSchluessel(referenz));
    if (alt && alt !== name) rmSync(join(plan.ziel, alt));
    renameSync(zwischen, join(plan.ziel, name));
  } finally {
    rmSync(zwischen, { force: true });
  }
}
