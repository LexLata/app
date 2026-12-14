// verweisdiagnose.integration.test.ts
// Diagnose von echten Arbeitsdateien einschließlich des vom Tagger erzeugten XML.
import { createHash } from 'node:crypto';
import { cp, mkdir, mkdtemp, readdir, readFile, realpath, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { invoke } from '@tauri-apps/api/core';
import { parseGesetzesXML } from '@/lib/darstellung/darstellung.index';
import { aktuellerTextAnPfad } from '@/lib/domain/textpfad/textpfad.index';
import { bereiteMitgelieferteGesetzesbezeichnungenVor } from '@/lib/domain/verweiserkennung/verweiserkennung.index';
import { taggeGesetzesXMLMitKontext } from '@/lib/import/intern/gesetzesxml-nachbereitung/gesetzesxml-nachbereitung.index';
import { liesGesetzeAufruf } from '@/../scripts/werkzeuge/entwicklerlauf/gesetzeArgumente';
import { loeseAuswahlAuf } from '@/../scripts/werkzeuge/entwicklerlauf/gesetzeAuswahl';
import {
  fuehreVerweisdiagnoseAus,
  verweisdiagnose,
} from '@/../scripts/werkzeuge/entwicklerlauf/verweisdiagnose/verweisdiagnoseAblauf';

// Jeder Tauri-Aufruf wäre ein Zugriff auf App-Daten statt auf Repositorydateien.
vi.mock('@tauri-apps/api/core', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@tauri-apps/api/core')>()),
  invoke: vi.fn(() => {
    throw new Error('Offline-Diagnose hat Tauri aufgerufen.');
  }),
}));

let repository: string;
const ALIASDATEI = 'src/lib/domain/verweiserkennung/verweisaliase.xml';
const grundbestand = 'docs/doku/testdaten/grundbestand.xml';
const arbeitsdaten = 'arbeitsdaten/gesetzesxml';

async function schreibe(pfad: string, text: string) {
  const datei = join(repository, pfad);
  await mkdir(dirname(datei), { recursive: true });
  await writeFile(datei, text);
  return datei;
}

const norm = (nr: number, text = '') =>
  `<norm id="n${nr}"><bezeichnung>§ ${nr}</bezeichnung><text>${text}</text></norm>`;
const gesetz = (titel: string, inhalt: string, normgeber = 'de-bund') =>
  `<gesetz version="1"><infos><kurztitel>${titel}</kurztitel><langtitel>${titel}</langtitel><normgeber>${normgeber}</normgeber></infos><inhalt>${inhalt}</inhalt></gesetz>`;
const verweis = (zahl: number, ziel?: string, normgeber = 'de-bund', normziel = `§ ${zahl}`) =>
  `<verweis norm="${normziel}"${ziel ? ` gesetz="${ziel}" normgeber="${normgeber}"` : ''}>${zahl}</verweis>`;

async function speichereGesetz(titel: string, inhalt: string, normgeber = 'de-bund') {
  return schreibe(
    `${arbeitsdaten}/${normgeber}/${encodeURIComponent(titel)}.xml`,
    gesetz(titel, inhalt, normgeber),
  );
}

/** Aufruf wie `npm run gesetze -- verweisdiagnose ARGUMENTE`. */
function aufruf(...args: string[]) {
  const gelesen = liesGesetzeAufruf(['verweisdiagnose', ...args]);
  if (gelesen.art !== 'auftrag') throw new Error('kein Auftrag');
  return {
    ...gelesen,
    repository,
    aufrufauswahl: gelesen.auswahl,
    auswahl: loeseAuswahlAuf(gelesen.auswahl, repository),
  };
}

async function diagnose(...args: string[]) {
  const lauf = await fuehreVerweisdiagnoseAus(aufruf(...args));
  if (!lauf.ziel) throw new Error('kein Bericht');
  const gruppenJson = await readFile(
    join(repository, lauf.ziel, 'verweisdiagnose.gruppen.json'),
    'utf8',
  );
  const fundstellenJson = await readFile(
    join(repository, lauf.ziel, 'verweisdiagnose.fundstellen.json'),
    'utf8',
  );
  const details = JSON.parse(fundstellenJson);
  return {
    ...lauf,
    gruppenJson,
    fundstellenJson,
    ...JSON.parse(gruppenJson),
    details,
    fundstellen: details.fundstellen,
  };
}

