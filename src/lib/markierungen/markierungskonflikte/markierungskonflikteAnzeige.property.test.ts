// markierungskonflikteAnzeige.property.test.ts
//
// Property-basierter Test (fast-check): gespeicherte Darstellungsfelder und
// Identität eines Konflikteintrags überstehen die XML-Maskierung.

import { bereichPfad } from '@/test/gesetz/textpfadFabrik';
import { markierungsEintrag } from '@/test/markierungen/markierungsFabriken';
import { normAusgangsstelle } from '@/test/markierungen/ausgangsstelleFabrik';
import { expect, it } from 'vitest';
import fc from 'fast-check';
import type { MarkierungsEintrag } from '@/lib/markierungen/intern/markierungstypen/markierungstypen.index';
import {
  bestimmeMarkierungsangaben,
  identitaetsSchluessel,
} from '@/lib/markierungen/intern/markierungskonfliktpruefung/markierungskonfliktpruefung.index';
import { erstelleGespeicherteGesetzKonflikte } from '@/lib/markierungen/intern/markierungs-xml/markierungs-xml.index';

it('gespeicherte Darstellungsfelder und Identität überstehen XML-Maskierung unabhängig von Live-Daten', () => {
  const text = fc
    .array(fc.constantFrom('a', '1', '|', '&', '<', '>', '"', "'", '§'), {
      minLength: 1,
      maxLength: 30,
    })
    .map((zeichen) => zeichen.join(''));
  fc.assert(
    fc.property(
      text,
      text,
      fc.constantFrom('unterstreichung', 'hervorhebung', 'kommentar', 'verweismarkierung'),
      (bezeichnung, identitaet, typ) => {
        const original: MarkierungsEintrag = markierungsEintrag({
          typ,
          ausgangsstelle: normAusgangsstelle(['§', bezeichnung].filter(Boolean).join(' ')),

          ...(typ === 'kommentar'
            ? { kommentarText: identitaet }
            : typ === 'verweismarkierung'
              ? { verweisinhalt: { verweistext: identitaet, verweisziele: [] } }
              : {
                  bezug: {
                    typ: 'bezugstext' as const,
                    textstelle: {
                      pfad: bereichPfad('nichtamtlicherTitel' as const),
                      zeichenbereichStart: 1,
                      zeichenbereichEnde: 4,
                    },
                    bezugstext: '',
                  },
                }),
        }) as MarkierungsEintrag;
        const gespeichert = erstelleGespeicherteGesetzKonflikte({
          gesetz: { kurztitel: 'Gleich', normgeber: 'de-bund' },
          eintraege: [
            {
              eigenerKonflikt: 'bezugstextFehltOderUnpassend',
              zielKonflikte: [
                {
                  gesetz: { kurztitel: 'Gleich', normgeber: 'de-bw' },
                  typ: 'zielNormUnpassend',
                  bezeichnungen: [{ bezeichnung: identitaet, befund: 'unpassend' }],
                },
              ],
              ...bestimmeMarkierungsangaben(original),
            },
          ],
        });
        expect(gespeichert.eintraege).toEqual([
          {
            ausgangsstelle: normAusgangsstelle(
              [['§'].at(-1), bezeichnung].filter(Boolean).join(' '),
            ),

            markierungstyp: typ,
            bereich: original.bezug.textstelle?.pfad.bereich,
            eigenerKonflikt: 'bezugstextFehltOderUnpassend',
            zielKonflikte: [
              {
                gesetz: { kurztitel: 'Gleich', normgeber: 'de-bw' },
                typ: 'zielNormUnpassend',
                bezeichnungen: [{ bezeichnung: identitaet, befund: 'unpassend' }],
              },
            ],
            ...(typ === 'kommentar'
              ? { kommentarText: identitaet }
              : typ === 'verweismarkierung'
                ? { verweistext: identitaet }
                : { textstelle: original.bezug.textstelle, bezugstext: '' }),
            schluessel: identitaetsSchluessel(original),
          },
        ]);
      },
    ),
  );
});
