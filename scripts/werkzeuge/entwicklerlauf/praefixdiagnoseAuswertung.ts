// praefixdiagnoseAuswertung.ts
// Aktion `praefixdiagnose`: lokale Ursachendiagnose gespeicherter unklarer Präfixbefunde der Auswahl;
// liest Präfixlisten und GesetzesXML und schreibt ausschließlich Berichte.
import { readFile, mkdir, writeFile } from 'node:fs/promises';
import { join, relative } from 'node:path';
import { createHash, randomUUID } from 'node:crypto';
import { SaxesParser } from 'saxes';
import { parseGesetzesXML } from '@/lib/darstellung/darstellung.index';
import {
  ermittlePraefixstruktur,
  hatAlphabetischenKontext,
  ordnePraefixstrukturNormEin,
  praefixstrukturDiagnosegruende,
} from '@/lib/domain/importindex/praefixstruktur';
import { gesetzesreferenzSchluessel } from '@/lib/domain/gesetz/gesetzesreferenz';
import type { Gesetzesreferenz } from '@/lib/domain/gesetz/gesetzTypes';
import { liesPraefixstrukturXml } from '@/lib/import/intern/praefixstruktur/praefixstrukturXml';
import { liesGesetzesxmlBestand, type LokalerBestand } from './gesetzeArbeitsbestand';
import type { AufgeloesteAuswahl } from './gesetzeAuswahl';

function fallgruppe(
  praefixstruktur: string | undefined,
  anzahl: Record<
    | 'Paragraphen'
    | 'Artikel'
    | 'Römische Zahlen'
    | 'Arabische Nummern'
    | 'Alphabetische Abschnitte'
    | 'Regeln'
    | 'Nummern'
    | 'sonstige Bezeichnungen',
    number
  >,
) {
  if (praefixstruktur === undefined) return 'Leerer importierter Inhalt';
  if (praefixstruktur !== 'unklar') return 'Aktuell eindeutig';
  const gruppen = Object.entries(anzahl)
    .filter(([, n]) => n > 0)
    .map(([name]) => name);
  if (!gruppen.length) return 'Keine zählbaren Normen';
  if (gruppen.length === 1 && gruppen[0] === 'sonstige Bezeichnungen')
    return 'Nur sonstige Bezeichnungen';
  return [...gruppen.slice(0, -1)].join(', ') + ' und ' + gruppen.at(-1);
}

export function untersuchePraefixstruktur(xml: string) {
  // Auch unter Node strikt prüfen: kein repariertes XML als erfolgreichen Befund ausgeben.
  new SaxesParser({ xmlns: true }).write(xml).close();
  const gesetz = parseGesetzesXML(xml);
  if (!gesetz) throw new Error('GesetzesXML konnte nicht gelesen werden.');
  const alphabetischerKontext = hatAlphabetischenKontext(
    gesetz.elemente.flatMap((el) => (el.typ === 'norm' ? [el.data] : [])),
  );
  const normen = gesetz.elemente.flatMap((el) =>
    el.typ === 'norm'
      ? [
          {
            xmlId: el.data.xmlId,
            bezeichnung: el.data.bezeichnung,
            titel: el.data.titel,
            status: el.data.status,
            gliederungsEbene: el.data.gliederungsEbene,
            einordnung: ordnePraefixstrukturNormEin(el.data, alphabetischerKontext),
          },
        ]
      : [],
  );
  const anzahl = (gruppe: (typeof normen)[number]['einordnung']) =>
    normen.filter((n) => n.einordnung === gruppe).length;
  const paragraphen = anzahl('paragraph');
  const artikel = anzahl('artikel');
  const roemisch = anzahl('roemisch');
  const sonstige = anzahl('sonstige');
  const regel = anzahl('regel');
  const nummer = anzahl('nummer');
  const arabisch = anzahl('arabisch');
  const alphabetisch = anzahl('alphabetisch');
  const gezaehlt =
    paragraphen + artikel + roemisch + regel + nummer + arabisch + alphabetisch + sonstige;
  const { praefixstruktur, diagnosegrund, ermittlungsstatus } = ermittlePraefixstruktur(gesetz);
  return {
    kurztitel: gesetz.kurztitel,
    langtitel: gesetz.langtitel,
    normgeber: gesetz.normgeber,
    praefixstruktur,
    ermittlungsstatus,
    gruppe: fallgruppe(praefixstruktur, {
      Paragraphen: paragraphen,
      Artikel: artikel,
      'Römische Zahlen': roemisch,
      'Arabische Nummern': arabisch,
      'Alphabetische Abschnitte': alphabetisch,
      Regeln: regel,
      Nummern: nummer,
      'sonstige Bezeichnungen': sonstige,
    }),
    diagnosegrund,
    hatGliederungsartikel: gesetz.hatGliederungsartikel,
    gezaehlt,
    paragraphen,
    artikel,
    roemisch,
    arabisch,
    alphabetisch,
    regel,
    nummer,
    sonstige,
    ausgeschlossen: anzahl('ausgeschlossen'),
    erwaegungsgruende: anzahl('erwaegungsgrund'),
    normen,
    ueberschriften: gesetz.elemente.flatMap((el) =>
      el.typ === 'ueberschrift'
        ? [
            {
              xmlId: el.data.xmlId,
              bezeichnung: el.data.bezeichnung,
              titel: el.data.titel,
            },
          ]
        : [],
    ),
  };
}

