// Prüft Zeichenbereiche und die verschiedenen Auflösungsregeln beider Profile.
import { describe, expect, it } from 'vitest';
import {
  analysiereNormtext,
  analysiereVerweistext,
  bereiteGesetzesbezeichnungenVor,
} from './verweiserkennung.index';

const bgb = { kurztitel: 'BGB', normgeber: 'de-bund' };
const bezeichnungen = bereiteGesetzesbezeichnungenVor([bgb]);

describe('gemeinsame Normgrammatik', () => {
  it.each([
    ['§§ 280 Abs. 1, 281 Abs. 2 BGB', ['280', '281']],
    ['§§ 280 bis 283 BGB', ['280', '283']],
    ['§ 433a BGB', ['433a']],
  ] as const)('liefert die Originalbereiche der Normzahlen in %s', (text, zahlen) => {
    const { abschnitte } = analysiereVerweistext(text, undefined, bezeichnungen, bgb.normgeber);
    const normtext = `🔎 Vgl. ${text}; danach weiter.`;
    const normangaben = analysiereNormtext(normtext, bgb, bezeichnungen);
    expect(
      abschnitte.flatMap(
        ({ normzahlbereiche }) =>
          normzahlbereiche?.map(({ start, ende }) => text.slice(start, ende)) ?? [],
      ),
    ).toEqual(zahlen);
    expect(
      normangaben.flatMap(({ normzahlbereiche }) =>
        normzahlbereiche.map(({ start, ende }) => normtext.slice(start, ende)),
      ),
    ).toEqual(zahlen);
    expect(
      normangaben.map(({ normangabeEnde }) => normtext.slice(normangabeEnde, normangabeEnde + 4)),
    ).toEqual(zahlen.map(() => ' BGB'));
  });

  it('teilt zusammengesetzte Angaben in beiden Profilen und begrenzt den Artikelkontext', () => {
    const egbgb = { kurztitel: 'EGBGB', normgeber: 'de-bund' };
    const bestand = bereiteGesetzesbezeichnungenVor([bgb, egbgb]);
    const text = 'Art. 247 §§ 3, 4 EGBGB, Art. 246a § 1 EGBGB, § 4 BGB';
    const normtext = analysiereNormtext(text, bgb, bestand);
    const verweistext = analysiereVerweistext(text, undefined, bestand, bgb.normgeber);
    const erwartet = [
      ['Art. 247', '247', egbgb],
      ['Art. 247 § 3', '3', egbgb],
      ['Art. 247 § 4', '4', egbgb],
      ['Art. 246a', '246a', egbgb],
      ['Art. 246a § 1', '1', egbgb],
      ['§ 4', '4', bgb],
    ];
    expect(
      normtext.map((angabe) => [
        angabe.normbezeichnung,
        angabe.normzahlbereiche.map(({ start, ende }) => text.slice(start, ende)).join(' '),
        angabe.gesetzesauswahl?.referenz,
      ]),
    ).toEqual(erwartet);
    expect(
      verweistext.abschnitte.map((abschnitt) => [
        abschnitt.anzeigeText,
        abschnitt.normzahlbereiche?.map(({ start, ende }) => text.slice(start, ende)).join(' '),
        abschnitt.gesetzesauswahl?.referenz,
      ]),
    ).toEqual(erwartet);
  });

  it('bildet einen Mehrdeutigkeitskandidaten, den Normtext vorläufig als Zusatz liest', () => {
    const text = '§ 5 Abs. 1, 2 BGB';
    const verweis = analysiereVerweistext(text, undefined, bezeichnungen, bgb.normgeber);
    expect(verweis.ambiguitaeten).toMatchObject([
      { index: 1, vorherigerIndex: 0, art: 'absatz', wert: '2' },
    ]);
    const normangaben = analysiereNormtext(text, bgb, bezeichnungen);
    expect(normangaben).toMatchObject([
      { normbezeichnung: '§ 5', normzahlbereiche: [{ start: 2, ende: 3 }] },
    ]);
    expect(text.slice(0, normangaben[0]?.normangabeEnde)).toBe('§ 5 Abs. 1, 2');
  });
});

it.each(['§ 5 Abs. 1, 2 BGB', '§ 5 Alternative 1, 2 BGB', '§ 5 Nr. 1, 2 BGB'])(
  'hält die nicht auflösbare Normgrenze von %s für die Diagnose fest',
  (text) => {
    const [anker] = analysiereNormtext(text, bgb, bezeichnungen);
    expect(
      anker?.nichtAufloesbareNormgrenzen?.map(({ start, ende }) => text.slice(start, ende)),
    ).toEqual(['2']);
  },
);

it.each(['§§ 5 Abs. 1, 2 BGB', 'Artt. 5 Abs. 1, 2 BGB'])(
  'liest in %s das letzte Komma-Element zwingend als weitere Norm',
  (text) => {
    const normangaben = analysiereNormtext(text, bgb, bezeichnungen);
    expect(
      normangaben.map(({ normzahlbereiche }) =>
        normzahlbereiche.map(({ start, ende }) => text.slice(start, ende)).join(' '),
      ),
    ).toEqual(['5', '2']);
    expect(normangaben.flatMap((angabe) => angabe.nichtAufloesbareNormgrenzen ?? [])).toEqual([]);
  },
);

describe('Folgeangaben im Normtext', () => {
  const hgb = { kurztitel: 'HGB', normgeber: 'de-bund' };
  const bestand = bereiteGesetzesbezeichnungenVor([bgb, hgb]);
  const ziele = (text: string) =>
    analysiereNormtext(text, hgb, bestand).map((angabe) => [
      angabe.normbezeichnung,
      angabe.normzahlbereiche.map(({ start, ende }) => text.slice(start, ende)).join(' '),
      angabe.gesetzesauswahl?.referenz,
    ]);

  it.each([
    ['§§ 5 ff. BGB', [['§ 5', '5', bgb]]],
    ['§ 5 ff. BGB', [['§ 5', '5', bgb]]],
    ['§§ 5 f. BGB', [['§ 5', '5', bgb]]],
    ['§ 5ff BGB', [['§ 5', '5', bgb]]],
    ['§ 5 ff BGB', [['§ 5', '5', bgb]]],
    [
      '§§ 1 bis 3 und 5a ff. BGB',
      [
        ['§ 1', '1', bgb],
        ['§ 3', '3', bgb],
        ['§ 5a', '5a', bgb],
      ],
    ],
  ] as const)('ordnet %s trotz Folgeangabe dem genannten Gesetz zu', (text, erwartet) => {
    expect(ziele(text)).toEqual(erwartet);
  });

  it('liest die Folgeangabe ohne Gesetzesangabe als Eigenverweis bis zum Kettenende', () => {
    const text = 'nach den §§ 5 ff. und 9 f. gilt';
    const normangaben = analysiereNormtext(text, hgb, bestand);
    expect(ziele(text)).toEqual([
      ['§ 5', '5', undefined],
      ['§ 9', '9', undefined],
    ]);
    expect(text.slice(0, normangaben.at(-1)?.normangabeEnde)).toBe('nach den §§ 5 ff. und 9 f.');
  });
});
