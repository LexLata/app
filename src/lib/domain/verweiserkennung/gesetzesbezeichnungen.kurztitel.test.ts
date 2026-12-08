// Bekannte vollständige Kurztitel schützen Grammatikbestandteile und Originalspannen.
import { gesetzesreferenz } from '@/test/gesetz/gesetzFabriken';
import { describe, expect, it, vi } from 'vitest';
import * as kurztitelVergleich from '@/lib/domain/gesetz/kurztitelVergleich';
import { readFileSync } from 'node:fs';
import fc from 'fast-check';
import { kurztitelSuchformen, vergleicheKurztitel } from '@/lib/domain/gesetz/kurztitelVergleich';
import type { Kurztitelbestand } from './gesetzesbezeichnungen.kurztitel';
import {
  analysiereVerweistextZielgesetze,
  analysiereVerweistext,
  bereiteGesetzesbezeichnungenVor,
} from './verweiserkennung.index';
import { bereiteKurztitelsucheVor } from './gesetzesbezeichnungen.kurztitel';
import { waehleGesetzeskandidat } from '@/lib/domain/gesetz/gesetzesreferenz';

const leseBekanntenKurztitel = (text: string, start: number, kurztitel: Kurztitelbestand) =>
  bereiteKurztitelsucheVor(kurztitel)(text, start);

const bestand = Object.freeze([
  Object.freeze(gesetzesreferenz({ kurztitel: 'VO zu § 18 LHO' })),
  Object.freeze(gesetzesreferenz({ kurztitel: 'VO zu § 18' })),
  Object.freeze(gesetzesreferenz({ kurztitel: 'SGB\u00a0IV' })),
  Object.freeze(gesetzesreferenz({ kurztitel: 'Art. und Abs. 2 / Can. 3' })),
  Object.freeze(gesetzesreferenz({ kurztitel: 'BGB' })),
  Object.freeze(gesetzesreferenz({ kurztitel: 'EGBGB' })),
]);