type Befund = ReturnType<typeof untersuchePraefixstruktur>;
interface Fall {
  normgeber: 'de-bund' | 'de-bw';
  kurztitel: string;
  gruppe: string;
  datei?: string;
  sha256?: string;
  fehler?: string;
  befund?: Befund;
}

function haeufigkeiten(werte: string[]) {
  const zahlen = new Map<string, number>();
  for (const wert of werte) zahlen.set(wert, (zahlen.get(wert) ?? 0) + 1);
  return [...zahlen].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0], 'de'));
}

function bezeichnungen(fall: Fall, gruppe: string) {
  return (fall.befund?.normen ?? [])
    .filter((n) => n.einordnung === gruppe)
    .map((n) => n.bezeichnung);
}

function tabelle(faelle: Fall[]) {
  const zeilen: unknown[][] = [
    [
      'Normgeber',
      'Kurztitel',
      'Fallgruppe',
      'Diagnosegrund',
      'Gespeichert',
      'Aktuell',
      'Gezählt',
      'Paragraphen',
      'Artikel',
      'Römisch',
      'Arabisch',
      'Alphabetisch',
      'Regel',
      'Nummer',
      'Ermittlungsstatus',
      'Sonstige',
      'Ausgeschlossen',
      'Erwägungsgründe',
      'Sonstige Bezeichnungen',
      'Ausgeschlossene Bezeichnungen',
      'Datei',
      'Fehler',
    ],
  ];
  for (const f of faelle) {
    const b = f.befund;
    zeilen.push([
      f.normgeber,
      f.kurztitel,
      f.gruppe,
      f.fehler ? 'dateifehler' : b?.diagnosegrund,
      'unklar',
      b?.ermittlungsstatus ?? b?.praefixstruktur,
      b?.gezaehlt,
      b?.paragraphen,
      b?.artikel,
      b?.roemisch,
      b?.arabisch,
      b?.alphabetisch,
      b?.regel,
      b?.nummer,
      b?.ermittlungsstatus,
      b?.sonstige,
      b?.ausgeschlossen,
      b?.erwaegungsgruende,
      bezeichnungen(f, 'sonstige').join(' | '),
      bezeichnungen(f, 'ausgeschlossen').join(' | '),
      f.datei,
      f.fehler,
    ]);
  }
  return (
    '\uFEFF' +
    zeilen
      .map((zeile) =>
        zeile.map((feld) => `"${String(feld ?? '').replaceAll('"', '""')}"`).join(';'),
      )
      .join('\n') +
    '\n'
  );
}

