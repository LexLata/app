// Prüft Bundes-Gesetzespflege aus einem lokalen, formatgetreuen QuantLaw-Archiv (Git-Fixture):
// ein Commit je Lauf, Q = Archivierungsbeginn, Identitätsprüfung, Herkunftsnachweis, Aufräumen.
import { mkdir, mkdtemp, readFile, readdir, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, expect, it } from 'vitest';
import { parseImportindex } from '@/lib/import/intern/importindexbestand/importindexbestand.index';
import { aktualisiereCloudBund } from './cloudBundLauf';
import { oeffneQuantlawBundQuelle } from './bund-quelle/bund-quelle.index';
import { leseStaging } from './publikation/stagingLesen';
import {
  legeQuantlawArchivAn,
  QUANTLAW_PROTOKOLLZEIT,
  quantlawOriginal,
  type QuantlawArchivstand,
} from '@/test/import/quantlawArchivAttrappe';

const repository = process.cwd();
// Commit-Offset +01:00: Q ist 03:01:41 UTC, unabhängig von der Zeitzone des Testrechners.
const q = '2026-12-13T03:01:41Z';
const jetzt = () => new Date('2026-12-13T10:00:00Z');

const referenz = parseImportindex(
  await readFile(join(repository, 'src-tauri/resources/importindizes/de-bund.xml'), 'utf8'),
  'de-bund',
);
const langtitel = (kennung: string) =>
  referenz.find(({ abrufkennung }) => abrufkennung === kennung)?.langtitel ?? '';

let ordner: string;
let temp: string;
const vorher = { TMPDIR: process.env.TMPDIR, TMP: process.env.TMP, TEMP: process.env.TEMP };

beforeEach(async () => {
  ordner = await mkdtemp(join(tmpdir(), 'lexlata-quantlaw-test-'));
  // Eigenes temporäres Verzeichnis, damit verbliebene Archivkopien sichtbar werden.
  temp = join(ordner, 'tmp');
  await mkdir(temp);
  Object.assign(process.env, { TMPDIR: temp, TMP: temp, TEMP: temp });
});

afterEach(async () => {
  for (const [name, wert] of Object.entries(vorher))
    if (wert === undefined) delete process.env[name];
    else process.env[name] = wert;
  await rm(ordner, { recursive: true, force: true });
});

const BAUGB = quantlawOriginal(
  'BJNR003410960',
  'Baugesetzbuch<FnR ID="F1"/>',
  '<jurabk>BBauG</jurabk><amtabk>BauGB</amtabk>',
);
const EGZPO = quantlawOriginal('BJNR002440877', langtitel('zpoeg'), '<jurabk>ZPOEG</jurabk>');
const BGB = quantlawOriginal(
  'BJNR001950896',
  langtitel('bgb'),
  '<jurabk>BGB</jurabk><amtabk>BGB</amtabk>',
);

type Archivstand = QuantlawArchivstand;
const archiv = (stand: Archivstand) => legeQuantlawArchivAn(ordner, stand);

async function grundbestand(titel: string[], verzeichnis = ordner) {
  const gesetze = titel.map((kurztitel) => `<gesetz>${kurztitel}</gesetz>`).join('');
  await writeFile(
    join(verzeichnis, 'grundbestand.xml'),
    `<grundbestand version="1"><infos><geaendert>2026-01-01T00:00:00Z</geaendert></infos><inhalt><de-bund>${gesetze}</de-bund></inhalt></grundbestand>`,
  );
}

function lauf(bestand: string, ausgabe: string, url: string) {
  return aktualisiereCloudBund({
    repository,
    bestand,
    ausgabe,
    jetzt,
    abrufen: async () => {
      throw new Error('Die Originalquelle darf nicht abgefragt werden.');
    },
    oeffneQuelle: (kontext) => oeffneQuantlawBundQuelle({ ...kontext, url }),
  });
}

