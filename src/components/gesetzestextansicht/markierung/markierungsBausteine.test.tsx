// markierungsBausteine.test.tsx
// Geschützte Zitatteile müssen im DOM zusammenbleiben; Zeichen und Klickbereiche bleiben erhalten.
import { verweisziel } from '@/test/markierungen/verweiszielFabrik';
import { expect, expectTypeOf, it } from 'vitest';
import { renderToStaticMarkup } from 'react-dom/server';
import { GetaggterVerweisText, VerweisAnzeige } from './markierung.index';
import {
  geschuetzterVerweistext,
  type GeschuetzterDarstellungstext,
} from '@/components/gesetzestextansicht/text-darstellung/text-darstellung.index';

it('schützt den Verweistext auch wenn der Klickbereich hinter dem § beginnt', () => {
  const doc = new DOMParser().parseFromString(
    '<html><body>' +
      renderToStaticMarkup(
        <VerweisAnzeige
          verweisinhalt={{
            verweistext: '§ 1',
            verweisziele: [
              verweisziel({
                typ: 'zielnormOhneElementstand',
                bezeichnung: '§ 1',
                verweistextZeichenbereich: [1, 3],
              }),
            ],
          }}
        />,
      ) +
      '</body></html>',
    'text/html',
  );
  expect(doc.body.textContent).toBe(' §\u00a01');
  const gruppe = [...doc.querySelectorAll('span')].find((el) =>
    el.getAttribute('style')?.includes('white-space:nowrap'),
  );
  expect(gruppe?.textContent).toBe('§\u00a01');
});

it('lässt einen Verweistext-Anhang innerhalb einer Basistext-Schutzgruppe zwischen seinen eigenen Gruppen umbrechen', () => {
  const doc = new DOMParser().parseFromString(
    renderToStaticMarkup(
      <span style={{ whiteSpace: 'nowrap' }}>
        <VerweisAnzeige
          verweisinhalt={{
            verweistext: 'Art. 1 Abs. 2 GG',
            verweisziele: [
              verweisziel({
                typ: 'zielnormOhneElementstand',
                bezeichnung: 'Art. 1',
                verweistextZeichenbereich: [0, 16],
              }),
            ],
          }}
        />
      </span>,
    ),
    'text/html',
  );
  expect(doc.querySelector('[data-anzeigeanhang]')?.getAttribute('style')).toContain(
    'white-space:pre-wrap',
  );
  const gruppen = [...doc.querySelector('[data-anzeigeanhang]')!.querySelectorAll('span')].filter(
    (el) => el.getAttribute('style')?.includes('white-space:nowrap'),
  );
  expect(gruppen.map((el) => el.textContent)).toEqual(['Art.\u00a01', 'Abs.\u00a02']);
  expect(doc.querySelector('[data-anzeigeanhang]')?.textContent).toBe(
    ' Art.\u00a01 Abs.\u00a02 GG',
  );
});

it('verlangt für getaggte Verweise einen geschützten Text', () => {
  type Verweistext = Parameters<typeof GetaggterVerweisText>[0]['text'];
  expectTypeOf<Verweistext>().toEqualTypeOf<GeschuetzterDarstellungstext>();
  expectTypeOf<string>().not.toMatchTypeOf<Verweistext>();
  const ausgetauscht = { ...geschuetzterVerweistext('§ 1'), text: '§ 2' };
  expectTypeOf(ausgetauscht).not.toMatchTypeOf<Verweistext>();
});

it('schützt römische Zitatkurzformen am vollständigen Original vor den Zielgrenzen', () => {
  const verweisinhalt = {
    verweistext: '😀 § 9999 I 2 Abs. 1',
    verweisziele: [
      verweisziel({
        typ: 'zielnormOhneElementstand',
        bezeichnung: '§ 9999',
        verweistextZeichenbereich: [0, 11] as [number, number],
      }),
      verweisziel({
        typ: 'zielnormOhneElementstand',
        bezeichnung: '§ 9999',
        verweistextZeichenbereich: [11, 20] as [number, number],
      }),
    ],
  };
  const original = structuredClone(verweisinhalt);
  const doc = new DOMParser().parseFromString(
    '<html><body>' +
      renderToStaticMarkup(<VerweisAnzeige verweisinhalt={verweisinhalt} />) +
      '</body></html>',
    'text/html',
  );
  expect(doc.body.textContent).toBe(' 😀 §\u00a09999 I\u00a02 Abs.\u00a01');
  const gruppen = [...doc.querySelectorAll('span')].filter((el) =>
    el.getAttribute('style')?.includes('white-space:nowrap'),
  );
  expect(gruppen.map((el) => el.textContent)).toEqual(['§\u00a09999', 'I\u00a02', 'Abs.\u00a01']);
  expect(verweisinhalt).toEqual(original);
});