function zusammenfassung(
  faelle: Fall[],
  bestand: {
    normgeber: string;
    gesamt: number;
    unklar: number;
    ausgewaehlt: number;
    leer: number;
  }[],
) {
  const zeilen = [
    '# Diagnose der unklaren Präfixstrukturen',
    '',
    'Nur gespeicherte `unklar`-Einträge der Auswahl werden untersucht. Die bestehenden Parser und Erkennungsregeln werden unverändert verwendet.',
    '',
    'Die Fallgruppen erklären das Rechenergebnis, noch nicht dessen fachliche Richtigkeit. Ohne ursprüngliche Quelldateien lässt sich ein Importfehler nicht abschließend von einer Besonderheit der Quelle unterscheiden.',
    '',
    '`belege.json` enthält alle Normbezeichnungen des Darstellungsmodells mit XML-ID, Einordnung und gegebenenfalls Titel, Status und Gliederungsebene. Inhaltsübersichten kann bereits der bestehende Parser auslassen. `faelle.csv` enthält eine Zeile je unklarem Eintrag. SHA-256-Werte in den Belegen identifizieren die untersuchten Dateien.',
    '',
    '| Normgeber | Einträge insgesamt | Gespeichert unklar | Davon ausgewählt | Leer |',
    '|---|---:|---:|---:|---:|',
    ...bestand.map(
      (b) => `| ${b.normgeber} | ${b.gesamt} | ${b.unklar} | ${b.ausgewaehlt} | ${b.leer} |`,
    ),
    '',
    '| Fallgruppe | Bund | BW |',
    '|---|---:|---:|',
    ...haeufigkeiten(faelle.map((f) => f.gruppe)).map(
      ([gruppe]) =>
        `| ${gruppe} | ${faelle.filter((f) => f.gruppe === gruppe && f.normgeber === 'de-bund').length} | ${faelle.filter((f) => f.gruppe === gruppe && f.normgeber === 'de-bw').length} |`,
    ),
    '',
    '## Diagnosegründe',
    '',
    'Die Gründe beschreiben automatisch feststellbare Befunde im Darstellungsmodell. Sie behaupten keine anhand der Originalquelle geprüfte Ursache. Bei mehreren erkannten Präfixarten hat „gemischte-praefixe“ Vorrang; zusätzliche sonstige Bezeichnungen bleiben in den Belegen sichtbar.',
    '',
    '| Diagnosegrund | Bedeutung | Bund | BW |',
    '|---|---|---:|---:|',
    ...Object.entries(praefixstrukturDiagnosegruende).map(
      ([grund, text]) =>
        `| ${grund} | ${text} | ${faelle.filter((f) => f.normgeber === 'de-bund' && f.befund?.diagnosegrund === grund).length} | ${faelle.filter((f) => f.normgeber === 'de-bw' && f.befund?.diagnosegrund === grund).length} |`,
    ),
    '',
  ];
  for (const { normgeber } of bestand) {
    const auswahl = faelle.filter((f) => f.normgeber === normgeber);
    const ohneNormen = auswahl.filter((f) => f.befund?.normen.length === 0);
    const leer = ohneNormen.filter((f) => f.befund?.ueberschriften.length === 0);
    const schlussformel = auswahl.filter(
      (f) =>
        (f.befund?.paragraphen ?? 0) + (f.befund?.artikel ?? 0) > 0 &&
        f.befund?.praefixstruktur === 'unklar' &&
        bezeichnungen(f, 'sonstige').length > 0 &&
        bezeichnungen(f, 'sonstige').every((b) => b === 'Schlußformel'),
    );
    zeilen.push(
      `## ${normgeber}: vertiefende Zählungen`,
      '',
      `- Keine Normen und keine Überschriften im Darstellungsmodell: ${leer.length}. Beispiele: ${leer
        .slice(0, 3)
        .map((f) => f.kurztitel)
        .join(', ')}.`,
      `- Keine Normen, aber Überschriften: ${ohneNormen.length - leer.length}.`,
      `- Paragraphen oder Artikel vorhanden; einzige sonstige Bezeichnung „Schlußformel“: ${schlussformel.length}.`,
      `- Aktuell abweichend von gespeichertem „unklar“: ${auswahl.filter((f) => f.gruppe === 'Aktuell eindeutig').length}.`,
      `- Dateifehler: ${auswahl.filter((f) => f.fehler).length}.`,
      '',
    );
    zeilen.push(`## ${normgeber}: Beispiele nach Fallgruppe`, '');
    for (const [gruppe, zahl] of haeufigkeiten(auswahl.map((f) => f.gruppe))) {
      const beispiele = auswahl.filter((f) => f.gruppe === gruppe).slice(0, 5);
      zeilen.push(
        `### ${gruppe} (${zahl})`,
        '',
        ...beispiele.map(
          (f) =>
            `- ${f.kurztitel}: ${f.befund ? `${f.befund.paragraphen} Paragraphen, ${f.befund.artikel} Artikel, ${f.befund.roemisch} römische Zahlen, ${f.befund.arabisch} arabische Nummern, ${f.befund.alphabetisch} alphabetische Abschnitte, ${f.befund.regel} Regeln, ${f.befund.nummer} Nummern, ${f.befund.sonstige} sonstige; Bezeichnungen: ${JSON.stringify(bezeichnungen(f, 'sonstige').slice(0, 8))}; ausgeschlossen: ${JSON.stringify(bezeichnungen(f, 'ausgeschlossen').slice(0, 8))}` : f.fehler}`,
        ),
        '',
      );
    }
    zeilen.push(
      '### Häufigste sonstige Bezeichnungen (Normvorkommen)',
      '',
      ...haeufigkeiten(auswahl.flatMap((f) => bezeichnungen(f, 'sonstige')))
        .slice(0, 25)
        .map(([name, zahl]) => `- ${JSON.stringify(name)}: ${zahl}`),
      '',
    );
  }
  return zeilen.join('\n');
}

