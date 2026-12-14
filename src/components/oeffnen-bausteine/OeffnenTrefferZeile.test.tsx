// Prüft die sichtbaren Bezeichnungen der Treffer- und Importangebotszeilen.
import { renderToStaticMarkup } from 'react-dom/server';
import { expect, expectTypeOf, it, vi } from 'vitest';
import type { TrefferZeileProps } from './OeffnenTrefferZeile';
import { TrefferZeile } from './OeffnenTrefferZeile';
import type { ComponentProps } from 'react';
let plattform: 'macos' | 'windows' = 'windows';
vi.mock('@/lib/plattform/tauriHelpers', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/lib/plattform/tauriHelpers')>()),
  plattformFallsBekannt: () => plattform,
}));

const text = (html: string) =>
  new DOMParser()
    .parseFromString(html, 'text/html')
    .documentElement.textContent?.replace(/\s+/g, ' ') ?? '';

it('zeigt Importangebote nie mit Normnummer', () => {
  const html = renderToStaticMarkup(
    <TrefferZeile
      idx={0}
      treffer={{
        art: 'index',
        quelle: 'de-bund',
        eintrag: { kurztitel: 'GG', langtitel: 'Grundgesetz', abrufkennung: 'gg' },
      }}
      markiert={false}
      artikelNummer="229"
      onClick={() => {}}
      onMausBewegung={() => {}}
    />,
  );
  expect(text(html)).toContain('Grundgesetz');
  expect(text(html)).toContain('↓ gesetze-im-internet.de');
  expect(text(html)).not.toMatch(/§|Art\.|229/);
});

it('zeigt bei installierten Treffern die aufgelöste Norm mit Artikelkontext', () => {
  const html = renderToStaticMarkup(
    <TrefferZeile
      idx={0}
      treffer={{
        art: 'installiert',
        gesetzesreferenz: { kurztitel: 'EGBGB', normgeber: 'de-bund' },
        langtitel: 'Einführungsgesetz',
      }}
      markiert={false}
      zielnorm="§ 3"
      artikelNummer="229"
      onClick={() => {}}
      onMausBewegung={() => {}}
    />,
  );
  expect(text(html)).toContain('Art. 229');
  expect(text(html)).toContain('§ 3');
});

it.each([
  ['32016R0679', 'eur-lex.europa.eu'],
  ['EMRK_europarat.xml', 'mitgeliefert'],
])('zeigt für das Europa-Angebot %s die Quelle %s', (link, quelle) => {
  const html = renderToStaticMarkup(
    <TrefferZeile
      idx={0}
      treffer={{
        art: 'index',
        quelle: 'eu',
        eintrag: { kurztitel: 'G', langtitel: '', abrufkennung: link },
      }}
      markiert={false}
      onClick={() => {}}
      onMausBewegung={() => {}}
    />,
  );
  expect(html).toContain(`↓ ${quelle}`);
});

it('zeigt die gefundene Alternative statt des Kurztitels', () => {
  const html = renderToStaticMarkup(
    <TrefferZeile
      idx={0}
      treffer={{
        art: 'index',
        quelle: 'eu',
        eintrag: { kurztitel: 'AI Act', langtitel: '', abrufkennung: '32024R1689' },
        gefundenUeber: '2. Digital Services Act',
      }}
      markiert={false}
      onClick={() => {}}
      onMausBewegung={() => {}}
    />,
  );
  expect(text(html)).toContain('2. Digital Services Act');
  expect(text(html)).not.toContain('Art.');
  expect(html).not.toContain('AI Act');
});

it('behält den Komponentenvertrag am öffentlichen Einstieg', () => {
  expectTypeOf<ComponentProps<typeof TrefferZeile>>().toEqualTypeOf<TrefferZeileProps>();
});

it.each([
  ['hinweis', 'wird gerade an anderer Stelle gespeichert', 'var(--text-sekundaer)'],
  ['fehler', 'Keine Verbindung zu gesetze-im-internet.de möglich.', 'var(--akzent-warnung)'],
] as const)('zeigt %s als zweite Zeile unter dem Treffer', (art, meldung, farbe) => {
  const html = renderToStaticMarkup(
    <TrefferZeile
      idx={0}
      treffer={{
        art: 'index',
        quelle: 'de-bund',
        eintrag: { kurztitel: 'GG', langtitel: 'Grundgesetz', abrufkennung: 'gg' },
      }}
      markiert={false}
      {...{ [art]: meldung }}
      onClick={() => {}}
    />,
  );
  const dokument = new DOMParser().parseFromString(html, 'text/html');
  const zeile = [...dokument.querySelectorAll('div')].find((d) => d.textContent === meldung);
  expect(zeile?.getAttribute('style')).toContain(`color:${farbe}`);
  expect(text(html).indexOf(meldung)).toBeGreaterThan(text(html).indexOf('Grundgesetz'));
});

it.each([
  ['macos', '⌘\u202fB', '⌃\u202fB'],
  ['windows', 'Windows-Taste+B', 'Strg+B'],
] as const)('unterscheidet Meta und Control im Treffer auf %s', (system, meta, ctrl) => {
  plattform = system;
  for (const [hatMeta, erwartet] of [
    [true, meta],
    [false, ctrl],
  ] as const) {
    const html = renderToStaticMarkup(
      <TrefferZeile
        idx={0}
        treffer={{
          art: 'installiert',
          gesetzesreferenz: { kurztitel: 'BGB', normgeber: 'de-bund' },
          langtitel: 'Bürgerliches Gesetzbuch',
        }}
        markiert={false}
        kurzbefehl={{ taste: 'b', meta: hatMeta, ctrl: !hatMeta, alt: false, shift: false }}
        onClick={() => {}}
      />,
    );
    expect(
      new DOMParser().parseFromString(html, 'text/html').querySelector('kbd')?.textContent,
    ).toBe(erwartet);
  }
});