describe('bekannte vollständige Kurztitel', () => {
  it.each([
    ['§ 5 VO zu § 18 LHO', ['5'], ['VO zu § 18 LHO']],
    ['VO zu § 18 LHO', [''], ['VO zu § 18 LHO']],
    ['VO zu § 18 LHO 6 BGB', ['', '6'], ['VO zu § 18 LHO', 'BGB']],
    ['§ 5 § 6 BGB', ['5', '6'], [undefined, 'BGB']],
    ['Art. 229 § 2 EGBGB', ['229', '229 2'], ['EGBGB', 'EGBGB']],
    ['§ 5 VO zu, § 18 LHO', ['5', '18'], ['VO zu', 'LHO']],
    ['§ 5 VO zu; § 18 LHO', ['5', '18'], ['VO zu', 'LHO']],
    ['§ 5 VO zu § 18 LHO § 6 BGB', ['5', '6'], ['VO zu § 18 LHO', 'BGB']],
    ['§ 5 VO zu § 18 LHO 6 BGB', ['5', '6'], ['VO zu § 18 LHO', 'BGB']],
    ['§ 5 vo  zu\t§ 18\nLHO', ['5'], ['vo  zu\t§ 18\nLHO']],
    ['§ 5 SGB IV', ['5'], ['SGB IV']],
    ['§ 5 Art. und Abs. 2 / Can. 3', ['5'], ['Art. und Abs. 2 / Can. 3']],
  ])('%s', (text, zahlen, gesetze) => {
    for (const abschnitte of [
      analysiereVerweistext(text, undefined, bereiteGesetzesbezeichnungenVor(bestand)).abschnitte,
      analysiereVerweistextZielgesetze(text, bereiteGesetzesbezeichnungenVor(bestand)),
    ]) {
      expect(abschnitte.map((z) => z.normzahlRoh)).toEqual(zahlen);
      expect(abschnitte.map((z) => z.gesetzRoh)).toEqual(gesetze);
      expect(abschnitte[0]?.textStart).toBe(0);
      expect(abschnitte.at(-1)?.textEnde).toBe(text.length);
      for (let i = 1; i < abschnitte.length; i++)
        expect(abschnitte[i]!.textStart).toBe(abschnitte[i - 1]!.textEnde);
    }
  });

  it('bloßer Kurztitel bezeichnet das ganze Gesetz', () => {
    expect(
      analysiereVerweistext('VO zu § 18 LHO', undefined, bereiteGesetzesbezeichnungenVor(bestand))
        .abschnitte[0]?.ganzesGesetz,
    ).toBe(true);
  });

  it('unbekannter vollständiger Titel behält gewöhnliche Normgrenzen', () => {
    expect(
      analysiereVerweistext('§ 5 VO zu § 18 LHO').abschnitte.map((z) => [
        z.normzahlRoh,
        z.gesetzRoh,
      ]),
    ).toEqual([
      ['5', 'VO zu'],
      ['18', 'LHO'],
    ]);
  });

  it.each(['VO zu § 18 LHOabc', 'VO zu § 18 LHO1', 'VO zu § 18 LHOä', 'VO zu § 18 LHO-abc'])(
    'erkennt keinen Wortanfang: %s',
    (text) => {
      const nurVollstaendig = [gesetzesreferenz({ kurztitel: 'VO zu § 18 LHO' })];
      expect(
        analysiereVerweistext(
          text,
          undefined,
          bereiteGesetzesbezeichnungenVor(nurVollstaendig),
        ).abschnitte.some((z) => z.gesetzRoh === 'VO zu § 18 LHO'),
      ).toBe(false);
    },
  );

  it('Canon-Klassifizierung respektiert bekannte Grammatikwörter', () => {
    const titel = 'and';
    const abschnitte = analysiereVerweistext(
      'can. 5 and',
      () => 'canon',
      bereiteGesetzesbezeichnungenVor([gesetzesreferenz({ kurztitel: titel })]),
    ).abschnitte;
    expect(abschnitte).toHaveLength(1);
    expect(abschnitte[0]).toMatchObject({ normzahlRoh: '5', gesetzRoh: titel, praefix: ['Can.'] });
  });

  it('erhält Schlusspunkt und nachfolgenden Text', () => {
    for (const titel of ['VO zu § 18 LHO', 'VO zu § 18 LHO.']) {
      const text = '§ 5 VO zu § 18 LHO. § 6 BGB';
      const abschnitte = analysiereVerweistext(
        text,
        undefined,
        bereiteGesetzesbezeichnungenVor([...bestand, gesetzesreferenz({ kurztitel: titel })]),
      ).abschnitte;
      expect(abschnitte.map((z) => z.gesetzRoh)).toEqual(['VO zu § 18 LHO.', 'BGB']);
      expect(text.slice(abschnitte[0]!.textStart, abschnitte[0]!.textEnde)).toBe(
        '§ 5 VO zu § 18 LHO. ',
      );
    }
  });

  it.each(['VO zu, § 18 LHO', 'VO zu; § 18 LHO'])(
    'liest auch einen genau so bekannten Titel nicht über Trenner: %s',
    (titel) => {
      expect(
        leseBekanntenKurztitel(titel, 0, [gesetzesreferenz({ kurztitel: titel })]),
      ).toBeUndefined();
    },
  );

  it.each(['SGBIV', 'SGB-VI', 'SG IV'])(
    'entfernt keinen Leerraum und sucht nicht unscharf: %s',
    (titel) => {
      expect(leseBekanntenKurztitel(titel, 0, bestand)).toBeUndefined();
    },
  );

  it('bekannter Schlusspunkt erhält bei der Auflösung Vorrang vor der Form ohne Punkt', () => {
    const ohnePunkt = { kurztitel: 'VO zu § 18 LHO', normgeber: 'de-bund' };
    const mitPunkt = { kurztitel: 'VO zu § 18 LHO.', normgeber: 'de-bund' };
    const abschnitt = analysiereVerweistext(
      '§ 5 vo zu § 18 lho.',
      undefined,
      bereiteGesetzesbezeichnungenVor([ohnePunkt, mitPunkt]),
    ).abschnitte[0]!;
    expect(abschnitt.gesetzRoh).toBe('vo zu § 18 lho.');
    expect(
      waehleGesetzeskandidat(abschnitt.gesetzRoh!, 'de-bund', [ohnePunkt, mitPunkt])?.referenz,
    ).toBe(mitPunkt);
    expect(waehleGesetzeskandidat(abschnitt.gesetzRoh!, 'de-bund', [ohnePunkt])?.referenz).toBe(
      ohnePunkt,
    );
  });
});

it('bekannter Kurztitel endet vor dem Zwischenraum zum folgenden Text', () => {
  expect(leseBekanntenKurztitel('BGB  X', 0, [gesetzesreferenz({ kurztitel: 'BGB' })])).toBe(3);
});