const hash = (xml: string) => createHash('sha256').update(xml).digest('hex');

type Diagnosenormgeber = 'de-bund' | 'de-bw';
const DIAGNOSENORMGEBER: readonly Diagnosenormgeber[] = ['de-bund', 'de-bw'];
const istDiagnosenormgeber = (normgeber: string): normgeber is Diagnosenormgeber =>
  (DIAGNOSENORMGEBER as readonly string[]).includes(normgeber);
const referenztext = (ref: Gesetzesreferenz) => `${ref.normgeber}:${ref.kurztitel}`;

/** Aufgelöster Aufruf von `npm run gesetze -- praefixdiagnose`. */
export interface Praefixdiagnoseaufruf {
  repository: string;
  auswahl: AufgeloesteAuswahl;
  vorschau?: boolean;
  debug?: boolean;
}

/**
 * Beschränkt die Auswahl auf Bund/BW. EU in gemischter Auswahl liegt außerhalb des Umfangs;
 * eine ausschließliche EU-Auswahl wird abgelehnt.
 */
function grenzeAuswahlEin(auswahl: AufgeloesteAuswahl) {
  const referenzen = auswahl.art === 'explizit' ? auswahl.referenzen : undefined;
  const ausserhalb = referenzen?.filter((ref) => !istDiagnosenormgeber(ref.normgeber)) ?? [];
  const normgeber = DIAGNOSENORMGEBER.filter((ng) =>
    referenzen ? referenzen.some((ref) => ref.normgeber === ng) : auswahl.normgeber.includes(ng),
  );
  if (!normgeber.length)
    throw new Error('Die Präfixdiagnose unterstützt nur de-bund und de-bw; EU-Auswahl abgelehnt.');
  const gewaehlt = referenzen && new Set(referenzen.map(gesetzesreferenzSchluessel));
  return { normgeber, ausserhalb, gewaehlt, referenzen };
}

