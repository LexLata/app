// oeffnenAnzeige.test.ts
// Vergleich der Anzeigezeitpunkte über Gesetzesreferenzen.
import { expect, it } from 'vitest';
import { gesetzesreferenzSchluessel } from '@/lib/domain/gesetz/gesetzesreferenz';
import { vergleicheNachAnzeige } from './oeffnenAnzeige';
const a = { referenz: gesetzesreferenzSchluessel({ normgeber: 'de-bund', kurztitel: 'A' }) };
const b = { referenz: gesetzesreferenzSchluessel({ normgeber: 'de-bund', kurztitel: 'B' }) };
it('ordnet jüngere vor ältere und angezeigte vor nie angezeigte Gesetze', () => {
  const zeitpunkte = new Map([
    [a.referenz, 1],
    [b.referenz, 2],
  ]);
  expect(vergleicheNachAnzeige(zeitpunkte)(a, b)).toBeGreaterThan(0);
  expect(vergleicheNachAnzeige(new Map([[a.referenz, 1]]))(a, b)).toBeLessThan(0);
  expect(vergleicheNachAnzeige(new Map([[a.referenz, 1]]))(b, a)).toBeGreaterThan(0);
});
it('gibt bei gleichen oder fehlenden Zeitpunkten Gleichstand zurück', () => {
  expect(vergleicheNachAnzeige()(b, a)).toBe(0);
  expect(
    vergleicheNachAnzeige(
      new Map([
        [a.referenz, 1],
        [b.referenz, 1],
      ]),
    )(b, a),
  ).toBe(0);
});
