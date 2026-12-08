// Vereinbarte Trennwirkung und Zusatzsynonyme bei unveränderten Textbereichen.
import { expect, it } from 'vitest';
import { analysiereVerweistext } from './verweiserkennung.index';
import { tokenisiere } from './normgrammatik.tokenizer';
import { wendeCanonKontextAn } from './normgrammatik.canon';

const TRENNWOERTER = ['und', 'sowie', 'oder', 'bzw'];

it.each(
  TRENNWOERTER.flatMap((wort) => [wort, `${wort}.`, wort.toUpperCase(), `${wort.toUpperCase()}.`]),
)('%s trennt Zahlenketten und bleibt textlich am vorherigen Zitat', (trenner) => {
  const text = `§§ 433 ${trenner} 434 BGB`;
  const { abschnitte } = analysiereVerweistext(text);
  expect(abschnitte.map((z) => [z.normzahlRoh, z.gesetzRoh])).toEqual([
    ['433', 'BGB'],
    ['434', 'BGB'],
  ]);
  expect(text.slice(abschnitte[0]!.textStart, abschnitte[0]!.textEnde)).toBe(`§§ 433 ${trenner} `);
  expect(tokenisiere(trenner)[0]?.art).toBe('komma');
});

it.each(['iVm', 'i.V.m.', 'i. V. m.'])('%s trennt wie "und"', (trenner) => {
  const paare = (text: string) =>
    analysiereVerweistext(text).abschnitte.map((z) => [z.normzahlRoh, z.gesetzRoh]);
  expect(paare(`§ 1 ${trenner} 2 BGB`)).toEqual([
    ['1', 'BGB'],
    ['2', 'BGB'],
  ]);
  expect(paare(`§ 1 ${trenner} § 2 BGB`)).toEqual([
    ['1', undefined],
    ['2', 'BGB'],
  ]);
});

it.each(['bis', '-', '–', '—', ' - ', ' – ', ' — '])(
  '%s bezeichnet nur die beiden Bereichsenden',
  (trenner) => {
    const text = `§§ 5${trenner === 'bis' ? ' bis ' : trenner}7 BGB`;
    expect(analysiereVerweistext(text).abschnitte.map((z) => [z.normzahlRoh, z.gesetzRoh])).toEqual(
      [
        ['5', 'BGB'],
        ['7', 'BGB'],
      ],
    );
  },
);

it.each(['Art. 3 und 4 GG', 'Art. 3/4 GG'])('Artikelkette: %s', (text) => {
  expect(analysiereVerweistext(text).abschnitte.map((z) => [z.normzahlRoh, z.gesetzRoh])).toEqual([
    ['3', 'GG'],
    ['4', 'GG'],
  ]);
});

it.each(['und', 'oder', 'sowie', 'bzw.'])('%s respektiert neue Gesetzesabschnitte', (trenner) => {
  expect(
    analysiereVerweistext(`§ 5 ${trenner} § 6 BGB`).abschnitte.map((z) => [
      z.normzahlRoh,
      z.gesetzRoh,
    ]),
  ).toEqual([
    ['5', undefined],
    ['6', 'BGB'],
  ]);
  expect(
    analysiereVerweistext(`§ 5 BGB ${trenner} § 6 ZPO`).abschnitte.map((z) => [
      z.normzahlRoh,
      z.gesetzRoh,
    ]),
  ).toEqual([
    ['5', 'BGB'],
    ['6', 'ZPO'],
  ]);
});

it.each(['Buchst.', 'Buchstabe', 'Unterabs.', 'Halbs.'])(
  'Zusatzsynonym %s gehört zur Norm',
  (wort) => {
    const text = wort.startsWith('Buchst')
      ? `§ 3 Abs. 1 Nr. 2 ${wort} a BGB`
      : wort === 'Unterabs.'
        ? `Art. 6 Abs. 1 ${wort} 2 GG`
        : `§ 5 Abs. 1 ${wort} 2 BGB`;
    const { abschnitte } = analysiereVerweistext(text);
    expect(abschnitte).toHaveLength(1);
    expect(abschnitte[0]!.gesetzRoh).toBe(wort === 'Unterabs.' ? 'GG' : 'BGB');
  },
);