async function untersucheEintrag(
  bestand: LokalerBestand,
  normgeber: Diagnosenormgeber,
  kurztitel: string,
  repository: string,
): Promise<Fall> {
  const fall: Fall = { normgeber, kurztitel, gruppe: 'Dateifehler' };
  try {
    const dateien =
      bestand.gesetze.get(gesetzesreferenzSchluessel({ normgeber, kurztitel }))?.dateien ?? [];
    if (dateien.length !== 1) throw new Error(`${dateien.length} zuordenbare Arbeitsdateien.`);
    fall.datei = relative(repository, dateien[0]!);
    const gesetz = await readFile(dateien[0]!, 'utf8');
    fall.sha256 = hash(gesetz);
    const befund = untersuchePraefixstruktur(gesetz);
    if (befund.kurztitel !== kurztitel || befund.normgeber !== normgeber)
      throw new Error('Gesetzesreferenz in Arbeitsdatei weicht vom Listeneintrag ab.');
    fall.befund = befund;
    fall.gruppe = befund.gruppe;
  } catch (fehler) {
    fall.fehler = fehler instanceof Error ? fehler.message : String(fehler);
  }
  return fall;
}

function meldeFehlendeEingaben(
  geplant: { normgeber: Diagnosenormgeber; kurztitel: string; bestand: LokalerBestand }[],
  melde: (zeile: string) => void,
) {
  for (const { normgeber, kurztitel, bestand } of geplant) {
    const anzahl =
      bestand.gesetze.get(gesetzesreferenzSchluessel({ normgeber, kurztitel }))?.dateien.length ??
      0;
    if (anzahl === 0) melde(`  fehlt: ${normgeber}:${kurztitel}: kein GesetzesXML`);
    else if (anzahl > 1) melde(`  mehrdeutig: ${normgeber}:${kurztitel}: ${anzahl} Dateien`);
  }
  melde('Kein Bericht in der Vorschau.');
}

/** Liest die Präfixlisten der Auswahl und ordnet die ausgewählten unklaren Befunde ihren Dateien zu. */
async function planeDiagnose(
  aufruf: Praefixdiagnoseaufruf,
  auswahlNormgeber: Diagnosenormgeber[],
  gewaehlt: Set<string> | undefined,
) {
  const { repository } = aufruf;
  const bestand = [];
  const listen = [];
  const geplant: { normgeber: Diagnosenormgeber; kurztitel: string; bestand: LokalerBestand }[] =
    [];
  const mitBefund = new Set<string>();
  for (const normgeber of auswahlNormgeber) {
    const listenpfad = join('docs/daten/praefixstrukturen', `${normgeber}.xml`);
    if (aufruf.debug)
      melde(`Lese Präfixliste ${listenpfad} und arbeitsdaten/gesetzesxml/${normgeber}/`);
    const xml = await readFile(join(repository, listenpfad), 'utf8');
    const liste = liesPraefixstrukturXml(xml, normgeber);
    listen.push({
      datei: listenpfad,
      sha256: hash(xml),
      verarbeitungszeit: liste.verarbeitungszeit,
    });
    const unklar = liste.eintraege.filter((e) => e.praefixstruktur === 'unklar');
    const ausgewaehlt = unklar.filter(
      (e) =>
        !gewaehlt ||
        gewaehlt.has(gesetzesreferenzSchluessel({ normgeber, kurztitel: e.kurztitel })),
    );
    bestand.push({
      normgeber,
      gesamt: liste.eintraege.length,
      unklar: unklar.length,
      ausgewaehlt: ausgewaehlt.length,
      leer: liste.eintraege.filter((e) => e.ermittlungsstatus === 'leer').length,
    });
    const dateien = ausgewaehlt.length
      ? liesGesetzesxmlBestand(repository, normgeber)
      : { gesetze: new Map(), ungeeignet: [] };
    for (const eintrag of ausgewaehlt) {
      mitBefund.add(gesetzesreferenzSchluessel({ normgeber, kurztitel: eintrag.kurztitel }));
      geplant.push({ normgeber, kurztitel: eintrag.kurztitel, bestand: dateien });
    }
  }
  return { bestand, listen, geplant, mitBefund };
}