beforeEach(async () => {
  repository = await realpath(await mkdtemp(join(tmpdir(), 'lexlata-verweisdiagnose-')));
  await cp('src-tauri/resources/europa', join(repository, 'src-tauri/resources/europa'), {
    recursive: true,
  });
  const alias = await readFile(ALIASDATEI, 'utf8');
  await schreibe(ALIASDATEI, alias);
  await schreibe(
    'src-tauri/resources/importindizes/de-bund.xml',
    '<importindex version="1"><infos><normgeber>de-bund</normgeber><datenquelle name="Gesetze im Internet"/><quellabrufzeit>2026-10-25T00:00:00Z</quellabrufzeit><letzteNeuerung>2026-10-25T00:00:00Z</letzteNeuerung></infos><inhalt>' +
      [
        ['KWG', 'Kreditwesengesetz'],
        ['SGB 8', 'Sozialgesetzbuch – Achtes Buch'],
        ['GG', 'Grundgesetz'],
        ['ZielG', 'Zielgesetz'],
        ['DoppelG', 'Mehrdeutige Verordnung'],
        ['AnderesG', 'Mehrdeutige Verordnung'],
        ['TitG', 'Gesetz zu Artikel 31'],
      ]
        .map(
          ([titel, lang]) =>
            `<gesetz><kurztitel>${titel}</kurztitel><langtitel>${lang}</langtitel><abrufkennung>x</abrufkennung></gesetz>`,
        )
        .join('') +
      '</inhalt></importindex>',
  );
  vi.stubGlobal(
    'fetch',
    vi.fn(() => {
      throw new Error('Offline-Diagnose hat das Netz aufgerufen.');
    }),
  );
});

afterEach(async () => {
  try {
    expect(fetch).not.toHaveBeenCalled();
    expect(invoke).not.toHaveBeenCalled();
  } finally {
    vi.mocked(invoke).mockClear();
    vi.unstubAllGlobals();
    await rm(repository, { recursive: true, force: true });
  }
});

it('prüft gespeicherte Ziele, offene Normgrenzen und zusätzliche Normangaben getrennt', async () => {
  const quelle = await speichereGesetz(
    'AusgangG',
    [
      norm(1, `Eigen § ${verweis(2)}.`),
      norm(2, `Fremd § ${verweis(7, 'ZielG')} ZielG.`),
      norm(3, `Eigen § ${verweis(2)} des unbekannten Einspruchsgesetzes.`),
      norm(4, `Rein § ${verweis(41)}.`),
      norm(5, `Fremd § ${verweis(55, 'ZielG')} ZielG.`),
      norm(6, `Fremd § ${verweis(7, 'NichtDaG')} NichtDaG.`),
      norm(7, `Offen § ${verweis(2)} Abs. 1, 23.`),
      norm(8, 'Noch ungetaggt § 29.'),
      norm(9, `Abweichend § ${verweis(7, 'ZielG')} Grundgesetz.`),
      norm(10, `Lokales § ${verweis(2)} SpeicherG.`),
      norm(11, `Kollision § ${verweis(2)} der Mehrdeutigen Verordnung.`),
      norm(12, 'Ein Titel ist Gesetz zu Artikel 31.'),
      norm(
        13,
        `Verschachtelt <nummer zahl="1">siehe § ${verweis(2)}</nummer> und § ${verweis(53)}.`,
      ),
    ].join(''),
  );
  const ziel = await speichereGesetz('ZielG', norm(7));
  await speichereGesetz('SpeicherG', norm(7));
  // Ausgangsdatei, gelesenes Zielgesetz außerhalb der Auswahl, Referenzdateien und Aliasbestand.
  const gelesen = [
    quelle,
    ziel,
    join(repository, 'src-tauri/resources/importindizes/de-bund.xml'),
    join(repository, 'src-tauri/resources/europa/europaKuratiert.json'),
    join(repository, 'src-tauri/resources/europa/EMRK_europarat.xml'),
    join(repository, ALIASDATEI),
  ];
  const vorher = await Promise.all(gelesen.map((datei) => readFile(datei)));
  const bericht = await diagnose('de-bund:AusgangG');
  expect(bericht.abdeckung).toMatchObject({
    geleseneAusgangsgesetze: 1,
    geleseneZielgesetze: 3,
    gespeicherteVerweise: 12,
    nichtPruefbareZiele: { fehlt: 1, unlesbar: 0, mehrdeutig: 0 },
  });
  const jeNorm = (xmlId: string) =>
    bericht.fundstellen
      .filter((f: { xmlId: string }) => f.xmlId === xmlId)
      .map((f: { art: string }) => f.art)
      .sort();
  expect(jeNorm('n1')).toEqual([]);
  expect(jeNorm('n2')).toEqual([]);
  expect(jeNorm('n3')).toEqual(['verdaechtiger-eigenverweis']);
  expect(jeNorm('n4')).toEqual(['eigenverweis-nicht-eindeutig-aufloesbar']);
  expect(jeNorm('n5')).toEqual(['fremdverweis-nicht-eindeutig-aufloesbar']);
  expect(jeNorm('n6')).toEqual([]);
  expect(jeNorm('n7')).toEqual(['nicht-aufloesbare-mehrdeutigkeit']);
  expect(jeNorm('n8')).toEqual(['moegliche-ungetaggte-normangabe']);
  expect(jeNorm('n9')).toEqual(['fremdverweis-abweichende-bezeichnung']);
  expect(jeNorm('n10')).toEqual(['verdaechtiger-eigenverweis']);
  expect(jeNorm('n11')).toEqual(['nicht-aufloesbare-mehrdeutigkeit', 'verdaechtiger-eigenverweis']);
  expect(jeNorm('n12')).toEqual([]);
  expect(jeNorm('n13')).toEqual(['eigenverweis-nicht-eindeutig-aufloesbar']);
  expect(Object.keys(bericht.referenzgrundlage.dateien)).toEqual(
    expect.arrayContaining([ALIASDATEI, 'src-tauri/resources/importindizes/de-bund.xml']),
  );
  expect(await Promise.all(gelesen.map((datei) => readFile(datei)))).toEqual(vorher);
});