it.each(['', 'BGB', '§ 5 BGB', 'BGB X'])(
  'leerer Kurztitelbestand hat für %s keinen Treffer',
  (text) => {
    expect(leseBekanntenKurztitel(text, 0, [])).toBeUndefined();
  },
);

// Unveränderte Vorschau vor Phase 1 als unabhängige Verhaltensreferenz.
function alteVorschau(text: string, start: number, kandidaten: Kurztitelbestand) {
  const rest = text.slice(start).split(/[,;]/, 1)[0]!;
  let treffer: number | undefined;
  for (let ende = 1; ende <= rest.length; ende++) {
    if (/\s/.test(rest.charAt(ende - 1)) || /[\p{L}\p{N}_–—-]/u.test(rest.charAt(ende))) continue;
    if (
      kurztitelSuchformen(rest.slice(0, ende)).some((form) =>
        kandidaten.some((kandidat) => vergleicheKurztitel(form, kandidat.kurztitel) !== undefined),
      )
    )
      treffer = start + ende;
  }
  return treffer;
}

it('entspricht der alten Vorschau auch mit Kollisionen, Unicode und wechselndem Leerraum', () => {
  const zeichen = fc.constantFrom(
    'A',
    'a',
    'B',
    'b',
    'İ',
    'Σ',
    'Ο',
    'ß',
    'ä',
    '1',
    '_',
    '-',
    '–',
    '—',
    '.',
    '/',
    '§',
    ',',
    ';',
    ' ',
    '\t',
    '\n',
    '\u00a0',
  );
  const text = fc.array(zeichen, { maxLength: 35 }).map((teile) => teile.join(''));
  fc.assert(
    fc.property(text, fc.array(text, { maxLength: 8 }), fc.nat(), (eingabe, titel, position) => {
      const start = position % (eingabe.length + 1);
      const kandidaten = Object.freeze(
        [
          ...titel,
          eingabe.slice(start),
          eingabe.slice(start).trim(),
          eingabe.slice(start, start + 3),
        ].map((kurztitel) => Object.freeze({ kurztitel })),
      );
      expect(leseBekanntenKurztitel(eingabe, start, kandidaten)).toBe(
        alteVorschau(eingabe, start, kandidaten),
      );
    }),
    { seed: 20261011, numRuns: 1000 },
  );
});

it.each(['BGB .', 'BGB\t.', 'BGB\u00a0.'])(
  'erhält den Schlusspunktfallback mit Leerraum vor dem Punkt: %j',
  (text) => {
    expect(leseBekanntenKurztitel(text, 0, [gesetzesreferenz({ kurztitel: 'BGB' })])).toBe(
      text.length,
    );
  },
);

function ressourcenbestand() {
  return Object.freeze(
    ['de-bund.xml', 'de-bw.xml'].flatMap((datei) => {
      const xml = readFileSync(`src-tauri/resources/importindizes/${datei}`, 'utf8');
      return Array.from(
        new DOMParser()
          .parseFromString(xml, 'text/xml')
          .querySelectorAll('importindex > inhalt > gesetz > kurztitel'),
      ).map((el) => Object.freeze(gesetzesreferenz({ kurztitel: el.textContent!.trim() })));
    }),
  );
}

it.each([5, 10])(
  'analysiert %i Wiederholungen mit vollständigem Bestand und Profilabfrage zügig',
  (wiederholungen) => {
    const kandidaten = ressourcenbestand();
    expect(kandidaten.length).toBeGreaterThan(0);
    const text = Array<string>(wiederholungen).fill('§ 5 Abs. 1 und 2 BGB').join(' und ');
    expect(text.length).toBe(wiederholungen === 5 ? 120 : 245);
    const start = performance.now();
    const ergebnis = analysiereVerweistext(
      text,
      () => 'paragraph',
      bereiteGesetzesbezeichnungenVor(kandidaten),
    );
    const dauer = performance.now() - start;
    console.info(
      `Kurztitelsuche: ${text.length} Zeichen, ${kandidaten.length} Titel, ${dauer.toFixed(2)} ms`,
    );
    expect(ergebnis.abschnitte.map((z) => z.gesetzRoh)).toEqual(
      Array<string>(wiederholungen * 2).fill('BGB'),
    );
    expect(dauer).toBeLessThan(2000);
  },
  30000,
);

