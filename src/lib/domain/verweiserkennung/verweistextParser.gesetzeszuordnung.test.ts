import { describe, it, expect } from 'vitest';
import { analysiereVerweistext } from './verweiserkennung.index';

describe('Gesetzeszuordnung beim Parse', () => {
  it.each([
    ['434, 90 ZVG', ['434', '90'], ['ZVG', 'ZVG']],
    ['1 Abs 1 GG, 3, 5', ['1', '3', '5'], ['GG', undefined, undefined]],
    ['§ 3, § 4 ZPO', ['3', '4'], [undefined, 'ZPO']],
    ['Art. 229 § 2 EGBGB', ['229', '229 2'], ['EGBGB', 'EGBGB']],
    ['Art. 229 6 Var. 1 EGBGB', ['229 6'], ['EGBGB']],
    ['§ 280 Abs. 1 BGB analog', ['280'], ['BGB']],
    ['GG, 1', ['', '1'], ['GG', undefined]],
    ['§ 3 BGB; § 4', ['3', '4'], ['BGB', undefined]],
    ['3; GG', ['3', ''], [undefined, 'GG']],
    ['GG, StGB', ['', ''], ['GG', 'StGB']],
  ])('%s', (text, normzahlen, gesetze) => {
    const { abschnitte } = analysiereVerweistext(text);
    expect(abschnitte.map((abschnitt) => abschnitt.normzahlRoh)).toEqual(normzahlen);
    expect(abschnitte.map((abschnitt) => abschnitt.gesetzRoh)).toEqual(gesetze);
    for (const [index, abschnitt] of abschnitte.entries()) {
      expect(Object.hasOwn(abschnitt, 'gesetzRoh')).toBe(gesetze[index] !== undefined);
      expect(abschnitt.ohneZiel && abschnitt.ganzesGesetz).toBeFalsy();
      expect(abschnitt.textStart).toBe(index === 0 ? 0 : abschnitte[index - 1]!.textEnde);
    }
    expect(abschnitte.at(-1)?.textEnde).toBe(text.length);
  });

  it('ordnet reinen Zusatzangaben ohne Ziel keinen Kurztitel zu', () => {
    const { abschnitte } = analysiereVerweistext('Abs. 3 GG');
    expect(abschnitte).toHaveLength(2);
    expect(abschnitte[0]).toMatchObject({ ohneZiel: true });
    expect(Object.hasOwn(abschnitte[0]!, 'gesetzRoh')).toBe(false);
    expect(abschnitte[1]).toMatchObject({ gesetzRoh: 'GG', ganzesGesetz: true });
  });
});