const STANDARD: Archivstand = {
  toc: [
    ['bgb', langtitel('bgb')],
    ['bbaug', 'Baugesetzbuch *)'],
    ['zpoeg', langtitel('zpoeg')],
  ],
  dateien: {
    'bgb/BJNR001950896.xml': BGB,
    'bbaug/BJNR003410960.xml': BAUGB,
    'bbaug/BJNR003410960.jpg': 'Anlage',
    'zpoeg/BJNR002440877.xml': EGZPO,
  },
};

it('verarbeitet BauGB, EGZPO und BGB aus genau einem Archivcommit mit Q = Archivierungsbeginn', async () => {
  const { url, commit } = await archiv(STANDARD);
  await grundbestand(['BauGB', 'EGZPO', 'BGB']);
  const erster = join(ordner, 'erster');
  const { ergebnisse, herkunft } = await lauf(ordner, erster, url);
  expect(herkunft).toEqual({
    datenquelle: 'quantlaw',
    status: 'bestaetigt',
    archiv: { commit, archivierungsbeginn: q },
  });
  expect(ergebnisse).toMatchObject(
    ['BauGB', 'EGZPO', 'BGB'].map((kurztitel) => ({
      kurztitel,
      art: 'neu',
      neu: { quellabrufzeit: new Date(q), letzteNeuerung: new Date(q) },
    })),
  );
  expect(await readFile(join(erster, 'de-bund/BauGB.xml'), 'utf8')).toContain('BauGB');
  expect(await readdir(temp)).toEqual([]);

  // Derselbe Commit erhöht Q nicht; der Bestand hat eine neuere Verarbeitungszeit als Q.
  await grundbestand(['BauGB', 'EGZPO', 'BGB'], erster);
  const zweiter = join(ordner, 'zweiter');
  const folge = await lauf(erster, zweiter, url);
  expect(folge.ergebnisse).toMatchObject(
    ['BauGB', 'EGZPO', 'BGB'].map(() => ({
      art: 'unveraendert',
      neu: { quellabrufzeit: new Date(q), letzteNeuerung: new Date(q) },
    })),
  );
  expect(await readdir(temp)).toEqual([]);
});

it('weist falsche, fehlende, mehrdeutige und unsichere Originale als Quellenfehler aus', async () => {
  const { url } = await archiv({
    toc: [
      ['bbaug', 'Baugesetzbuch *)'],
      ['hgb', langtitel('hgb')],
      ['stgb', langtitel('stgb')],
      ['zpo', langtitel('zpo')],
      ['stpo', langtitel('stpo')],
      ['gg', langtitel('gg')],
      ['vwgo', langtitel('vwgo')],
      ['aktg', langtitel('aktg')],
    ],
    nichtGefunden: ['hgb'],
    dateien: {
      'bbaug/BJNR003410960.xml': BAUGB,
      'hgb/HGB.xml': quantlawOriginal('HGB', langtitel('hgb'), '<jurabk>HGB</jurabk>'),
      'zpo/A.xml': quantlawOriginal('A', langtitel('zpo'), '<jurabk>ZPO</jurabk>'),
      'zpo/B.xml': quantlawOriginal('B', langtitel('zpo'), '<jurabk>ZPO</jurabk>'),
      'gg/falsch.xml': quantlawOriginal('BJNRGG', langtitel('gg'), '<jurabk>GG</jurabk>'),
      // Gültige, aber einem anderen Gesetz zugeordnete Datei.
      'vwgo/BJNR003410960.xml': BAUGB,
      // Über der unveränderten 64-MiB-Grenze: kein fehlendes Original.
      'aktg/BJNR010890965.xml': ' '.repeat(64 * 1024 * 1024 + 1),
      'ziel.xml': quantlawOriginal('STPO', langtitel('stpo'), '<jurabk>StPO</jurabk>'),
    },
    symlinks: { 'stpo/STPO.xml': '../ziel.xml' },
  });
  const titel = ['BauGB', 'BGB', 'HGB', 'StGB', 'ZPO', 'StPO', 'GG', 'VwGO', 'AktG'];
  await grundbestand(titel);
  const ausgabe = join(ordner, 'staging');
  const { ergebnisse } = await lauf(ordner, ausgabe, url);
  // Klassifikation über den typisierten Archivbefund, nicht über den Meldungstext.
  const befund = (art: string, abrufkennung: string) => ({
    art: 'fehler',
    fehlerkategorie: 'quellarchiv',
    archivfehler: { art, abrufkennung },
  });
  expect(ergebnisse).toMatchObject([
    { kurztitel: 'BauGB', art: 'neu' },
    { kurztitel: 'BGB', ...befund('toc', 'bgb') },
    { kurztitel: 'HGB', ...befund('fehlt', 'hgb') },
    { kurztitel: 'StGB', ...befund('fehlt', 'stgb') },
    { kurztitel: 'ZPO', ...befund('mehrdeutig', 'zpo') },
    { kurztitel: 'StPO', ...befund('unsicher', 'stpo') },
    { kurztitel: 'GG', ...befund('identitaet', 'gg') },
    { kurztitel: 'VwGO', ...befund('identitaet', 'vwgo') },
    { kurztitel: 'AktG', ...befund('groesse', 'aktg') },
  ]);
  expect(await readdir(join(ausgabe, 'de-bund'))).toEqual(['BauGB.xml']);
  expect(await readdir(temp)).toEqual([]);
});

