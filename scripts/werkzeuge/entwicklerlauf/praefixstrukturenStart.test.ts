// @vitest-environment jsdom
// praefixstrukturenStart.test.ts
// Aktion `npm run gesetze -- praefixstrukturen` mit echter Planung, Listenarchivierung und
// Auftragsdatei in einem temporären Repository; der Appstart ist ersetzt.
import {
  existsSync,
  mkdirSync,
  mkdtempSync,
  readdirSync,
  readFileSync,
  realpathSync,
  rmSync,
  statSync,
  writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { afterEach, beforeEach, expect, it } from 'vitest';
import { importindexFixture } from '@/test/import/europaImportFixtures';
import type { Auftragsdatei } from './gesetzePlanung';
import { liesGesetzeAufruf } from './gesetzeArgumente';
import { loeseAuswahlAuf } from './gesetzeAuswahl';
import { planeArchivierung } from './gesetzeArchiv';
import { ermittlePraefixstrukturen, type AppStarter } from './gesetzeStart';
import { entfernePraefixlistenEintraege, praefixlistenKurztitel } from './praefixstrukturenPlanung';

const gesetz = (k: string) =>
  `<gesetz><kurztitel>${k}</kurztitel><langtitel>Gesetz ${k}</langtitel><abrufkennung>${k.toLowerCase()}</abrufkennung></gesetz>`;
const quellen = {
  importindexBund: importindexFixture(
    'de-bund',
    ['GG', 'BGB', 'StGB', 'VwGO', 'ZPO', 'HGB', 'AO'].map(gesetz).join(''),
  ),
  importindexBW: importindexFixture('de-bw', gesetz('LBO')),
  europaKuratiert: JSON.stringify([
    { celex: '32016R0679', kurztitel: 'DSGVO', langtitel: 'Datenschutz' },
  ]),
};
const BEFUNDE = [
  '<gesetz praefixstruktur="artikel">GG</gesetz>',
  '<gesetz ermittlungsstatus="leer">HGB</gesetz>',
  '<gesetz praefixstruktur="roemisch">VwGO</gesetz>',
  '<gesetz>AO</gesetz>',
];
const liste = (normgeber: string, eintraege: string[]) =>
  `<?xml version="1.0" encoding="UTF-8"?>\n<praefixstrukturen version="1"><infos><verarbeitungszeit>2026-10-25T00:00:00Z</verarbeitungszeit><normgeber>${normgeber}</normgeber></infos><inhalt>${eintraege.join('')}</inhalt></praefixstrukturen>`;

let repository: string;
let zeilen: string[];
let auftraege: Auftragsdatei[];
const pfad = (relativ: string) => join(repository, relativ);
const schreibe = (relativ: string, inhalt: string) => {
  mkdirSync(dirname(pfad(relativ)), { recursive: true });
  writeFileSync(pfad(relativ), inhalt);
};
const lies = (relativ: string) => readFileSync(pfad(relativ), 'utf8');
const BUND = 'docs/daten/praefixstrukturen/de-bund.xml';
const archivordner = () => pfad('arbeitsdaten/archiv');
const archive = () =>
  existsSync(archivordner()) ? readdirSync(archivordner()).filter((n) => !n.endsWith('.json')) : [];
const geplant = () =>
  auftraege.flatMap((a) => a.gesetze.map((g) => `${a.normgeber}:${g.kurztitel}`));
const befunde = (normgeber = 'de-bund') =>
  praefixlistenKurztitel(
    lies(`docs/daten/praefixstrukturen/${normgeber}.xml`),
    normgeber as 'de-bund',
  );
/** Alle Dateien unter einem Ordner mit Inhalt (für „unverändert“). */
const stand = (relativ: string) =>
  Object.fromEntries(
    (readdirSync(pfad(relativ), { recursive: true }) as string[])
      .map((n) => join(relativ, n))
      .filter((n) => statSync(pfad(n)).isFile())
      .map((n) => [n, lies(n)]),
  );

type Antwort = (a: Auftragsdatei) => { gescheitert?: string[]; exitcode?: number };
/** Ersetzter Appstart: ergänzt die Befunde der geplanten Gesetze in der Liste und antwortet. */
const app =
  (antwort: Antwort = () => ({})): AppStarter =>
  async (datei) => {
    const a = JSON.parse(readFileSync(datei, 'utf8')) as Auftragsdatei;
    auftraege.push(a);
    const { gescheitert = [], exitcode } = antwort(a);
    const gespeichert = a.gesetze.filter((g) => !gescheitert.includes(g.kurztitel));
    const listenpfad = `docs/daten/praefixstrukturen/${a.normgeber}.xml`;
    const bisher = existsSync(pfad(listenpfad)) ? lies(listenpfad) : liste(a.normgeber, []);
    schreibe(
      listenpfad,
      bisher.replace(
        '</inhalt>',
        `${gespeichert.map((g) => `<gesetz praefixstruktur="roemisch">${g.kurztitel}</gesetz>`).join('')}</inhalt>`,
      ),
    );
    writeFileSync(
      datei.replace(/\.json$/, '.antwort.json'),
      JSON.stringify({
        kennung: a.kennung,
        normgeber: a.normgeber,
        abgeschlossen: true,
        bericht: {
          gespeicherteGesetze: gespeichert.map((g) => g.kurztitel),
          teilerfolge: [],
          fehlgeschlagen: gescheitert.map((kurztitel) => ({ kurztitel, meldung: 'ungültig' })),
        },
      }),
    );
    return exitcode ?? (gescheitert.length ? 1 : 0);
  };
async function lauf(argumente: string[], starter = app()) {
  const aufruf = liesGesetzeAufruf(['praefixstrukturen', ...argumente]);
  if (aufruf.art !== 'auftrag') throw new Error('kein Auftrag');
  zeilen = [];
  return ermittlePraefixstrukturen(
    {
      ...aufruf,
      repository,
      quellen,
      auswahl: loeseAuswahlAuf(aufruf.auswahl, repository),
      aufrufauswahl: aufruf.auswahl,
    },
    starter,
    (z) => zeilen.push(z),
  );
}

beforeEach(() => {
  repository = realpathSync(mkdtempSync(join(tmpdir(), 'lexlata-praefixstrukturen-')));
  auftraege = [];
  schreibe(BUND, liste('de-bund', BEFUNDE));
  for (const k of ['GG', 'HGB', 'bgb', 'StGB', 'ZPO'])
    schreibe(`arbeitsdaten/gesetzesxml/de-bund/${k}.xml`, `XML ${k}`);
  schreibe('arbeitsdaten/gesetzesxml/de-bw/LBO.xml', 'XML LBO');
  schreibe('arbeitsdaten/gesetzesxml/eu/DSGVO.xml', 'XML DSGVO');
  schreibe('arbeitsdaten/quelldateien/de-bund/BGB.xml', 'Quelle BGB');
});
afterEach(() => rmSync(repository, { recursive: true, force: true }));

it('P5-A3: Vorschau plant nur Lücken mit GesetzesXML, ohne Appstart und ohne Änderung', async () => {
  const vorher = { ...stand('arbeitsdaten'), [BUND]: lies(BUND) };
  expect(await lauf(['alle', '--vorschau'])).toBe(0);
  expect(auftraege).toEqual([]);
  expect(zeilen[0]).toBe('Präfixstrukturen ermitteln (Vorschau)');
  expect(zeilen).toEqual(
    expect.arrayContaining([
      '  vorhanden: de-bund:GG',
      '  vorhanden: de-bund:HGB',
      '  geplant: de-bund:BGB',
      '  geplant: de-bund:StGB',
      '  geplant: de-bund:ZPO',
      '  geplant: de-bw:LBO',
    ]),
  );
  expect(zeilen.join('\n')).not.toContain('DSGVO');
  expect({ ...stand('arbeitsdaten'), [BUND]: lies(BUND) }).toEqual(vorher);
  expect(existsSync(pfad('docs/daten/praefixstrukturen/de-bw.xml'))).toBe(false);
});

it('P5-A1: ergänzt nur Lücken; vorhandene Befunde aller Statusarten bleiben unverändert', async () => {
  const quellenVorher = stand('arbeitsdaten');
  expect(await lauf(['de-bund'])).toBe(0);
  expect(auftraege).toEqual([
    {
      kennung: expect.any(String),
      aktion: 'praefixstrukturen',
      normgeber: 'de-bund',
      gesetze: ['BGB', 'StGB', 'ZPO'].map((k) => ({
        kurztitel: k,
        langtitel: `Gesetz ${k}`,
        abrufkennung: k.toLowerCase(),
        dateien: { gesetzesxml: k === 'BGB' ? 'bgb' : k },
      })),
    },
  ]);
  for (const befund of BEFUNDE) expect(lies(BUND)).toContain(befund);
  expect(zeilen.at(-1)).toContain('Gespeichert: 3');
  // P5-A3: Quellen und GesetzesXML unverändert, Auftragsdateien entfernt.
  const nachher = stand('arbeitsdaten');
  for (const [datei, inhalt] of Object.entries(quellenVorher)) expect(nachher[datei]).toBe(inhalt);
  expect(readdirSync(pfad('arbeitsdaten/auftraege'))).toEqual([]);
  // Erneuter Standardlauf: nichts mehr zu tun.
  auftraege = [];
  expect(await lauf(['de-bund'])).toBe(0);
  expect(auftraege).toEqual([]);
});

it('P5-A1: --anzahl begrenzt global; vorhandene zählen nicht', async () => {
  expect(await lauf(['alle', '--anzahl', '2'])).toBe(0);
  expect(geplant()).toEqual(['de-bund:BGB', 'de-bund:StGB']);
  expect(zeilen).toEqual(
    expect.arrayContaining(['  zurückgestellt: de-bund:ZPO', '  zurückgestellt: de-bw:LBO']),
  );
});

it('P5-A1: EU einer gemischten Auswahl ist außerhalb des Umfangs; reine EU-Auswahl abgelehnt', async () => {
  expect(await lauf(['de-bund:ZPO', 'eu:DSGVO'])).toBe(0);
  expect(zeilen).toContain('  außerhalb des Umfangs: eu:DSGVO');
  expect(geplant()).toEqual(['de-bund:ZPO']);
  await expect(lauf(['eu:DSGVO'])).rejects.toThrow(/nur für de-bund und de-bw/);
  await expect(lauf(['eu'])).rejects.toThrow(/nur für de-bund und de-bw/);
});

it('P5-A1: vorhandener Befund trotz fehlendem XML, fehlende Eingabe und unbekannter Indexeintrag', async () => {
  rmSync(pfad('arbeitsdaten/gesetzesxml/de-bund/GG.xml'));
  expect(await lauf(['de-bund:GG', 'de-bund:VwGO', 'de-bund:AO', 'de-bund:ZPO'])).toBe(0);
  expect(zeilen).toEqual(
    expect.arrayContaining([
      '  vorhanden: de-bund:GG',
      '  vorhanden: de-bund:VwGO',
      '  vorhanden: de-bund:AO',
      '  geplant: de-bund:ZPO',
    ]),
  );
  // Explizit gewählt, ohne Befund und ohne GesetzesXML: fehlende Eingabe, Exit 1.
  auftraege = [];
  rmSync(pfad('arbeitsdaten/gesetzesxml/de-bund/bgb.xml'));
  expect(await lauf(['de-bund:BGB', 'de-bw:LBO'])).toBe(1);
  expect(zeilen).toContain('  nicht ermittelt: de-bund:BGB: GesetzesXML fehlt');
  expect(geplant()).toEqual(['de-bw:LBO']);
  await expect(lauf(['de-bund:Unbekannt'])).rejects.toThrow(/Nicht im Bestand: de-bund:Unbekannt/);
});

it('P5-A3: Fehler bei der Auswertung oder widersprüchlicher Exitcode führen zu Exit 1', async () => {
  expect(
    await lauf(
      ['de-bund'],
      app(() => ({ gescheitert: ['StGB'] })),
    ),
  ).toBe(1);
  expect(zeilen).toContain('  nicht ermittelt: de-bund:StGB: ungültig');
  expect(await befunde()).not.toContain('StGB');
  auftraege = [];
  expect(
    await lauf(
      ['de-bund'],
      app(() => ({ exitcode: 1 })),
    ),
  ).toBe(1);
  expect(zeilen).toContain(
    '  nicht ermittelt: de-bund:StGB: Exitcode 1 widerspricht der Abschlussantwort',
  );
});

it('P5-A3: unlesbare Liste bricht vor jeder Änderung ab', async () => {
  schreibe(BUND, '<kaputt');
  await expect(lauf(['de-bund', '--neu'])).rejects.toThrow(/Präfixliste nicht lesbar/);
  expect(auftraege).toEqual([]);
  expect(archive()).toEqual([]);
  expect(lies(BUND)).toBe('<kaputt');
});

it('P5-A2: --neu sichert die ganze Liste und entfernt nur ausgewählte Einträge vor der Auswertung', async () => {
  const bisher = lies(BUND);
  let listeBeimStart = '';
  expect(
    await lauf(
      ['de-bund:GG', 'de-bund:HGB', 'de-bund:ZPO', '--neu'],
      app((a) => {
        listeBeimStart = lies(BUND);
        return a.gesetze.some((g) => g.kurztitel === 'HGB') ? { gescheitert: ['HGB'] } : {};
      }),
    ),
  ).toBe(1);
  const [archiv] = archive();
  expect(lies(`arbeitsdaten/archiv/${archiv}/docs/daten/praefixstrukturen/de-bund.xml`)).toBe(
    bisher,
  );
  expect(existsSync(join(archivordner(), 'ausstehend.json'))).toBe(false);
  // Vor der Auswertung: GG und HGB entfernt, übrige Befunde unverändert.
  expect(listeBeimStart).not.toContain('>GG<');
  expect(listeBeimStart).not.toContain('>HGB<');
  expect(listeBeimStart).toContain(BEFUNDE[2]);
  expect(listeBeimStart).toContain(BEFUNDE[3]);
  expect(geplant()).toEqual(['de-bund:GG', 'de-bund:HGB', 'de-bund:ZPO']);
  expect(lies(BUND)).toContain('<gesetz praefixstruktur="roemisch">GG</gesetz>');
  expect(lies(BUND)).not.toContain('>HGB<');
  // Erneuter Standardlauf nach Teilabschluss ergänzt nur die Lücke.
  auftraege = [];
  expect(await lauf(['de-bund:GG', 'de-bund:HGB', 'de-bund:ZPO'])).toBe(0);
  expect(geplant()).toEqual(['de-bund:HGB']);
  expect(archive()).toHaveLength(1);
});

/** Unterbrochene Archivierung nach der Sicherung, vor der Entfernung. */
function unterbrich(auswahl: string[], entfernen: string[], sicherung: string) {
  const aufruf = liesGesetzeAufruf(['praefixstrukturen', ...auswahl, '--neu']);
  if (aufruf.art !== 'auftrag') throw new Error('kein Auftrag');
  const auftrag = planeArchivierung(
    repository,
    'praefixstrukturen',
    aufruf.auswahl,
    [],
    [{ datei: pfad(BUND), entfernen }],
  );
  schreibe('arbeitsdaten/archiv/ausstehend.json', JSON.stringify(auftrag));
  schreibe(`${auftrag.archiv}/docs/daten/praefixstrukturen/de-bund.xml`, sicherung);
  return auftrag;
}

it('P5-A2: Wiederholung nach Abbruch zwischen Sicherung und Entfernung überschreibt die Sicherung nicht', async () => {
  const auftrag = unterbrich(['de-bund:GG'], ['GG'], 'SICHERUNG');
  // Andere verändernde Aufrufe sind gesperrt, die Vorschau meldet den Zustand.
  await expect(lauf(['de-bund:GG'])).rejects.toThrow(/Archivierung ist unterbrochen/);
  expect(await lauf(['de-bund:GG', '--neu', '--vorschau'])).toBe(0);
  expect(zeilen.join('\n')).toContain('Unterbrochene Archivierung wird abgeschlossen');
  expect(lies(BUND)).toContain('>GG<');
  expect(await lauf(['de-bund:GG', '--neu'])).toBe(0);
  expect(lies(`${auftrag.archiv}/docs/daten/praefixstrukturen/de-bund.xml`)).toBe('SICHERUNG');
  expect(archive()).toHaveLength(1);
  expect(geplant()).toEqual(['de-bund:GG']);
  for (const befund of BEFUNDE.slice(1)) expect(lies(BUND)).toContain(befund);
  expect(existsSync(join(archivordner(), 'ausstehend.json'))).toBe(false);
});

it('P5-A2: geänderte Auswahl: alter Vorgang abgeschlossen, weiterer Befund in Zusatzarchiv', async () => {
  schreibe('liste.xml', grundbestand(['GG']));
  const auftrag = unterbrich(['--liste', 'liste.xml'], ['GG'], lies(BUND));
  schreibe('liste.xml', grundbestand(['HGB']));
  expect(await lauf(['--liste', 'liste.xml', '--neu'])).toBe(0);
  expect(zeilen).toEqual(
    expect.arrayContaining([
      '  Archivierungsumfang geändert: weitere vorhandene Ergebnisse der aktuellen Auswahl.',
      expect.stringMatching(/archiviert: docs\/daten\/praefixstrukturen\/de-bund.xml .*HGB/),
    ]),
  );
  expect(archive()).toHaveLength(2);
  expect(lies(`${auftrag.archiv}/docs/daten/praefixstrukturen/de-bund.xml`)).toContain('>GG<');
  // Abgewähltes GG bleibt im Archiv und wird nicht ausgewertet.
  expect(befunde()).not.toContain('GG');
  expect(geplant()).toEqual(['de-bund:HGB']);
});

it('liest alle Befunde und entfernt nur die genannten Einträge idempotent', () => {
  const xml = liste('de-bund', [
    '<gesetz>A</gesetz>',
    '<gesetz praefixstruktur="artikel">B</gesetz>',
    '<gesetz ermittlungsstatus="leer">C</gesetz>',
    '<gesetz praefixstruktur="roemisch">D</gesetz>',
    '<gesetz ermittlungsstatus="leer">OhneDatei</gesetz>',
  ]);
  expect(praefixlistenKurztitel(xml, 'de-bund')).toEqual(['A', 'B', 'C', 'D', 'OhneDatei']);
  const rest = entfernePraefixlistenEintraege(xml, 'de-bund', ['b', 'D']);
  expect(praefixlistenKurztitel(rest, 'de-bund')).toEqual(['A', 'C', 'OhneDatei']);
  expect(rest).toContain('<gesetz ermittlungsstatus="leer">C</gesetz>');
  expect(entfernePraefixlistenEintraege(rest, 'de-bund', ['b', 'D'])).toBe(rest);
  expect(entfernePraefixlistenEintraege(xml, 'de-bund', ['X'])).toBe(xml);
  expect(() => praefixlistenKurztitel(xml, 'de-bw')).toThrow('falscher Normgeber');
});

const grundbestand = (kurztitel: string[]) =>
  `<grundbestand version="1"><infos><geaendert>2026-11-18T12:00:00Z</geaendert></infos><inhalt><de-bund>${kurztitel
    .map((k) => `<gesetz>${k}</gesetz>`)
    .join('')}</de-bund></inhalt></grundbestand>`;
