// Eingabegrenzen der LexLata-Tastatur bei zusammengesetzten Unicode-Zeichen.
import { expect, it, vi } from 'vitest';
import { tastaturTextBearbeiten } from './tastaturTextBearbeiten';

it.each(['e\u0301', '👩‍👩‍👧‍👦', '🇪🇺', '👍🏽'])(
  'löscht das ganze Graphem %s auch bei einem Offset innerhalb des Zeichens',
  (graphem) => {
    const text = `a${graphem}b`;
    const loeschung = { von: 1, bis: 1 + graphem.length, einfuegen: '' };
    expect(tastaturTextBearbeiten(text, 1 + graphem.length, 1 + graphem.length, null)).toEqual(
      loeschung,
    );
    expect(tastaturTextBearbeiten(text, 2, 2, null)).toEqual(loeschung);
  },
);

it('ersetzt eine mehrzeilige Auswahl und lässt Backspace am Textanfang aus', () => {
  expect(tastaturTextBearbeiten('eins\nzwei', 2, 7, '§')).toEqual({
    von: 2,
    bis: 7,
    einfuegen: '§',
  });
  expect(tastaturTextBearbeiten('eins', 0, 0, null)).toBeNull();
});

it('behält beim Einfügen innerhalb eines Graphems das berührte Zeichen vollständig', () => {
  expect(tastaturTextBearbeiten('ae\u0301b', 2, 2, '§')).toEqual({
    von: 3,
    bis: 3,
    einfuegen: '§',
  });
});

it('lässt sich ohne Segmenter laden und bietet keine eigene Textbearbeitung an', async () => {
  const segmenter = Object.getOwnPropertyDescriptor(Intl, 'Segmenter');
  Object.defineProperty(Intl, 'Segmenter', { configurable: true, value: undefined });
  try {
    vi.resetModules();
    const tastatur = await import('./tastaturTextBearbeiten');
    expect(tastatur.kannGraphemeBearbeiten()).toBe(false);
    expect(tastatur.tastaturTextBearbeiten('Text', 1, 1, null)).toBeNull();
  } finally {
    if (segmenter) Object.defineProperty(Intl, 'Segmenter', segmenter);
  }
});