it('bestätigt bei abweichendem Index-Langtitel den Kurztitel nur über die Originalmetadaten', async () => {
  const neu = 'Bürgerliches Gesetzbuch in neuer Fassung';
  const { url } = await archiv({
    toc: [
      ['bgb', neu],
      ['hgb', 'Handelsgesetzbuch neu'],
    ],
    dateien: {
      'bgb/BJNR001950896.xml': quantlawOriginal('BJNR001950896', neu, '<jurabk>BGB</jurabk>'),
      'hgb/HGB.xml': quantlawOriginal('HGB', 'Handelsgesetzbuch neu', '<jurabk>HGBX</jurabk>'),
    },
  });
  await grundbestand(['BGB', 'HGB']);
  const { ergebnisse } = await lauf(ordner, join(ordner, 'staging'), url);
  expect(ergebnisse).toMatchObject([
    { kurztitel: 'BGB', art: 'neu' },
    {
      kurztitel: 'HGB',
      art: 'fehler',
      meldung: 'Der Kurztitel des Importindex passt nicht zum Original im Quellarchiv.',
    },
  ]);
});

it.each([
  ['abweichendes Protokoll', { log: '- 2026-12-13T04:01:40\n', alt: false }],
  ['zu alter Archivstand', { autordatum: `${QUANTLAW_PROTOKOLLZEIT}+01:00`, alt: true }],
])(
  'liefert bei nicht bestätigtem Archiv (%s) Fehler für alle Gesetze ohne Q/N-Änderung',
  async (_fall, { alt, ...stand }) => {
    const { url } = await archiv({ ...STANDARD, ...stand });
    await grundbestand(['BauGB', 'BGB']);
    const erster = join(ordner, 'erster');
    // Erster Lauf ohne Fehler als Altstand.
    await lauf(ordner, erster, (await archiv(STANDARD)).url);
    await grundbestand(['BauGB', 'BGB'], erster);
    const ausgabe = join(ordner, 'staging');
    const zeit = alt ? () => new Date('2026-12-16T03:01:42Z') : jetzt;
    const ergebnis = await aktualisiereCloudBund({
      repository,
      bestand: erster,
      ausgabe,
      jetzt: zeit,
      abrufen: async () => {
        throw new Error('Kein amtlicher Abruf.');
      },
      oeffneQuelle: (kontext) => oeffneQuantlawBundQuelle({ ...kontext, url }),
    });
    expect(ergebnis.herkunft).toMatchObject({
      datenquelle: 'quantlaw',
      status: 'quellenfehler',
      fehler: { art: 'zeit' },
    });
    expect(ergebnis.herkunft).not.toHaveProperty('archiv');
    expect(ergebnis.ergebnisse).toMatchObject([
      { kurztitel: 'BauGB', art: 'fehler', fehlerkategorie: 'quellenoeffnung' },
      { kurztitel: 'BGB', art: 'fehler', fehlerkategorie: 'quellenoeffnung' },
    ]);
    const index = await readFile(join(ausgabe, 'datenbankindex.xml'), 'utf8');
    expect(index.match(/<gesetz>[^]*?<\/gesetz>/gu)).toEqual(
      (await readFile(join(erster, 'datenbankindex.xml'), 'utf8')).match(
        /<gesetz>[^]*?<\/gesetz>/gu,
      ),
    );
    expect(await readdir(ausgabe)).toEqual(['datenbankindex.xml']);
    expect(await readdir(temp)).toEqual([]);
  },
);

