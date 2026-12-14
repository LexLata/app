// quelldateienStart.test.ts
// Aktion `npm run gesetze -- quelldateien` mit echter Planung, Archivierung und Auftragsdatei in
// einem temporären Repository; der Appstart ist ersetzt (keine Netzabrufe).
import {
  existsSync,
  mkdirSync,
  mkdtempSync,
  readdirSync,
  readFileSync,
  realpathSync,
  rmSync,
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
import { beschaffeQuelldateien, erzeugeGesetzesxml, type AppStarter } from './gesetzeStart';

const gesetz = (k: string, kennung = k.toLowerCase()) =>
  `<gesetz><kurztitel>${k}</kurztitel><langtitel>Gesetz ${k}</langtitel><abrufkennung>${kennung}</abrufkennung></gesetz>`;
const quellen = {
  importindexBund: importindexFixture(
    'de-bund',
    ['GG', 'BGB', 'StGB'].map((k) => gesetz(k)).join('') +
      gesetz('Doppelt', 'd1') +
      gesetz('doppelt', 'd2'),
  ),
  importindexBW: importindexFixture('de-bw', gesetz('LBO')),
  europaKuratiert: JSON.stringify([
    { celex: '32016R0679', kurztitel: 'DSGVO', langtitel: 'Datenschutz' },
    { celex: '32000R0001', kurztitel: 'Alt-VO', langtitel: 'Alt' },
  ]),
};
const herkunft = (basisCelex = '32016R0679', ergaenzung = 'nicht-noetig') =>
  JSON.stringify({
    basisCelex,
    fassung: 'konsolidiert',
    celex: `0${basisCelex.slice(1)}-20160504`,
    datum: '2016-05-04',
    ergaenzung,
  });

let repository: string;
let zeilen: string[];
let auftraege: Auftragsdatei[];
const datei = (pfad: string, inhalt = 'x') => {
  mkdirSync(dirname(join(repository, 'arbeitsdaten', pfad)), { recursive: true });
  writeFileSync(join(repository, 'arbeitsdaten', pfad), inhalt);
};
const inhalt = (pfad: string) => readFileSync(join(repository, 'arbeitsdaten', pfad), 'utf8');
const vorhanden = (pfad: string) => existsSync(join(repository, 'arbeitsdaten', pfad));
const archivordner = () => join(repository, 'arbeitsdaten/archiv');
const archive = () =>
  existsSync(archivordner()) ? readdirSync(archivordner()).filter((n) => !n.endsWith('.json')) : [];
const ausstehend = () => join(archivordner(), 'ausstehend.json');
const geplant = () =>
  auftraege.flatMap((a) => a.gesetze.map((g) => `${a.normgeber}:${g.kurztitel}`));

type Antwort = (a: Auftragsdatei) => { gescheitert?: string[]; exitcode?: number };
/** Ersetzter Appstart: erfasst den Auftrag, „beschafft“ die Quellen und schreibt die Antwort. */
const app =
  (antwort: Antwort = () => ({})): AppStarter =>
  async (pfad) => {
    const a = JSON.parse(readFileSync(pfad, 'utf8')) as Auftragsdatei;
    auftraege.push(a);
    const { gescheitert = [], exitcode } = antwort(a);
    const gespeichert = a.gesetze.filter((g) => !gescheitert.includes(g.kurztitel));
    for (const g of gespeichert)
      if (a.normgeber === 'eu') {
        datei(`quelldateien/eu/konsolidiert/${g.dateien.konsolidiert}.zip`, 'neu');
        datei(`quelldateien/eu/herkunft/${g.dateien.herkunft}.json`, herkunft(g.abrufkennung));
      } else
        datei(
          `quelldateien/${a.normgeber}/${g.dateien.quelle}.${a.normgeber === 'de-bw' ? 'html' : 'xml'}`,
          'neu',
        );
    writeFileSync(
      pfad.replace(/\.json$/, '.antwort.json'),
      JSON.stringify({
        kennung: a.kennung,
        normgeber: a.normgeber,
        abgeschlossen: true,
        bericht: {
          gespeicherteGesetze: gespeichert.map((g) => g.kurztitel),
          teilerfolge: [],
          fehlgeschlagen: gescheitert.map((kurztitel) => ({ kurztitel, meldung: 'Abruf' })),
        },
      }),
    );
    return exitcode ?? (gescheitert.length ? 1 : 0);
  };
async function lauf(argumente: string[], starter = app(), aktion = 'quelldateien') {
  const aufruf = liesGesetzeAufruf([aktion, ...argumente]);
  if (aufruf.art !== 'auftrag') throw new Error('kein Auftrag');
  zeilen = [];
  return (aktion === 'quelldateien' ? beschaffeQuelldateien : erzeugeGesetzesxml)(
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
  repository = realpathSync(mkdtempSync(join(tmpdir(), 'lexlata-quelldateien-')));
  auftraege = [];
  datei('quelldateien/de-bund/gg.xml', 'alt GG');
  datei('gesetzesxml/de-bund/GG.xml', 'XML GG');
  datei('quelldateien/eu/herkunft/DSGVO.json', herkunft());
  datei('quelldateien/eu/konsolidiert/DSGVO.zip', 'alt DSGVO');
});
afterEach(() => rmSync(repository, { recursive: true, force: true }));

it('P4-A1: Vorschau plant den gesamten Bestand, überspringt Vorhandenes und ändert nichts', async () => {
  const vorher = readdirSync(join(repository, 'arbeitsdaten'), { recursive: true }).sort();
  expect(await lauf(['alle', '--vorschau'])).toBe(1);
  expect(auftraege).toEqual([]);
  expect(zeilen[0]).toBe('Quelldateien beschaffen (Vorschau)');
  expect(zeilen).toEqual(
    expect.arrayContaining([
      '  vorhanden: de-bund:GG',
      '  vorhanden: eu:DSGVO',
      '  geplant: de-bund:BGB',
      '  geplant: de-bund:StGB',
      '  geplant: de-bw:LBO',
      '  geplant: eu:Alt-VO',
      '  nicht beschafft: de-bund:doppelt: mehrdeutig im Bestand',
    ]),
  );
  expect(readdirSync(join(repository, 'arbeitsdaten'), { recursive: true }).sort()).toEqual(vorher);
});

it('P4-A1: übergibt je Normgeber nur fehlende Quellen und meldet Erfolg mit Exit 0', async () => {
  expect(await lauf(['de-bund', 'de-bw:LBO'].slice(1))).toBe(0);
  expect(auftraege).toEqual([
    {
      kennung: expect.any(String),
      aktion: 'quelldateien',
      normgeber: 'de-bw',
      gesetze: [
        {
          kurztitel: 'LBO',
          langtitel: 'Gesetz LBO',
          abrufkennung: 'lbo',
          dateien: { quelle: 'LBO' },
        },
      ],
    },
  ]);
  expect(inhalt('quelldateien/de-bw/LBO.html')).toBe('neu');
  expect(readdirSync(join(repository, 'arbeitsdaten/auftraege'))).toEqual([]);
});

it('P4-A1: eine explizit gewählte vorhandene Quelle wird ohne --neu nicht erneut beschafft', async () => {
  expect(await lauf(['de-bund:GG', 'eu:DSGVO'])).toBe(0);
  expect(auftraege).toEqual([]);
  expect(zeilen).toEqual(
    expect.arrayContaining(['  vorhanden: de-bund:GG', '  vorhanden: eu:DSGVO']),
  );
  expect(inhalt('quelldateien/de-bund/gg.xml')).toBe('alt GG');
});

it('P4-A1: eine unvollständige oder ungeeignete EU-Gruppe wird unter vorhandenen Namen ersetzt', async () => {
  datei('quelldateien/eu/herkunft/alt-vo.json', herkunft('32000R0001', 'ergaenzt'));
  datei('quelldateien/eu/konsolidiert/Alt-VO.zip');
  expect(await lauf(['eu'])).toBe(0);
  expect(auftraege[0]?.gesetze).toEqual([
    expect.objectContaining({
      kurztitel: 'Alt-VO',
      dateien: { herkunft: 'alt-vo', konsolidiert: 'Alt-VO', original: 'Alt-VO' },
    }),
  ]);
  expect(JSON.parse(inhalt('quelldateien/eu/herkunft/alt-vo.json'))).toMatchObject({
    ergaenzung: 'nicht-noetig',
  });
});

it('P4-A1: begrenzt mit --anzahl global über Normgeber ohne Nachfüllung nach Fehlschlag', async () => {
  expect(
    await lauf(
      ['alle', '--anzahl', '3'],
      app(() => ({ gescheitert: ['BGB'] })),
    ),
  ).toBe(1);
  expect(geplant()).toEqual(['de-bund:BGB', 'de-bund:StGB', 'de-bw:LBO']);
  expect(zeilen).toEqual(
    expect.arrayContaining([
      '  zurückgestellt: eu:Alt-VO',
      '  nicht beschafft: de-bund:BGB: Abruf',
    ]),
  );
  auftraege = [];
  expect(await lauf(['alle'])).toBe(1);
  expect(geplant()).toEqual(['de-bund:BGB', 'eu:Alt-VO']);
});

it('P4-A2: --neu archiviert vorhandene Quellen und die ganze EU-Gruppe und beschafft unter dem Kurztitel', async () => {
  datei('quelldateien/eu/original/dsgvo.zip', 'alt Original');
  expect(await lauf(['de-bund:GG', 'eu:DSGVO', '--neu'])).toBe(0);
  const [archiv] = archive();
  expect(archive()).toHaveLength(1);
  const im = (pfad: string) => readFileSync(join(archivordner(), archiv ?? '', pfad), 'utf8');
  expect(im('quelldateien/de-bund/gg.xml')).toBe('alt GG');
  expect(im('quelldateien/eu/herkunft/DSGVO.json')).toBe(herkunft());
  expect(im('quelldateien/eu/konsolidiert/DSGVO.zip')).toBe('alt DSGVO');
  expect(im('quelldateien/eu/original/dsgvo.zip')).toBe('alt Original');
  // Namensvergleich über die Ordnerliste, damit auch Dateisysteme ohne Groß-/Kleinschreibung zählen.
  const namen = (ordner: string) => readdirSync(join(repository, 'arbeitsdaten', ordner));
  expect(namen('quelldateien/de-bund')).toEqual(['GG.xml']);
  expect(namen('quelldateien/eu/original')).toEqual([]);
  expect(auftraege.flatMap((a) => a.gesetze.map((g) => g.dateien))).toEqual([
    { quelle: 'GG' },
    { herkunft: 'DSGVO', konsolidiert: 'DSGVO', original: 'DSGVO' },
  ]);
  expect(inhalt('gesetzesxml/de-bund/GG.xml')).toBe('XML GG');
  expect(existsSync(ausstehend())).toBe(false);
});

it('P4-A2: setzt eine unterbrochene Archivierung nur mit demselben --neu-Aufruf fort', async () => {
  const aufruf = liesGesetzeAufruf(['quelldateien', 'de-bund:GG', '--neu']);
  if (aufruf.art !== 'auftrag') throw new Error('kein Auftrag');
  const archivierung = planeArchivierung(repository, 'quelldateien', aufruf.auswahl, [
    join(repository, 'arbeitsdaten/quelldateien/de-bund/gg.xml'),
  ]);
  mkdirSync(archivordner(), { recursive: true });
  writeFileSync(ausstehend(), JSON.stringify(archivierung));
  await expect(lauf(['de-bund:GG'])).rejects.toThrow(
    /Zuerst fortsetzen mit: npm run gesetze -- quelldateien "de-bund:GG" --neu/,
  );
  await expect(lauf(['de-bund:GG', '--neu'], app(), 'gesetzesxml')).rejects.toThrow(
    /Zuerst fortsetzen/,
  );
  expect(auftraege).toEqual([]);
  expect(await lauf(['de-bund:GG', '--neu'])).toBe(0);
  expect(zeilen).toContain(
    `  Unterbrochene Archivierung wird abgeschlossen (1 Dateien): ${archivierung.archiv}`,
  );
  expect(
    readFileSync(join(repository, archivierung.archiv, 'quelldateien/de-bund/gg.xml'), 'utf8'),
  ).toBe('alt GG');
  expect(existsSync(ausstehend())).toBe(false);
  expect(geplant()).toEqual(['de-bund:GG']);
});

it('P4-A3: zählt bei widersprüchlichem Exitcode alle Gesetze des Auftrags als unbestätigt', async () => {
  expect(
    await lauf(
      ['de-bw:LBO'],
      app(() => ({ exitcode: 1 })),
    ),
  ).toBe(1);
  expect(zeilen).toContain(
    '  nicht beschafft: de-bw:LBO: Exitcode 1 widerspricht der Abschlussantwort',
  );
});

it('P4-A3: gesetzesxml weist eine ungeeignete EU-Gruppe vor dem Start als Eingabe ab', async () => {
  datei('quelldateien/eu/herkunft/Alt-VO.json', herkunft('32016R0679'));
  datei('quelldateien/eu/konsolidiert/Alt-VO.zip');
  datei('quelldateien/eu/herkunft/DSGVO.json', herkunft('32016R0679', 'ergaenzt'));
  expect(await lauf(['eu'], app(), 'gesetzesxml')).toBe(1);
  expect(auftraege).toEqual([]);
  expect(zeilen).toEqual(
    expect.arrayContaining([
      '  nicht erzeugt: eu:Alt-VO: Ungültige Herkunftsangabe.',
      '  nicht erzeugt: eu:DSGVO: Zugesagtes Originalarchiv fehlt.',
    ]),
  );
});