it.each([
  ['de-bund', true],
  ['eu', false],
])(
  'meldet fehlende Aliasziele im Gesetz des Normgebers %s nach denselben Regeln wie die Nachbereitung',
  async (normgeber, gemeldet) => {
    // Der Bundesindex kennt KWG nicht; der Alias „Kreditwesengesetz“ zeigt auf ein fehlendes Ziel.
    await schreibe(
      'src-tauri/resources/importindizes/de-bund.xml',
      '<importindex version="1"><infos><normgeber>de-bund</normgeber><datenquelle name="Gesetze im Internet"/><quellabrufzeit>2026-10-25T00:00:00Z</quellabrufzeit><letzteNeuerung>2026-10-25T00:00:00Z</letzteNeuerung></infos><inhalt><gesetz><kurztitel>GG</kurztitel><langtitel>Grundgesetz</langtitel><abrufkennung>x</abrufkennung></gesetz></inhalt></importindex>',
    );
    await speichereGesetz('AusgangG', norm(1, 'Siehe § 5 des Kreditwesengesetzes.'), normgeber);
    const bericht = await diagnose(`${normgeber}:AusgangG`);
    const einschraenkungen = bericht.referenzgrundlage.einschraenkungen.join(' ');
    expect(einschraenkungen.includes('KWG (de-bund)')).toBe(gemeldet);
    expect(bericht.vollstaendig).toBe(!gemeldet);
  },
);

it('weist einen nicht lesbaren Aliasbestand als Einschränkung aus', async () => {
  await rm(join(repository, ALIASDATEI));
  await speichereGesetz('AusgangG', norm(1));
  const bericht = await diagnose('de-bund:AusgangG');
  expect(bericht.vollstaendig).toBe(false);
  expect(bericht.referenzgrundlage.einschraenkungen.join(' ')).toContain(
    'verweisaliase.xml: Der Verweisaliasbestand ist nicht lesbar',
  );
  expect(bericht.referenzgrundlage.dateien[ALIASDATEI].fehler).toBeTruthy();
});

