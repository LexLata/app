// Prüft die Schreibweisen der Normpräfixe und die Erkennungsgrenzen der Verbraucher.
import { describe, expect, it } from 'vitest';
import { familieVonText, kanonischesPraefix, normPraefixQuelle } from './normPraefixe';

describe('Normpräfixe', () => {
  it.each([
    [
      'canon',
      ['can.', 'canon', 'c.', 'Kan.', 'Kanon', 'cann.', 'canons', 'canones', 'cc.', 'Kanones'],
      'Can.',
    ],
    ['paragraph', ['§', '§§'], '§'],
    ['artikel', ['Art.', 'Art', 'Artikel', 'Artt', 'Artikels', 'Artikeln'], 'Art.'],
  ] as const)('ordnet alle Schreibweisen der Familie %s zu', (familie, texte, kanonisch) => {
    for (const text of texte) {
      expect(familieVonText(`  ${text.toUpperCase()}\t`)).toBe(familie);
      expect(kanonischesPraefix(familie)).toBe(kanonisch);
    }
  });
  it.each(['can', 'c', 'cc', '', 'Anlage', 'can. 8', 'Art .'])('weist %j zurück', (text) => {
    expect(familieVonText(text)).toBeUndefined();
  });
  it('erhält die Erkennungsgrenzen der Verbraucher', () => {
    const aufloesung = new RegExp(`^${normPraefixQuelle('aufloesung')}$`, 'i');
    expect(aufloesung.test('Can.')).toBe(true);
    const plural = new RegExp(`^${normPraefixQuelle('zitat', 'canon', true)}$`, 'i');
    expect(plural.test('cann.')).toBe(true);
    expect(plural.test('canon')).toBe(false);
    expect(aufloesung.test('§§')).toBe(false);
    expect(aufloesung.test('Artikeln')).toBe(false);
    const verweis = new RegExp(`^${normPraefixQuelle('zitat', 'artikel')}$`, 'i');
    expect(verweis.test('Artikeln')).toBe(true);
    expect(verweis.test('Art.')).toBe(true);
    expect(verweis.test('Art')).toBe(true);
    expect(new RegExp(`^${normPraefixQuelle('abstand')}$`, 'i').test('§§')).toBe(true);
  });
});