it('liest den Bestand bei der Vorbereitung einmal, auch mit Profilabfrage und vielen Wortanfängen', () => {
  let gelesen = 0;
  const kandidaten = Object.freeze([
    Object.freeze({
      get kurztitel() {
        gelesen++;
        return 'BGB';
      },
    }),
    Object.freeze({
      get kurztitel() {
        gelesen++;
        return 'SGB IV';
      },
    }),
  ]);
  const text = Array<string>(10).fill('§ 5 Abs. 1 und 2 BGB').join(' und ');
  analysiereVerweistext(text, () => 'paragraph', bereiteGesetzesbezeichnungenVor(kandidaten));
  expect(gelesen).toBe(2);
});

it('begrenzt die Sucharbeit auch vor einem sehr langen unbekannten Wort', () => {
  const normalisierung = vi.spyOn(kurztitelVergleich, 'normalisiereKurztitelSuchform');
  try {
    const text = `BGB ${'X'.repeat(20000)}`;
    expect(leseBekanntenKurztitel(text, 0, [gesetzesreferenz({ kurztitel: 'BGB' })])).toBe(3);
    // Ein kurzer Bestand benötigt nur eine kurze Vorschau, unabhängig von
    // der Länge des unbekannten Folgeworts. Großzügiges Arbeitsbudget.
    expect(normalisierung.mock.calls.length).toBeLessThan(12);
  } finally {
    normalisierung.mockRestore();
  }
});

describe('vollständige Gesetzesbezeichnungen in der Vor- und Endanalyse', () => {
  const bund = 'de-bund';
  const aliase =
    '<verweisaliase version="1"><gesetz kurztitel="KWG" normgeber="de-bund"><alias>Kreditwesengesetz</alias></gesetz></verweisaliase>';
  const bestand = [
    { kurztitel: 'KWG', normgeber: bund, langtitel: 'Gesetz über das Kreditwesen' },
    {
      kurztitel: 'EGBGB',
      normgeber: bund,
      langtitel: 'Einführungsgesetz zum Bürgerlichen Gesetzbuche',
    },
    { kurztitel: 'VO zu § 18 LHO', normgeber: 'de-bw' },
  ];

  it.each([
    ['§ 1 des Kreditwesengesetzes', 'KWG', bund],
    ['§ 1 des Einführungsgesetzes zum Bürgerlichen Gesetzbuch', 'EGBGB', bund],
    ['§ 1 VO zu § 18 LHO', 'VO zu § 18 LHO', 'de-bw'],
  ])('erkennt %s als zusammenhängende Angabe', (text, kurztitel, normgeber) => {
    const bezeichnungen = bereiteGesetzesbezeichnungenVor(bestand, aliase);
    for (const abschnitte of [
      analysiereVerweistextZielgesetze(text, bezeichnungen, bund),
      analysiereVerweistext(text, () => undefined, bezeichnungen, bund).abschnitte,
    ]) {
      expect(abschnitte).toHaveLength(1);
      expect(abschnitte[0]).toMatchObject({
        normzahlRoh: '1',
        textStart: 0,
        textEnde: text.length,
        gesetzesauswahl: { referenz: { kurztitel, normgeber } },
      });
    }
  });

  it.each([
    ['de-bw', 'de-bw'],
    ['de-bund', 'de-bund'],
    ['eu', 'eu'],
    ['de-sn', 'de-bund'],
  ])('wählt bei gleicher Bezeichnung für %s den Normgeber %s', (ausgang, normgeber) => {
    const kandidaten = ['de-bw', 'de-bund', 'eu'].map((normgeber) => ({
      kurztitel: 'GG',
      langtitel: 'Gleiches Gesetz',
      normgeber,
    }));
    for (const reihenfolge of [kandidaten, [...kandidaten].reverse()]) {
      const bezeichnungen = bereiteGesetzesbezeichnungenVor(reihenfolge);
      const text = '§ 1 des Gleichen Gesetzes';
      expect(
        analysiereVerweistextZielgesetze(text, bezeichnungen, ausgang)[0]?.gesetzesauswahl,
      ).toEqual({ referenz: { kurztitel: 'GG', normgeber } });
    }
  });

  it('löst gleichrangige Normalisierungskollisionen nicht nach Reihenfolge oder Titelart auf', () => {
    const kandidaten = [
      { kurztitel: 'Straßenordnung', normgeber: 'de-sn' },
      { kurztitel: 'StrO', normgeber: 'de-he', langtitel: 'Strassenordnung' },
    ];
    for (const reihenfolge of [kandidaten, [...kandidaten].reverse()]) {
      const bezeichnungen = bereiteGesetzesbezeichnungenVor(reihenfolge);
      expect(
        analysiereVerweistextZielgesetze('§ 1 Straßenordnung', bezeichnungen, bund)[0]
          ?.gesetzesauswahl,
      ).toEqual({
        mehrdeutig: true,
        kandidaten: [
          { kurztitel: 'StrO', normgeber: 'de-he' },
          { kurztitel: 'Straßenordnung', normgeber: 'de-sn' },
        ],
      });
    }
  });

  it('prüft die längste vollständige Bezeichnung vor der Normgeberrangfolge', () => {
    const bezeichnungen = bereiteGesetzesbezeichnungenVor([
      { kurztitel: 'Sondergesetz', normgeber: bund },
      { kurztitel: 'SGW', normgeber: 'de-bw', langtitel: 'Sondergesetz für die Wasserwirtschaft' },
    ]);
    const text = '§ 1 Sondergesetz für die Wasserwirtschaft';
    expect(analysiereVerweistextZielgesetze(text, bezeichnungen, bund)[0]?.gesetzesauswahl).toEqual(
      { referenz: { kurztitel: 'SGW', normgeber: 'de-bw' } },
    );
  });

  it.each([
    '<verweisaliase version="2"/>',
    '<verweisaliase version="1"><alias>Grundgesetz</alias></verweisaliase>',
    '<verweisaliase version="1"><gesetz kurztitel="GG" normgeber="de-bund"><alias>  </alias></gesetz></verweisaliase>',
    '<verweisaliase version="1"><gesetz kurztitel="GG" normgeber="DE"><alias>Grundgesetz</alias></gesetz></verweisaliase>',
  ])('meldet ungültiges Alias-XML vollständig als Formatfehler', (xml) => {
    const meldungen = vi.fn();
    expect(() => bereiteGesetzesbezeichnungenVor(bestand, xml)).toThrow();
    const bezeichnungen = bereiteGesetzesbezeichnungenVor(bestand, xml, meldungen);
    expect(meldungen).toHaveBeenCalledOnce();
    expect(
      analysiereVerweistextZielgesetze('§ 1 Grundgesetz', bezeichnungen, bund)[0]?.gesetzesauswahl,
    ).toBeUndefined();
  });

  it('meldet einen verwendeten Alias mit fehlender Referenz und erfindet kein Ziel', () => {
    const meldungen = vi.fn();
    const bezeichnungen = bereiteGesetzesbezeichnungenVor([], aliase, meldungen);
    expect(
      analysiereVerweistextZielgesetze('§ 1 des Kreditwesengesetzes', bezeichnungen, bund)[0]
        ?.gesetzesauswahl,
    ).toEqual({ fehlend: true });
    expect(meldungen).toHaveBeenCalledWith(expect.stringContaining('KWG (de-bund)'), bund);
  });
});

