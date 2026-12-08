// @vitest-environment jsdom
// LokalerFarbbereich.test.tsx
// Lokaler Theme-Bereich: eigene Datenattribute, Systemwechsel, keine globale Wirkung;
// design-tokens.css hängt jede Farbdefinition an [data-farbbereich], auch <html> trägt es.
import { readFileSync } from 'node:fs';
import { act } from 'react';
import { assert, beforeEach, expect, it, vi } from 'vitest';
import { domTestWurzel } from '@/test/plattform/domTestWurzel';
import { LokalerFarbbereich } from './LokalerFarbbereich';

const dom = domTestWurzel();
let systemDunkel = false;
const beobachter = new Set<() => void>();

beforeEach(() => {
  systemDunkel = false;
  beobachter.clear();
  vi.stubGlobal('matchMedia', () => ({
    get matches() {
      return systemDunkel;
    },
    addEventListener: (_: string, melden: () => void) => beobachter.add(melden),
    removeEventListener: (_: string, melden: () => void) => beobachter.delete(melden),
  }));
  document.documentElement.setAttribute('data-farbschema', 'hell');
  document.documentElement.setAttribute('data-app-akzent', 'blau');
});

function bereich() {
  const element = dom.host.querySelector<HTMLElement>('[data-farbbereich]');
  assert(element);
  return element;
}

it('setzt Farbschema und Farbwahlen nur im Teilbaum und folgt dem System im Modus System', async () => {
  const rendere = (farbschema: 'system' | 'hell' | 'dunkel') =>
    act(async () =>
      dom.root.render(
        <LokalerFarbbereich
          farbschema={farbschema}
          appAkzentfarbe="rot"
          gesetzestextAkzentfarbe="gruen"
          markierungsfarbe="gelb"
        >
          <span>Inhalt</span>
        </LokalerFarbbereich>,
      ),
    );
  await rendere('dunkel');
  expect(bereich().dataset).toMatchObject({
    farbschema: 'dunkel',
    appAkzent: 'rot',
    gesetzestextAkzent: 'gruen',
    markierungsfarbe: 'gelb',
  });
  expect(bereich().style.display).toBe('contents');
  expect(bereich().textContent).toBe('Inhalt');

  await rendere('system');
  expect(bereich().dataset.farbschema).toBe('hell');
  systemDunkel = true;
  await act(async () => beobachter.forEach((melden) => melden()));
  expect(bereich().dataset.farbschema).toBe('dunkel');

  await rendere('hell');
  expect(bereich().dataset.farbschema).toBe('hell');
  // Global bleiben die bestätigten Werte.
  expect(document.documentElement.dataset).toMatchObject({
    farbschema: 'hell',
    appAkzent: 'blau',
  });
});

it('hängt die Farbdefinitionen an [data-farbbereich], das <html> als äußerer Bereich trägt', () => {
  const css = readFileSync('src/design-tokens.css', 'utf8').replace(/\/\*[\s\S]*?\*\//g, '');
  expect(css).not.toContain(':root');
  expect(css.match(/^\s*\[data-farbbereich\](\[[^\]]*\])? \{$/gm)?.length).toBeGreaterThan(30);
  const html = new DOMParser().parseFromString(readFileSync('index.html', 'utf8'), 'text/html');
  expect(html.documentElement.hasAttribute('data-farbbereich')).toBe(true);
});
