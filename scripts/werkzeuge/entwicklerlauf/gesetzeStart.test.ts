// @vitest-environment jsdom
// gesetzeStart.test.ts
// Aktion gesetzesxml in einem temporären Projektverzeichnis mit ersetztem Appstart: Planung,
// Vorschau, Auftragsübergabe, Antwortprüfung, Summen über alle Normgeber und Aufräumen.
import {
  existsSync,
  mkdirSync,
  mkdtempSync,
  readdirSync,
  readFileSync,
  realpathSync,
  rmSync,
  symlinkSync,
  writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { afterEach, beforeEach, expect, it } from 'vitest';
import { importindexFixture } from '@/test/import/europaImportFixtures';
import type { Auftragsdatei } from './gesetzePlanung';
import { liesGesetzeAufruf } from './gesetzeArgumente';
import { loeseAuswahlAuf } from './gesetzeAuswahl';
import { erzeugeGesetzesxml, type AppStarter } from './gesetzeStart';
import { kopiereGesetze } from './gesetzeKopieren';
import { planeArchivierung } from './gesetzeArchiv';

const gesetz = (k: string) =>
  `<gesetz><kurztitel>${k}</kurztitel><langtitel>Gesetz ${k}</langtitel><abrufkennung>${k.toLowerCase()}</abrufkennung></gesetz>`;
const quellen = {
  importindexBund: importindexFixture(
    'de-bund',
    ['GG', 'BGB', 'StGB', 'VwVfG'].map(gesetz).join(''),
  ),
  importindexBW: importindexFixture('de-bw', ['LBO'].map(gesetz).join('')),
  europaKuratiert: JSON.stringify([
    { celex: '32016R0679', kurztitel: 'DSGVO', langtitel: 'Datenschutz' },
    { celex: '32000R0001', kurztitel: 'Alt-VO', langtitel: 'Alt' },
  ]),
};
const herkunft = (basisCelex = '32016R0679') =>
  JSON.stringify({
    basisCelex,
    fassung: 'konsolidiert',
    celex: `0${basisCelex.slice(1)}-20160504`,
    datum: '2016-05-04',
    ergaenzung: 'nicht-noetig',
  });

let repository: string;
let zeilen: string[];
let auftraege: Auftragsdatei[];
const datei = (pfad: string, inhalt = 'x') => {
  mkdirSync(dirname(join(repository, 'arbeitsdaten', pfad)), { recursive: true });
  writeFileSync(join(repository, 'arbeitsdaten', pfad), inhalt);
};
const auftragsordner = () => join(repository, 'arbeitsdaten/auftraege');
type Antwort = (a: Auftragsdatei) => { inhalt?: string; exitcode?: number };
/** Ersetzter Appstart: erfasst den Auftrag und schreibt die vorgegebene Antwort. */
const app =
  (antwort: Antwort = erfolg): AppStarter =>
  async (pfad) => {
    const a = JSON.parse(readFileSync(pfad, 'utf8')) as Auftragsdatei;
    auftraege.push(a);
    const { inhalt, exitcode = 0 } = antwort(a);
    if (inhalt !== undefined) writeFileSync(pfad.replace(/\.json$/, '.antwort.json'), inhalt);
    for (const g of a.gesetze)
      if (inhalt?.includes(`"${g.kurztitel}"`))
        datei(`gesetzesxml/${a.normgeber}/${g.kurztitel}.xml`);
    return exitcode;
  };
const antwortText = (a: Auftragsdatei, bericht: object, abgeschlossen = true) =>
  JSON.stringify({ kennung: a.kennung, normgeber: a.normgeber, abgeschlossen, bericht });
const erfolg: Antwort = (a) => ({
  inhalt: antwortText(a, {
    gespeicherteGesetze: a.gesetze.map((g) => g.kurztitel),
    teilerfolge: [],
    fehlgeschlagen: [],
  }),
});
async function lauf(argumente: string[], starter = app()) {
  const aufruf = liesGesetzeAufruf(['gesetzesxml', ...argumente]);
  if (aufruf.art !== 'auftrag') throw new Error('kein Auftrag');
  zeilen = [];
  return erzeugeGesetzesxml(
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
const summe = () => zeilen.at(-1);

beforeEach(() => {
  repository = realpathSync(mkdtempSync(join(tmpdir(), 'lexlata-gesetzesxml-')));
  auftraege = [];
  datei('quelldateien/de-bund/GG.xml');
  datei('quelldateien/de-bund/bgb.xml');
  datei('quelldateien/de-bw/LBO.html');
  datei('gesetzesxml/de-bund/StGB.xml');
  datei('quelldateien/de-bund/StGB.xml');
  datei('quelldateien/eu/herkunft/DSGVO.json', herkunft());
  datei('quelldateien/eu/konsolidiert/DSGVO.zip');
});
afterEach(() => rmSync(repository, { recursive: true, force: true }));

it('P2-A1: Vorschau plant über alle Normgeber, nennt Vorhandenes und ändert nichts', async () => {
  datei('quelldateien/eu/konsolidiert/Alt-VO.zip');
  const vorher = readdirSync(join(repository, 'arbeitsdaten'), { recursive: true }).sort();
  const starter = app();
  expect(await lauf(['alle', '--vorschau'], starter)).toBe(1);
  expect(auftraege).toEqual([]);
  expect(zeilen).toEqual(
    expect.arrayContaining([
      '  vorhanden: de-bund:StGB',
      '  geplant: de-bund:BGB',
      '  geplant: de-bund:GG',
      '  geplant: de-bw:LBO',
      '  geplant: eu:DSGVO',
      '  nicht erzeugt: eu:Alt-VO: Herkunftsangabe fehlt; unvollständige Quelle.',
    ]),
  );
  expect(summe()).toBe(
    'Ausgewählt: 6 / Vorhanden: 1 / Zurückgestellt: 0 / Gespeichert: 0 / Teilerfolge: 0 / Fehlende oder ungeeignete Eingaben: 1 / Fehlgeschlagen: 0',
  );
  expect(readdirSync(join(repository, 'arbeitsdaten'), { recursive: true }).sort()).toEqual(vorher);
});

it('P2-A1: weist unbekannte explizite Gesetze vor jeder Änderung ab', async () => {
  await expect(lauf(['de-bund:GG', 'de-bund:Fehlt'])).rejects.toThrow(
    /Nicht im Bestand: de-bund:Fehlt/,
  );
  expect(auftraege).toEqual([]);
  expect(existsSync(auftragsordner())).toBe(false);
});

it('P2-A1: meldet fehlende Quelldatei eines explizit gewählten Gesetzes mit Exit 1', async () => {
  expect(await lauf(['de-bund:VwVfG', 'de-bund:gg'])).toBe(1);
  expect(auftraege.map((a) => a.gesetze.map((g) => g.kurztitel))).toEqual([['GG']]);
  expect(zeilen).toContain('  nicht erzeugt: de-bund:VwVfG: Quelldatei fehlt');
});

it('P2-A2/A3: übergibt je Normgeber genau die geplanten Gesetze mit physischer Dateizuordnung', async () => {
  expect(await lauf(['alle', '--debug'])).toBe(0);
  expect(auftraege.map((a) => a.normgeber)).toEqual(['de-bund', 'de-bw', 'eu']);
  expect(auftraege[0]).toMatchObject({
    aktion: 'gesetzesxml',
    debug: true,
    gesetze: [
      {
        kurztitel: 'BGB',
        langtitel: 'Gesetz BGB',
        abrufkennung: 'bgb',
        dateien: { quelle: 'bgb', gesetzesxml: 'BGB' },
      },
      { kurztitel: 'GG', dateien: { quelle: 'GG', gesetzesxml: 'GG' } },
    ],
  });
  expect(auftraege[2]?.gesetze).toEqual([
    {
      kurztitel: 'DSGVO',
      langtitel: 'Datenschutz',
      abrufkennung: '32016R0679',
      dateien: { herkunft: 'DSGVO', konsolidiert: 'DSGVO', gesetzesxml: 'DSGVO' },
    },
  ]);
  expect(new Set(auftraege.map((a) => a.kennung)).size).toBe(3);
  expect(summe()).toBe(
    'Ausgewählt: 5 / Vorhanden: 1 / Zurückgestellt: 0 / Gespeichert: 4 / Teilerfolge: 0 / Fehlende oder ungeeignete Eingaben: 0 / Fehlgeschlagen: 0',
  );
  expect(readdirSync(auftragsordner())).toEqual([]);
});

it('P2-A4: begrenzt mit --anzahl global und überspringt bei Wiederholung Erledigtes', async () => {
  expect(await lauf(['alle', '--anzahl', '3'])).toBe(0);
  expect(auftraege.flatMap((a) => a.gesetze.map((g) => `${a.normgeber}:${g.kurztitel}`))).toEqual([
    'de-bund:BGB',
    'de-bund:GG',
    'de-bw:LBO',
  ]);
  expect(zeilen).toContain('  zurückgestellt: eu:DSGVO');
  auftraege = [];
  expect(await lauf(['alle'])).toBe(0);
  expect(auftraege.flatMap((a) => a.gesetze.map((g) => g.kurztitel))).toEqual(['DSGVO']);
  expect(summe()).toContain('Vorhanden: 4');
});

it('P2-A4: summiert Teilerfolge und Gesetzfehler über Normgeber mit Exit 1', async () => {
  const starter = app((a) =>
    a.normgeber === 'de-bund'
      ? {
          inhalt: antwortText(a, {
            gespeicherteGesetze: ['BGB'],
            teilerfolge: [],
            fehlgeschlagen: [{ kurztitel: 'GG', meldung: 'Formatfehler' }],
          }),
          exitcode: 1,
        }
      : a.normgeber === 'eu'
        ? {
            inhalt: antwortText(a, {
              gespeicherteGesetze: [],
              teilerfolge: [{ kurztitel: 'DSGVO', meldung: 'Original fehlt' }],
              fehlgeschlagen: [],
            }),
            exitcode: 1,
          }
        : erfolg(a),
  );
  expect(await lauf(['alle'], starter)).toBe(1);
  expect(zeilen).toEqual(
    expect.arrayContaining([
      '  Teilerfolg: eu:DSGVO: Original fehlt',
      '  nicht erzeugt: de-bund:GG: Formatfehler',
    ]),
  );
  expect(summe()).toBe(
    'Ausgewählt: 5 / Vorhanden: 1 / Zurückgestellt: 0 / Gespeichert: 2 / Teilerfolge: 1 / Fehlende oder ungeeignete Eingaben: 0 / Fehlgeschlagen: 1',
  );
});

it.each([
  ['fehlender Antwort', () => ({ exitcode: 1 }), /keine Abschlussantwort \(App-Exitcode 1\)/],
  ['ungültiger Antwort', () => ({ inhalt: '{', exitcode: 1 }), /Ungültige Abschlussantwort/],
  [
    'fremder Kennung',
    (a: Auftragsdatei) => ({ inhalt: antwortText({ ...a, kennung: 'x' }, {}), exitcode: 0 }),
    /Ungültige Abschlussantwort/,
  ],
  [
    'widersprüchlichem Exitcode',
    (a: Auftragsdatei) => ({ ...erfolg(a), exitcode: 1 }),
    /widerspricht/,
  ],
] as const)('P2-A4: bestätigt bei %s nichts und räumt auf', async (_, antwort, meldung) => {
  expect(await lauf(['de-bund:GG'], app(antwort as Antwort))).toBe(1);
  expect(zeilen.find((z) => z.startsWith('  nicht erzeugt: de-bund:GG:'))).toMatch(meldung);
  expect(summe()).toContain('Gespeichert: 0');
  expect(summe()).toContain('Fehlgeschlagen: 1');
  expect(readdirSync(auftragsordner())).toEqual([]);
});

it('P2-A4: zählt bei abgebrochenem Lauf nur bestätigte Gesetze', async () => {
  const starter = app((a) => ({
    inhalt: antwortText(
      a,
      { gespeicherteGesetze: ['BGB'], teilerfolge: [], fehlgeschlagen: [] },
      false,
    ),
    exitcode: 1,
  }));
  expect(await lauf(['de-bund'], starter)).toBe(1);
  expect(zeilen).toContain('  nicht erzeugt: de-bund:GG: unbestätigt (Lauf abgebrochen)');
  expect(summe()).toContain('Gespeichert: 1');
});

it('räumt Auftrag und Antwort auch bei Ausnahme im Appstart auf', async () => {
  const starter: AppStarter = async (pfad) => {
    writeFileSync(pfad.replace(/\.json$/, '.antwort.json'), '{}');
    throw new Error('Start fehlgeschlagen');
  };
  expect(await lauf(['de-bund:GG'], starter)).toBe(1);
  expect(zeilen).toContain('  nicht erzeugt: de-bund:GG: Start fehlgeschlagen');
  expect(readdirSync(auftragsordner())).toEqual([]);
});

/** Hinterlässt Dateien wie ein abgebrochener früherer Lauf sowie fremde Inhalte. */
function liegengebliebeneAuftraege() {
  mkdirSync(join(auftragsordner(), 'unterordner'), { recursive: true });
  const verwaist = [
    'lz1x2y3-0123456789ab-de-bund.json',
    'lz1x2y3-0123456789ab-de-bund.antwort.json',
    'm0abcd-fedcba987654-de-bw.json',
    'm0abcd-fedcba987654-eu.antwort.json',
  ];
  for (const name of verwaist) writeFileSync(join(auftragsordner(), name), '{}');
  const fremd = ['notiz.txt', 'lz1x2y3-0123456789ab-de-by.json', 'lz1x2y3-0123-de-bund.json'];
  for (const name of fremd) writeFileSync(join(auftragsordner(), name), 'x');
  symlinkSync(
    join(repository, 'arbeitsdaten/quelldateien/de-bund/GG.xml'),
    join(auftragsordner(), 'lz1x2y3-aaaaaaaaaaaa-de-bund.json'),
  );
  return { verwaist, fremd: [...fremd, 'lz1x2y3-aaaaaaaaaaaa-de-bund.json', 'unterordner'] };
}

it('entfernt vor dem ersten Appstart verwaiste Auftragsdateien und meldet fremde Inhalte', async () => {
  const { verwaist, fremd } = liegengebliebeneAuftraege();
  const vorStart: string[][] = [];
  const starter = app();
  const beobachtend: AppStarter = (pfad) => {
    vorStart.push(readdirSync(auftragsordner()));
    return starter(pfad);
  };
  expect(await lauf(['de-bund:GG'], beobachtend)).toBe(0);
  expect(vorStart[0]).toEqual(expect.arrayContaining(fremd));
  expect(vorStart[0]!.filter((n) => verwaist.includes(n))).toEqual([]);
  expect(readdirSync(auftragsordner()).sort()).toEqual([...fremd].sort());
  expect(readFileSync(join(repository, 'arbeitsdaten/quelldateien/de-bund/GG.xml'), 'utf8')).toBe(
    'x',
  );
  for (const name of fremd)
    expect(zeilen).toContain(`  Hinweis: fremder Inhalt im Auftragsordner: ${name}`);
});

it('Vorschau lässt liegengebliebene Auftragsdateien unverändert', async () => {
  liegengebliebeneAuftraege();
  const vorher = readdirSync(auftragsordner()).sort();
  await lauf(['de-bund:GG', '--vorschau']);
  expect(readdirSync(auftragsordner()).sort()).toEqual(vorher);
  expect(zeilen.some((z) => z.includes('Auftragsordner'))).toBe(false);
});

// Phase 3: Archivierung bei --neu und Wiederaufnahme.
const inhalt = (pfad: string) => readFileSync(join(repository, 'arbeitsdaten', pfad), 'utf8');
const vorhanden = (pfad: string) => existsSync(join(repository, 'arbeitsdaten', pfad));
const archivordner = () => join(repository, 'arbeitsdaten/archiv');
const archive = () =>
  existsSync(archivordner()) ? readdirSync(archivordner()).filter((n) => !n.endsWith('.json')) : [];
const ausstehend = () => join(archivordner(), 'ausstehend.json');
const liste = (...gesetze: string[]) =>
  writeFileSync(
    join(repository, 'l.xml'),
    `<grundbestand version="1"><infos><geaendert>2026-11-18T12:00:00Z</geaendert></infos><inhalt><de-bund>${gesetze
      .map((g) => `<gesetz>${g}</gesetz>`)
      .join('')}</de-bund></inhalt></grundbestand>`,
  );
/** Unterbrochene Archivierung: Auftrag gespeichert, die ersten `verschoben` Dateien schon verschoben. */
function unterbrocheneArchivierung(argumente: string[], dateien: string[], verschoben: number) {
  const aufruf = liesGesetzeAufruf(['gesetzesxml', ...argumente, '--neu']);
  if (aufruf.art !== 'auftrag') throw new Error('kein Auftrag');
  const auftrag = planeArchivierung(
    repository,
    'gesetzesxml',
    aufruf.auswahl,
    dateien.map((d) => join(repository, 'arbeitsdaten', d)),
  );
  mkdirSync(archivordner(), { recursive: true });
  writeFileSync(ausstehend(), JSON.stringify(auftrag));
  for (const { quelle, ziel } of auftrag.schritte.slice(0, verschoben)) {
    mkdirSync(dirname(join(repository, ziel)), { recursive: true });
    writeFileSync(join(repository, ziel), readFileSync(join(repository, quelle)));
    rmSync(join(repository, quelle));
  }
  return auftrag;
}
const quellenStand = () =>
  readdirSync(join(repository, 'arbeitsdaten/quelldateien'), { recursive: true, encoding: 'utf8' })
    .sort()
    .map((n) => [n, existsSync(join(repository, 'arbeitsdaten/quelldateien', n))]);

it.each([[['alle']], [['de-bund']], [['de-bund:stgb']], [['--liste', 'l.xml']]])(
  'P3-A1: Vorschau mit --neu für %j nennt Archivumfang und ändert nichts',
  async (argumente) => {
    liste('StGB');
    const vorher = readdirSync(join(repository, 'arbeitsdaten'), { recursive: true }).sort();
    await lauf([...argumente, '--neu', '--vorschau']);
    expect(auftraege).toEqual([]);
    expect(zeilen).toEqual(
      expect.arrayContaining([
        '  wird archiviert: arbeitsdaten/gesetzesxml/de-bund/StGB.xml',
        '  geplant: de-bund:StGB',
      ]),
    );
    expect(zeilen.some((z) => z.startsWith('  vorhanden:'))).toBe(false);
    expect(readdirSync(join(repository, 'arbeitsdaten'), { recursive: true }).sort()).toEqual(
      vorher,
    );
  },
);

it('P3-A1: archiviert nur ausgewähltes XML, auch bei fehlender Quelle, und meldet diese mit Exit 1', async () => {
  datei('gesetzesxml/de-bund/StGB.xml', 'alt StGB');
  datei('gesetzesxml/de-bund/VwVfG.xml', 'alt VwVfG');
  datei('gesetzesxml/de-bund/GG.xml', 'GG bleibt');
  const quellenVorher = quellenStand();
  expect(await lauf(['de-bund:StGB', 'de-bund:VwVfG', '--neu'])).toBe(1);
  const [archiv] = archive();
  expect(archive()).toHaveLength(1);
  const archiviert = join(archivordner(), archiv ?? '', 'gesetzesxml/de-bund');
  expect(readdirSync(archiviert).sort()).toEqual(['StGB.xml', 'VwVfG.xml']);
  expect(readFileSync(join(archiviert, 'VwVfG.xml'), 'utf8')).toBe('alt VwVfG');
  expect(inhalt('gesetzesxml/de-bund/GG.xml')).toBe('GG bleibt');
  expect(vorhanden('gesetzesxml/de-bund/VwVfG.xml')).toBe(false);
  expect(auftraege.flatMap((a) => a.gesetze.map((g) => g.kurztitel))).toEqual(['StGB']);
  expect(zeilen).toContain('  nicht erzeugt: de-bund:VwVfG: Quelldatei fehlt');
  expect(zeilen).toContain(`  Archiv: arbeitsdaten/archiv/${archiv}`);
  expect(quellenStand()).toEqual(quellenVorher);
  expect(existsSync(ausstehend())).toBe(false);
});

it('P3-A1: jeder --neu-Lauf erhält einen eigenen Archivordner; Verknüpfung als Archiv wird abgelehnt', async () => {
  expect(await lauf(['de-bund:StGB', '--neu'])).toBe(0);
  expect(await lauf(['de-bund:StGB', '--neu'])).toBe(0);
  expect(archive()).toHaveLength(2);
  rmSync(archivordner(), { recursive: true });
  symlinkSync(join(repository, 'arbeitsdaten/quelldateien'), archivordner());
  await expect(lauf(['de-bund:StGB', '--neu'])).rejects.toThrow(/Verknüpfung/);
  expect(vorhanden('gesetzesxml/de-bund/StGB.xml')).toBe(true);
});

it.each([0, 1])(
  'P3-A2: setzt eine nach %i Verschiebungen unterbrochene Archivierung idempotent fort',
  async (verschoben) => {
    datei('gesetzesxml/de-bund/GG.xml', 'alt GG');
    const alt = unterbrocheneArchivierung(
      ['de-bund:StGB', 'de-bund:GG'],
      ['gesetzesxml/de-bund/StGB.xml', 'gesetzesxml/de-bund/GG.xml'],
      verschoben,
    );
    expect(await lauf(['de-bund:StGB', 'de-bund:GG', '--neu'])).toBe(0);
    expect(zeilen).toContain(
      `  Unterbrochene Archivierung wird abgeschlossen (2 Dateien): ${alt.archiv}`,
    );
    expect(archive()).toEqual([alt.archiv.split('/').at(-1)]);
    expect(readFileSync(join(repository, alt.archiv, 'gesetzesxml/de-bund/GG.xml'), 'utf8')).toBe(
      'alt GG',
    );
    expect(existsSync(ausstehend())).toBe(false);
    expect(auftraege.flatMap((a) => a.gesetze.map((g) => g.kurztitel))).toEqual(['StGB', 'GG']);
  },
);

it.each([
  ['beide vorhanden', true],
  ['beide fehlend', false],
])('P3-A2: Quelle und Ziel %s ist ein Fehler ohne Überschreiben', async (_, beide) => {
  const alt = unterbrocheneArchivierung(['de-bund:StGB'], ['gesetzesxml/de-bund/StGB.xml'], 1);
  const ziel = join(repository, alt.archiv, 'gesetzesxml/de-bund/StGB.xml');
  if (beide) datei('gesetzesxml/de-bund/StGB.xml', 'neu');
  else rmSync(ziel);
  await expect(lauf(['de-bund:StGB', '--neu'])).rejects.toThrow(
    new RegExp(`nicht fortsetzbar.*Archiv: ${alt.archiv}`, 's'),
  );
  if (beide) {
    expect(inhalt('gesetzesxml/de-bund/StGB.xml')).toBe('neu');
    expect(readFileSync(ziel, 'utf8')).toBe('x');
  }
  expect(existsSync(ausstehend())).toBe(true);
  expect(auftraege).toEqual([]);
});

it('P3-A2: weist bei offener Archivierung andere verändernde Aufrufe ab; Vorschau meldet sie', async () => {
  unterbrocheneArchivierung(['de-bund:StGB'], ['gesetzesxml/de-bund/StGB.xml'], 0);
  const fortsetzen = /Zuerst fortsetzen mit: npm run gesetze -- gesetzesxml "de-bund:StGB" --neu/;
  await expect(lauf(['de-bund:StGB'])).rejects.toThrow(fortsetzen);
  await expect(lauf(['de-bund', '--neu'])).rejects.toThrow(fortsetzen);
  const kopieren = liesGesetzeAufruf(['kopieren', 'de-bund']);
  if (kopieren.art !== 'auftrag') throw new Error('kein Auftrag');
  const kopierauftrag = {
    ...kopieren,
    repository,
    auswahl: loeseAuswahlAuf(kopieren.auswahl, repository),
  };
  expect(() => kopiereGesetze(kopierauftrag, () => {})).toThrow(fortsetzen);
  expect(existsSync(join(repository, 'arbeitsdaten/grundbestand'))).toBe(false);
  const kopierzeilen: string[] = [];
  kopiereGesetze({ ...kopierauftrag, vorschau: true }, (z) => kopierzeilen.push(z));
  expect(kopierzeilen.join('\n')).toMatch(fortsetzen);
  await lauf(['de-bund', '--vorschau']);
  expect(zeilen.join('\n')).toMatch(fortsetzen);
  expect(auftraege).toEqual([]);
  expect(vorhanden('gesetzesxml/de-bund/StGB.xml')).toBe(true);
});

it('P3-A3: nach Abbruch während der Erzeugung schließt der Standardlauf Lücken', async () => {
  const abbruch: Antwort = (a) => {
    datei(`gesetzesxml/${a.normgeber}/${a.gesetze[0]?.kurztitel}.xml`, 'fertig');
    return { exitcode: 1 };
  };
  expect(await lauf(['de-bund', '--neu'], app(abbruch))).toBe(1);
  expect(archive()).toHaveLength(1);
  expect(inhalt('gesetzesxml/de-bund/BGB.xml')).toBe('fertig');
  auftraege = [];
  expect(await lauf(['de-bund'])).toBe(0);
  expect(auftraege.flatMap((a) => a.gesetze.map((g) => g.kurztitel))).toEqual(['GG', 'StGB']);
  expect(inhalt('gesetzesxml/de-bund/BGB.xml')).toBe('fertig');
  expect(archive()).toHaveLength(1);
});

it('P3-A4: geänderte Liste nach unterbrochener Archivierung', async () => {
  datei('gesetzesxml/de-bund/GG.xml', 'alt GG');
  datei('gesetzesxml/de-bund/BGB.xml', 'alt BGB');
  liste('StGB', 'GG');
  const alt = unterbrocheneArchivierung(
    ['--liste', 'l.xml'],
    ['gesetzesxml/de-bund/StGB.xml', 'gesetzesxml/de-bund/GG.xml'],
    1,
  );
  liste('GG', 'BGB');
  const vorher = readdirSync(join(repository, 'arbeitsdaten'), { recursive: true }).sort();
  await lauf(['--liste', 'l.xml', '--neu', '--vorschau']);
  expect(zeilen).toEqual(
    expect.arrayContaining([
      `  Unterbrochene Archivierung wird abgeschlossen (2 Dateien): ${alt.archiv}`,
      '  wird archiviert: arbeitsdaten/gesetzesxml/de-bund/BGB.xml',
    ]),
  );
  expect(zeilen).not.toContain('  wird archiviert: arbeitsdaten/gesetzesxml/de-bund/GG.xml');
  expect(readdirSync(join(repository, 'arbeitsdaten'), { recursive: true }).sort()).toEqual(vorher);

  expect(await lauf(['--liste', 'l.xml', '--neu'])).toBe(0);
  const neu = archive().find((a) => !alt.archiv.endsWith(a));
  expect(archive()).toHaveLength(2);
  expect(readFileSync(join(repository, alt.archiv, 'gesetzesxml/de-bund/GG.xml'), 'utf8')).toBe(
    'alt GG',
  );
  expect(readFileSync(join(archivordner(), neu ?? '', 'gesetzesxml/de-bund/BGB.xml'), 'utf8')).toBe(
    'alt BGB',
  );
  expect(auftraege.flatMap((a) => a.gesetze.map((g) => g.kurztitel))).toEqual(['GG', 'BGB']);
  expect(vorhanden('gesetzesxml/de-bund/StGB.xml')).toBe(false);
  expect(zeilen).toEqual(
    expect.arrayContaining([
      expect.stringContaining('abgewählte Ergebnisse im Archiv'),
      '  Archivierungsumfang geändert: weitere vorhandene Ergebnisse der aktuellen Auswahl.',
      `  Archiv: arbeitsdaten/archiv/${neu}`,
    ]),
  );
  expect(existsSync(ausstehend())).toBe(false);
});
