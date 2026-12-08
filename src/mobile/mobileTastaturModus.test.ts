import { expect, it } from 'vitest';
import { wirksamerTastaturModus, verwendetLexLataTastatur } from './mobileTastaturModus';

it.each([
  ['handy', 'normeingaben'],
  ['tablet', 'system'],
  [null, 'system'],
] as const)('wählt bei %s den Standard %s ohne gespeicherte Wahl', (klasse, standard) => {
  expect(wirksamerTastaturModus(null, klasse)).toBe(standard);
});

it.each(['system', 'normeingaben', 'lexlata'] as const)(
  'bevorzugt die gespeicherte Wahl %s',
  (modus) => {
    for (const klasse of ['handy', 'tablet', null] as const) {
      expect(wirksamerTastaturModus(modus, klasse)).toBe(modus);
    }
  },
);

it.each([
  ['system', []],
  ['normeingaben', ['oeffnen', 'verweis']],
  ['lexlata', ['oeffnen', 'verweis', 'kommentar', 'volltextsuche']],
] as const)(
  'legt für %s fest, welche Eingabearten die LexLata-Tastatur nutzen',
  (modus, erwartet) => {
    const eingabearten = ['oeffnen', 'verweis', 'kommentar', 'volltextsuche', 'sonstige'] as const;
    expect(eingabearten.filter((art) => verwendetLexLataTastatur(modus, art))).toEqual(erwartet);
  },
);