it('des ist Füllwort, Titelbindestriche bleiben erhalten', () => {
  expect(analysiereVerweistext('§ 5 des BGB').abschnitte[0]?.gesetzRoh).toBe('BGB');
  for (const titel of ['EG-Vertrag', 'BauO-NRW'])
    expect(analysiereVerweistext(`§ 5 ${titel}`).abschnitte[0]?.gesetzRoh).toBe(titel);
});

it.each(['und', ',', '/', 'sowie.', 'ODER', 'bzw', 'bis', 'des'])(
  'alleinstehendes %s ergibt keine Norm',
  (text) => {
    expect(analysiereVerweistext(text)).toEqual({ abschnitte: [], ambiguitaeten: [] });
  },
);

it.each(['and', 'et', 'AND.', 'Et.'])('Canon-Trenner %s nur im passenden Profil', (wort) => {
  expect(wendeCanonKontextAn(tokenisiere(wort), () => true, wort)[0]?.art).toBe('komma');
  expect(wendeCanonKontextAn(tokenisiere(wort), () => false, wort)[0]?.art).toBe('wort');
  expect(
    analysiereVerweistext(
      `Canons 2265, § 2, 2275, n. 3, ${wort} 2283`,
      () => 'canon',
    ).abschnitte.map((z) => z.normzahlRoh),
  ).toEqual(['2265', '2275', '2283']);
});

it.each(['1/2', '1 und 2', '1, und / 2', '1-2'])(
  'Zusatzkandidaten und Verfeinerungsgrenzen: %s',
  (folge) => {
    const { abschnitte, ambiguitaeten } = analysiereVerweistext(`§ 5 Abs. ${folge} BGB`);
    expect(abschnitte.map((z) => z.normzahlRoh)).toEqual(['5', '2']);
    expect(ambiguitaeten).toHaveLength(1);
    expect(ambiguitaeten[0]).toMatchObject({
      art: 'absatz',
      wert: '2',
      vorherigerIndex: 0,
      index: 1,
    });
  },
);

it('Pluralprüfung überspringt Folgen mehrerer Trenner', () => {
  const { abschnitte, ambiguitaeten } = analysiereVerweistext('§§ 5 Abs. 1, und 2, sowie / 7 BGB');
  expect(abschnitte.map((z) => z.normzahlRoh)).toEqual(['5', '2', '7']);
  expect(ambiguitaeten.map((a) => a.wert)).toEqual(['2']);
});

it('angehängtes bis bleibt Wort; Striche brauchen Zahl links und Ziffer rechts', () => {
  expect(tokenisiere('5bis').map((t) => [t.art, t.wert])).toEqual([
    ['zahl', '5'],
    ['wort', 'bis'],
  ]);
  expect(analysiereVerweistext('§ 5bis BGB').abschnitte[0]?.gesetzRoh).toBe('bis BGB');
  for (const text of ['-7', 'BGB-7', '5-a', '5- BGB'])
    expect(tokenisiere(text).some((t) => t.art === 'komma')).toBe(false);
});

it('Schrägstrich erhält auch im Canon-Profil den Absatzanker', () => {
  const text = 'Canons 2265/ § 2/ 2275/ n. 3/ and 2283';
  const { abschnitte, ambiguitaeten } = analysiereVerweistext(text, () => 'canon');
  expect(abschnitte.map((z) => [z.normzahlRoh, z.praefix])).toEqual([
    ['2265', ['Can.']],
    ['2275', ['Can.']],
    ['2283', ['Can.']],
  ]);
  expect(ambiguitaeten.map((a) => a.wert)).toEqual(['2275']);
});

it.each([
  ['buchst', 'litera'],
  ['buchstabe', 'litera'],
  ['unterabs', 'unterabsatz'],
  ['halbs', 'halbsatz'],
])('Zusatzsynonym %s ist unabhängig von Punkt und Großschreibung', (wort, norm) => {
  for (const form of [wort, `${wort}.`, wort.toUpperCase(), `${wort.toUpperCase()}.`])
    expect(tokenisiere(form)[0]).toMatchObject({ art: 'zusatz', norm, wert: form });
});

it.each(['5aa-7ab', '5 –\t7', '5\n—\u00a07'])(
  'Bereiche erhalten vollständige Nummern und erlauben Leerraum: %s',
  (folge) => {
    expect(analysiereVerweistext(`§§ ${folge} BGB`).abschnitte.map((z) => z.normzahlRoh)).toEqual(
      folge.startsWith('5aa') ? ['5aa', '7ab'] : ['5', '7'],
    );
  },
);