it('erhält bei gleichrangigen Kurz- und Langtiteln alle verbleibenden Referenzen', () => {
  const kandidaten = [
    { kurztitel: 'SGB\u00a0IV', normgeber: 'de-bund' },
    { kurztitel: 'SGB\u202fIV', normgeber: 'de-bund' },
    { kurztitel: 'SozG', normgeber: 'de-bund', langtitel: 'SGB IV' },
    { kurztitel: 'SGB IV', normgeber: 'eu' },
  ];
  for (const reihenfolge of [kandidaten, [...kandidaten].reverse()]) {
    const bestand = bereiteGesetzesbezeichnungenVor(reihenfolge);
    expect(
      analysiereVerweistextZielgesetze('§ 1 SGB IV', bestand, 'de-bund')[0]?.gesetzesauswahl,
    ).toEqual({
      mehrdeutig: true,
      kandidaten: [...kandidaten.slice(0, 2), { kurztitel: 'SozG', normgeber: 'de-bund' }],
    });
  }
});

it('konsumiert die vollständige Bezeichnung auch bei einem fehlenden Aliasziel', () => {
  const bestand = bereiteGesetzesbezeichnungenVor(
    [{ kurztitel: 'SG', normgeber: 'de-bund', langtitel: 'Sondergesetz' }],
    '<verweisaliase version="1"><gesetz kurztitel="SGW" normgeber="de-bund"><alias>Sondergesetz für § 18 LHO</alias></gesetz></verweisaliase>',
  );
  expect(
    analysiereVerweistext('§ 1 des Sondergesetzes für § 18 LHO', undefined, bestand, 'de-bund')
      .abschnitte,
  ).toMatchObject([
    {
      normzahlRoh: '1',
      gesetzRoh: 'des Sondergesetzes für § 18 LHO',
      gesetzesauswahl: { fehlend: true },
    },
  ]);
});