it('gruppiert verschiedene Normketten mit gemeinsamem Anschluss und verlinkt alle Detailbelege', async () => {
  await speichereGesetz(
    'AusgangG',
    [
      norm(
        1,
        `Laut §§ ${verweis(2)}, ${verweis(3)} Abs. 1 des Unbekannten Wassergesetzes gilt dies.`,
      ),
      norm(2, `Laut § ${verweis(3)} Satz 1 des Unbekannten Wassergesetzes endet der Anspruch.`),
      norm(3, `Laut § ${verweis(1)} des Unbekannten Wassergesetzes beginnt die Frist.`),
      norm(4, `Laut § ${verweis(2)} Abs. 2 des Unbekannten Wassergesetzes gilt die Zahlung.`),
      norm(5, `Laut § ${verweis(1)} des Unbekannten Forstgesetzes gilt die Zahlung.`),
    ].join(''),
  );
  const bericht = await diagnose('alle');
  expect(bericht.vollstaendig).toBe(true);
  expect(bericht.anzahlJeBefundart['verdaechtiger-eigenverweis']).toBe(5);
  expect(bericht.gruppen).toHaveLength(2);
  const [gruppe, weitere] = bericht.gruppen;
  expect(gruppe).toMatchObject({
    anzahl: 4,
    gemeinsamerAnschlusstext: 'unbekannten wassergesetzes',
  });
  expect(gruppe.beispiele).toHaveLength(3);
  expect(gruppe.beobachteteZielverteilung[0].anzahl).toBe(5);
  expect(weitere.anzahl).toBe(1);
  expect(bericht.fundstellen.map((f: { gruppenId: string }) => f.gruppenId)).toEqual([
    gruppe.gruppenId,
    gruppe.gruppenId,
    gruppe.gruppenId,
    gruppe.gruppenId,
    weitere.gruppenId,
  ]);
  expect(bericht.fundstellen[0]).toMatchObject({
    xmlId: 'n1',
    dateipfad: 'arbeitsdaten/gesetzesxml/de-bund/AusgangG.xml',
    textstelle: { pfad: { typ: 'normtext' }, zeichenbereichStart: 5, zeichenbereichEnde: 19 },
    originalAnschlusstext: ' des Unbekannten Wassergesetzes gilt dies.',
    ziele: [
      { normbezeichnung: '§ 2', textstelle: { zeichenbereichStart: 8, zeichenbereichEnde: 9 } },
      { normbezeichnung: '§ 3', textstelle: { zeichenbereichStart: 11, zeichenbereichEnde: 12 } },
    ],
  });
  const wiederholung = await diagnose('alle');
  expect(wiederholung.gruppenJson).toBe(bericht.gruppenJson);
  expect(wiederholung.fundstellenJson).toBe(bericht.fundstellenJson);
  expect(bericht.eingabeSha256).toMatch(/^[a-f0-9]{64}$/);
  expect(bericht.details.eingabeSha256).toBe(bericht.eingabeSha256);
  expect(bericht.details.erkennungSha256).toBe(bericht.erkennungSha256);
  expect(createHash('sha256').update(JSON.stringify(bericht.details.manifest)).digest('hex')).toBe(
    bericht.eingabeSha256,
  );
  expect(JSON.parse(bericht.gruppenJson)).not.toHaveProperty('gesetzesdateien');
  expect(bericht.gruppenJson).toMatch(/^\{\n {2}"version": 1,/);
  expect(bericht.fundstellenJson).toMatch(/^\{\n {2}"version": 1,/);
});

it('weist bei der Grundbestandsauswahl fehlende, defekte und mehrdeutige Dateien separat aus', async () => {
  await schreibe(
    grundbestand,
    '<grundbestand version="1"><infos><geaendert>2026-10-25T00:00:00Z</geaendert></infos><inhalt><de-bund><gesetz>AusgangG</gesetz><gesetz>FehltG</gesetz><gesetz>DefektG</gesetz><gesetz>UnlesbarG</gesetz></de-bund></inhalt></grundbestand>',
  );
  await speichereGesetz(
    'AusgangG',
    norm(1, `§ ${verweis(4, 'DefektG')}. § ${verweis(5, 'DoppeltG')}.`),
  );
  await schreibe(`${arbeitsdaten}/de-bund/DefektG.xml`, '<gesetz><kaputt>');
  await schreibe(`${arbeitsdaten}/de-bund/UnlesbarG.xml`, '<gesetz/>');
  await speichereGesetz('DoppeltG', norm(5));
  // Nicht kanonisch kodiert: wie bei allen Aktionen kein zuordenbares Gesetz, sondern Dateifehler.
  await schreibe(`${arbeitsdaten}/de-bund/Doppelt%47.xml`, gesetz('DoppeltG', norm(1)));
  const bericht = await diagnose('grundbestand');
  expect(bericht.vollstaendig).toBe(false);
  expect(bericht.auswahl).toMatchObject({
    modus: 'grundbestand',
    liste: { pfad: grundbestand, sha256: expect.stringMatching(/^[a-f0-9]{64}$/) },
  });
  expect(bericht.abdeckung).toMatchObject({
    geleseneAusgangsgesetze: 1,
    geleseneZielgesetze: 2,
    gespeicherteVerweise: 2,
    fehlendeAusgangsdateien: [{ kurztitel: 'FehltG', normgeber: 'de-bund' }],
    nichtPruefbareZiele: { fehlt: 0, unlesbar: 1, mehrdeutig: 0 },
    dateifehler: [{ pfad: `${arbeitsdaten}/de-bund/Doppelt%47.xml` }],
  });
  expect(
    bericht.details.manifest.gesetzesdateien
      .filter((d: { fehler?: string }) => d.fehler)
      .map((d: { fehler: string }) => d.fehler)
      .sort(),
  ).toEqual(['unlesbar', 'unlesbar']);
  expect(bericht.abdeckung.nichtLesbareGesetzesdateien).toHaveLength(2);
  expect(bericht.gruppen).toEqual([]);
  expect(bericht.fundstellen).toEqual([]);
});

it('liest Alias-Verweise aus dem neu getaggten XML und bewahrt vorhandene Markierungskoordinaten', async () => {
  const ausgang = gesetz('AusgangG', norm(1, '🙂 Siehe Art. 2 VO 2016/679 und § 13.'));
  const referenz = {
    normgeber: 'eu',
    kurztitel: 'DSGVO',
    langtitel: 'Datenschutz-Grundverordnung',
  };
  const vorher = parseGesetzesXML(ausgang)?.elemente[0]?.data;
  const textstelle = {
    pfad: { typ: 'normtext' as const },
    zeichenbereichStart: 14,
    zeichenbereichEnde: 15,
  };
  expect(vorher && aktuellerTextAnPfad(vorher, textstelle)).toBe('2');
  const getaggt = await taggeGesetzesXMLMitKontext(ausgang, 'AusgangG', 'de-bund', {
    gesetzesbezeichnungenFuer: async () =>
      bereiteMitgelieferteGesetzesbezeichnungenVor([referenz], (meldung) => {
        throw new Error(meldung);
      }),
  });
  expect(getaggt).toContain('<verweis gesetz="DSGVO" normgeber="eu" norm="Art. 2">2</verweis>');
  const nachher = parseGesetzesXML(getaggt)?.elemente[0]?.data;
  expect(nachher && aktuellerTextAnPfad(nachher, textstelle)).toBe('2');
  await schreibe(`${arbeitsdaten}/de-bund/AusgangG.xml`, getaggt);
  await speichereGesetz(
    'DSGVO',
    '<norm id="a1"><bezeichnung>Art. 1</bezeichnung><text/></norm>',
    'eu',
  );
  const bericht = await diagnose('de-bund:AusgangG');
  expect(bericht.abdeckung.gespeicherteVerweise).toBe(2);
  expect(bericht.fundstellen).toEqual(
    expect.arrayContaining([
      expect.objectContaining({
        art: 'fremdverweis-nicht-eindeutig-aufloesbar',
        originalAnschlusstext: ' VO 2016/679 und § 13.',
        ziele: [
          expect.objectContaining({
            gesetz: { normgeber: 'eu', kurztitel: 'DSGVO' },
            normbezeichnung: 'Art. 2',
            textstelle,
          }),
        ],
      }),
    ]),
  );
  expect(bericht.anzahlJeBefundart['fremdverweis-abweichende-bezeichnung']).toBe(0);
  expect(bericht.details.manifest.gesetzesdateien).toContainEqual({
    referenz: { normgeber: 'de-bund', kurztitel: 'AusgangG' },
    dateien: [
      {
        pfad: `${arbeitsdaten}/de-bund/AusgangG.xml`,
        sha256: createHash('sha256').update(getaggt).digest('hex'),
      },
    ],
  });
  expect(bericht.referenzgrundlage.dateien[ALIASDATEI].sha256).toMatch(/^[a-f0-9]{64}$/);
});

it('verwendet angegebene Indexstände und protokolliert fehlende Referenzdateien', async () => {
  await speichereGesetz('AusgangG', norm(1));
  const standard = await readFile(
    join(repository, 'src-tauri/resources/importindizes/de-bund.xml'),
    'utf8',
  );
  await schreibe('arbeitsdaten/indexstand/de-bund.xml', standard);
  const bericht = await diagnose('--importindizes', 'arbeitsdaten/indexstand', 'alle');
  expect(bericht.referenzgrundlage).toMatchObject({
    importindizes: 'explizite-exportierte-staende',
    dateien: {
      'arbeitsdaten/indexstand/de-bund.xml': { sha256: expect.stringMatching(/^[a-f0-9]{64}$/) },
    },
  });
  expect(bericht.vollstaendig).toBe(true);
  const fehlt = await diagnose(
    '--importindizes',
    'arbeitsdaten/fehlender-stand',
    'de-bund:AusgangG',
  );
  expect(fehlt.vollstaendig).toBe(false);
  expect(fehlt.referenzgrundlage.einschraenkungen).toHaveLength(1);
});

it('sucht großzügiger nach Präfixen, berücksichtigt aber Canon-Absätze und Ketten', async () => {
  const canon = gesetz('CanonG', norm(1, 'Nach Can. 4 § 2 und in Paragraph 17.')).replace(
    '<normgeber>',
    '<normpraefix>canon</normpraefix><normgeber>',
  );
  await schreibe(`${arbeitsdaten}/de-bund/CanonG.xml`, canon);
  await speichereGesetz('AusgangG', norm(1, 'Siehe §§ 3, 5 und 7.'));
  const bericht = await diagnose('alle');
  expect(bericht.anzahlJeBefundart['moegliche-ungetaggte-normangabe']).toBe(3);
  const kandidaten = bericht.fundstellen.map(
    (f: { kontext: string; weitereZeichenbereiche: { start: number; ende: number }[] }) =>
      f.weitereZeichenbereiche.map(({ start, ende }) => f.kontext.slice(start, ende)).join(','),
  );
  expect(kandidaten.sort()).toEqual(['17', '3,5,7', '4']);
});

it('erkennt einen abweichenden Anschluss auch an einem gespeicherten Tag ohne Normpräfix', async () => {
  await speichereGesetz('AusgangG', norm(1, `Vergleiche ${verweis(25, 'ZielG')} GG.`));
  await speichereGesetz('ZielG', norm(25));
  const bericht = await diagnose('de-bund:AusgangG');
  expect(bericht.fundstellen).toEqual([
    expect.objectContaining({
      art: 'fremdverweis-abweichende-bezeichnung',
      originalAnschlusstext: ' GG.',
      ziele: [
        expect.objectContaining({
          gesetz: { normgeber: 'de-bund', kurztitel: 'ZielG' },
          normbezeichnung: '§ 25',
          pruefung: 'eindeutig',
        }),
      ],
    }),
  ]);
});

it('fasst gemeinsame Wortanfänge zusammen, auch wenn jeder Anschluss weitergeht', async () => {
  await speichereGesetz(
    'AusgangG',
    [
      norm(
        1,
        `Das folgt aus § ${verweis(2)} des Unbekannten Wassergesetzes und die Behörde entscheidet darüber.`,
      ),
      norm(
        2,
        `Das gilt nach § ${verweis(3)} des Unbekannten Wassergesetzes nach Auffassung der Behörde auch hier.`,
      ),
      norm(
        3,
        `Das gilt nach § ${verweis(1)} des Unbekannten Wassergesetzes mit Wirkung ab Montag.`,
      ),
      norm(
        4,
        `Das folgt aus § ${verweis(2)} des Unbekannten Forstgesetzes und die Behörde prüft den Anspruch.`,
      ),
    ].join(''),
  );
  const bericht = await diagnose('de-bund:AusgangG');
  expect(bericht.gruppen).toEqual([
    expect.objectContaining({
      art: 'verdaechtiger-eigenverweis',
      anzahl: 3,
      gemeinsamerAnschlusstext: 'unbekannten wassergesetzes',
    }),
    expect.objectContaining({ art: 'verdaechtiger-eigenverweis', anzahl: 1 }),
  ]);
  expect(
    bericht.fundstellen
      .filter((f: { gruppenId: string }) => f.gruppenId === bericht.gruppen[0].gruppenId)
      .map((f: { xmlId: string }) => f.xmlId),
  ).toEqual(['n1', 'n2', 'n3']);
});

it.runIf(process.platform === 'linux')(
  'weist Zielgesetze mit mehreren zuordenbaren Dateien als mehrdeutig aus',
  async () => {
    await speichereGesetz('AusgangG', norm(1, `§ ${verweis(5, 'DoppeltG')}.`));
    await speichereGesetz('DoppeltG', norm(1));
    await schreibe(`${arbeitsdaten}/de-bund/doppeltg.xml`, gesetz('DoppeltG', norm(1)));
    const bericht = await diagnose('de-bund:AusgangG');
    expect(bericht.abdeckung.nichtPruefbareZiele).toEqual({ fehlt: 0, unlesbar: 0, mehrdeutig: 1 });
  },
);

it('Normgeberauswahl wählt Ausgangsgesetze, prüft Ziele anderer Normgeber und lässt fremde Bestände aus', async () => {
  await speichereGesetz('ZielG', norm(7));
  await speichereGesetz('AusgangEU', norm(1, `Siehe § ${verweis(7, 'ZielG')} ZielG.`), 'eu');
  await speichereGesetz('EMRK', norm(1, 'Unbeachtet § 99.'), 'europarat');
  const bericht = await diagnose('eu');
  expect(bericht.auswahl).toMatchObject({ modus: 'normgeber', normgeber: 'eu', anzahl: 1 });
  expect(bericht.abdeckung).toMatchObject({
    geleseneAusgangsgesetze: 1,
    geleseneZielgesetze: 2,
    gespeicherteVerweise: 1,
    nichtPruefbareZiele: { fehlt: 0, unlesbar: 0, mehrdeutig: 0 },
  });
  expect(
    bericht.details.manifest.gesetzesdateien.map(
      (d: { referenz: { normgeber: string } }) => d.referenz.normgeber,
    ),
  ).not.toContain('europarat');
});

it('eigene Liste: Pfad und SHA-256 im Bericht; Exit 1 bei eingeschränkter Abdeckung', async () => {
  await speichereGesetz('AusgangG', norm(1));
  const listentext =
    '<grundbestand version="1"><infos><geaendert>2026-10-25T00:00:00Z</geaendert></infos><inhalt><de-bund><gesetz>AusgangG</gesetz><gesetz>FehltG</gesetz></de-bund></inhalt></grundbestand>';
  await schreibe('arbeitsdaten/liste.xml', listentext);
  const zeilen: string[] = [];
  expect(
    await verweisdiagnose(aufruf('--liste', 'arbeitsdaten/liste.xml'), (z) => zeilen.push(z)),
  ).toBe(1);
  expect(zeilen.join('\n')).toMatch(
    /Verweisdiagnose: arbeitsdaten\/berichte\/diagnose\/verweisdiagnose-/,
  );
  expect(zeilen.join('\n')).toMatch(/eingeschränkt/);
  const bericht = await diagnose('--liste', 'arbeitsdaten/liste.xml');
  expect(bericht.auswahl).toEqual({
    modus: 'liste',
    liste: {
      pfad: 'arbeitsdaten/liste.xml',
      sha256: createHash('sha256').update(listentext).digest('hex'),
    },
    anzahl: 2,
  });
  expect(bericht.abdeckung.fehlendeAusgangsdateien).toEqual([
    { normgeber: 'de-bund', kurztitel: 'FehltG' },
  ]);
});

it('Vorschau nennt Auswahl und fehlende Eingaben ohne Bericht oder Änderung', async () => {
  const quelle = await speichereGesetz('AusgangG', norm(1));
  const vorher = await readFile(quelle, 'utf8');
  const zeilen: string[] = [];
  const code = await verweisdiagnose(
    aufruf('de-bund:AusgangG', 'de-bund:FehltG', '--vorschau'),
    (z) => zeilen.push(z),
  );
  expect(code).toBe(1);
  expect(zeilen).toContain('Vorschau verweisdiagnose (gesetze): 2 ausgewählt');
  expect(zeilen).toContain('  fehlt: de-bund:FehltG: kein GesetzesXML');
  expect(await readdir(join(repository, 'arbeitsdaten'))).toEqual(['gesetzesxml']);
  expect(await readFile(quelle, 'utf8')).toBe(vorher);
});

it('Importindexordner außerhalb von arbeitsdaten wird vor jedem Lesen abgelehnt', async () => {
  await expect(
    fuehreVerweisdiagnoseAus(aufruf('--importindizes', 'src-tauri', 'alle')),
  ).rejects.toThrow(/unter arbeitsdaten/);
});
