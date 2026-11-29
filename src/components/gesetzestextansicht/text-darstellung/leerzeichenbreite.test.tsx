// Geschützte Leerzeichen behalten ihre Zeichenpositionen, Abstände und Umbruchgruppen.
import { expect, expectTypeOf, it } from 'vitest';
import { renderToStaticMarkup } from 'react-dom/server';
import { geschuetzterBlatttext } from './darstellungstext';
import {
  mitUmbruchschutz,
  mitFixierterLeerzeichenbreite,
  type GeschuetzterDarstellungstext,
} from './text-darstellung.index';

it.each([
  ['A  B\tC', 'A  B\tC'],
  ['A  B\tC § 9999 Abs. 1', 'A  B\tC §\u00a09999 Abs.\u00a01'],
])('erhält Zeichen und Abstandsboxen bei unterstrichenem Text: %s', (original, erwartet) => {
  const doc = new DOMParser().parseFromString(
    '<html><body>' +
      renderToStaticMarkup(
        <>
          {mitFixierterLeerzeichenbreite(geschuetzterBlatttext(original), {
            textDecoration: 'underline',
          })}
        </>,
      ) +
      '</body></html>',
    'text/html',
  );
  expect(doc.body.textContent).toBe(erwartet);
  expect(doc.body.textContent!.length).toBe(original.length);
  const abstaende = [...doc.querySelectorAll('span')].filter((el) =>
    /white-space-collapse:preserve(?:;|$)/.test(el.getAttribute('style') ?? ''),
  );
  expect(abstaende.map((el) => el.textContent)).toEqual(['  ', '\t']);
});

it('hält § und Nummer trotz eigener Leerzeichenbox zusammen', () => {
  const doc = new DOMParser().parseFromString(
    '<html><body>' +
      renderToStaticMarkup(
        <>{mitFixierterLeerzeichenbreite(geschuetzterBlatttext('§\u00a01 Abs.\u00a0II'))}</>,
      ) +
      '</body></html>',
    'text/html',
  );
  const gruppen = [...doc.querySelectorAll('span')].filter((el) =>
    el.getAttribute('style')?.includes('white-space:nowrap'),
  );
  expect(gruppen.map((el) => el.textContent)).toEqual(['§\u00a01', 'Abs.\u00a0II']);
  expect(doc.body.textContent).toBe('§\u00a01 Abs.\u00a0II');
});
it('bindet bei einem alleinstehenden geschützten Leerzeichen keine ganze Textpassage zusammen', () => {
  const text = 'Freier Text \u00a0 Weiterer Text';
  const doc = new DOMParser().parseFromString(
    '<html><body>' +
      renderToStaticMarkup(<>{mitFixierterLeerzeichenbreite(geschuetzterBlatttext(text))}</>) +
      '</body></html>',
    'text/html',
  );
  expect(doc.body.textContent).toBe(text);
  expect(
    [...doc.querySelectorAll('span')].some((el) =>
      el.getAttribute('style')?.includes('white-space:nowrap'),
    ),
  ).toBe(false);
});

it('verlangt an den öffentlichen Renderereingängen den exportierten geschützten Typ', () => {
  expectTypeOf(mitFixierterLeerzeichenbreite)
    .parameter(0)
    .toEqualTypeOf<GeschuetzterDarstellungstext>();
  expectTypeOf(mitUmbruchschutz).parameter(0).toEqualTypeOf<GeschuetzterDarstellungstext>();
  expectTypeOf<
    Parameters<Parameters<typeof mitUmbruchschutz>[1]>[0]
  >().toEqualTypeOf<GeschuetzterDarstellungstext>();

  const ausgetauscht = { ...geschuetzterBlatttext('§ 1'), text: '§ 2' };
  expectTypeOf<string>().not.toMatchTypeOf<Parameters<typeof mitFixierterLeerzeichenbreite>[0]>();
  expectTypeOf(ausgetauscht).not.toMatchTypeOf<
    Parameters<typeof mitFixierterLeerzeichenbreite>[0]
  >();
  expectTypeOf<string>().not.toMatchTypeOf<Parameters<typeof mitUmbruchschutz>[0]>();
  expectTypeOf(ausgetauscht).not.toMatchTypeOf<Parameters<typeof mitUmbruchschutz>[0]>();
});