it('nimmt den Herkunftsnachweis in die lokale Ergebnisliste auf und prüft ihn beim Staging-Lesen', async () => {
  const { url, commit } = await archiv(STANDARD);
  await grundbestand(['BauGB']);
  const ausgabe = join(ordner, 'staging');
  const { ergebnisse, herkunft } = await lauf(ordner, ausgabe, url);
  const liste = {
    version: 1,
    basiscommit: 'a'.repeat(40),
    release: 'v0.1.3',
    beginn: '2026-12-13T09:00:00Z',
    ende: '2026-12-13T09:01:00Z',
    dauerMs: 60000,
    normgeber: 'de-bund',
    herkunft,
    ergebnisse,
  };
  const lies = async (inhalt: object) => {
    await writeFile(join(ausgabe, 'ergebnisse.json'), JSON.stringify(inhalt));
    return leseStaging({
      ordner: ausgabe,
      workflow: 'gesetze',
      normgeber: 'de-bund',
      basiscommit: 'a'.repeat(40),
      release: 'v0.1.3',
      titel: ['BauGB'],
      jetzt: jetzt(),
    });
  };
  expect((await lies(liste)).herkunft).toEqual({
    datenquelle: 'quantlaw',
    status: 'bestaetigt',
    archiv: { commit, archivierungsbeginn: q },
  });
  const { herkunft: _ohne, ...ohneHerkunft } = liste;
  await expect(lies(ohneHerkunft)).rejects.toThrow('Herkunftsnachweis');
  await expect(
    lies({ ...liste, herkunft: { datenquelle: 'quantlaw', status: 'ausgewaehlt' } }),
  ).rejects.toThrow('ohne bestätigten Archivstand');
  await expect(
    lies({
      ...liste,
      herkunft: { ...herkunft, archiv: { commit: 'abc', archivierungsbeginn: q } },
    }),
  ).rejects.toThrow('Archivnachweis');
  await expect(
    lies({
      ...liste,
      herkunft: { ...herkunft, archiv: { commit, archivierungsbeginn: '2026-12-13T02:00:00Z' } },
    }),
  ).rejects.toThrow('abweichender Quellabrufzeit');
});

it('lehnt einen gegenüber dem bestätigten Altstand älteren Archivstand je Gesetz ab', async () => {
  await grundbestand(['BauGB']);
  const erster = join(ordner, 'erster');
  await lauf(ordner, erster, (await archiv(STANDARD)).url);
  await grundbestand(['BauGB'], erster);
  const aelter = await archiv({ ...STANDARD, zeit: '2026-12-12T04:02:05' });
  const ausgabe = join(ordner, 'staging');
  const { ergebnisse, herkunft } = await lauf(erster, ausgabe, aelter.url);
  expect(herkunft).toMatchObject({
    status: 'bestaetigt',
    archiv: { archivierungsbeginn: '2026-12-12T03:02:05Z' },
  });
  expect(ergebnisse).toMatchObject([{ kurztitel: 'BauGB', art: 'fehler' }]);
  expect(await readFile(join(ausgabe, 'datenbankindex.xml'), 'utf8')).toContain(
    `<quellabrufzeit>${q}</quellabrufzeit>`,
  );
});