/**
 * Untersucht die gespeicherten `unklar`-Befunde der Auswahl; liest Präfixlisten und GesetzesXML und
 * schreibt ausschließlich Berichte (in der Vorschau keine). Unterscheidet sich von der Aktion
 * `praefixstrukturen`, die Befunde ermittelt und speichert.
 */
export async function fuehrePraefixdiagnoseAus(
  aufruf: Praefixdiagnoseaufruf,
  melde: (zeile: string) => void = () => {},
) {
  const { repository } = aufruf;
  const {
    normgeber: auswahlNormgeber,
    ausserhalb,
    gewaehlt,
    referenzen,
  } = grenzeAuswahlEin(aufruf.auswahl);
  for (const ref of ausserhalb) melde(`außerhalb des Umfangs: ${referenztext(ref)}`);
  const faelle: Fall[] = [];
  const { bestand, listen, geplant, mitBefund } = await planeDiagnose(
    aufruf,
    auswahlNormgeber,
    gewaehlt,
  );
  const ohneBefund = (referenzen ?? []).filter(
    (ref) => istDiagnosenormgeber(ref.normgeber) && !mitBefund.has(gesetzesreferenzSchluessel(ref)),
  );
  melde(`Ausgewählte unklare Befunde: ${geplant.length}`);
  for (const ref of ohneBefund) melde(`ohne unklaren Befund (kein Fehler): ${referenztext(ref)}`);
  if (aufruf.vorschau) {
    meldeFehlendeEingaben(geplant, melde);
    return { faelle };
  }
  for (const normgeber of auswahlNormgeber) {
    const eintraege = geplant.filter((g) => g.normgeber === normgeber);
    for (const [index, { kurztitel, bestand: dateien }] of eintraege.entries()) {
      faelle.push(await untersucheEintrag(dateien, normgeber, kurztitel, repository));
      if ((index + 1) % 100 === 0)
        melde(`${normgeber}: ${index + 1}/${eintraege.length} untersucht`);
    }
    melde(`${normgeber}: ${eintraege.length}/${eintraege.length} untersucht`);
  }
  const berichtsbasis = join(repository, 'arbeitsdaten/berichte/diagnose');
  await mkdir(berichtsbasis, { recursive: true });
  const zeit = new Date().toISOString().replaceAll(':', '-').toLowerCase();
  const ziel = join(berichtsbasis, `${zeit}-${randomUUID()}`);
  await mkdir(ziel);
  await writeFile(
    join(ziel, 'belege.json'),
    JSON.stringify(
      {
        erstellt: new Date().toISOString(),
        auswahl: {
          ausgewaehlt: faelle.length,
          ausserhalbDesUmfangs: ausserhalb,
          ohneUnklarenBefund: ohneBefund,
        },
        listen,
        bestand,
        faelle,
      },
      null,
      2,
    ) + '\n',
  );
  await writeFile(join(ziel, 'faelle.csv'), tabelle(faelle));
  await writeFile(join(ziel, 'zusammenfassung.md'), zusammenfassung(faelle, bestand));
  melde(`Bericht: ${relative(repository, ziel)}`);
  return { ziel, faelle };
}

/** Aktion `praefixdiagnose` von `npm run gesetze`; Exitcode 1 bei fehlenden oder unlesbaren Dateien. */
export async function praefixdiagnose(
  aufruf: Praefixdiagnoseaufruf,
  ausgabe: (zeile: string) => void,
): Promise<number> {
  const { faelle } = await fuehrePraefixdiagnoseAus(aufruf, ausgabe);
  if (!faelle.some((fall) => fall.fehler)) return 0;
  ausgabe('Dateifehler im Bericht; Auswertung ist unvollständig.');
  return 1;
}
