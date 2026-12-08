// @vitest-environment jsdom
// Suchmoduswahl, Aktionsbeschriftung und Kanten des horizontalen Scrollbereichs.
import { act } from 'react';
import { afterEach, assert, expect, it, vi } from 'vitest';
import { UiGroesseContext } from '@/hooks/einstellungen/useUiGroesse';
import { domTestWurzel } from '@/test/plattform/domTestWurzel';
import { SuchmodusLeiste } from './suchanzeige.index';

const { plattform } = vi.hoisted(() => ({ plattform: vi.fn() }));
vi.mock(import('@/lib/plattform/tauriHelpers'), async (original) => ({
  ...(await original()),
  plattformFallsBekannt: plattform,
}));

const dom = domTestWurzel();
afterEach(() => vi.unstubAllGlobals());

it.each([
  ['macos', 'desktop', '⌘ O', '⌘ F'],
  ['windows', 'desktop', 'Strg+O', 'Strg+F'],
  ['linux', 'desktop', 'Strg+O', 'Strg+F'],
  ['ios', 'mobile', '', ''],
] as const)(
  'zeigt und bedient Suchmodus und Suchbereich auf %s',
  async (system, plattformart, o, f) => {
    plattform.mockReturnValue(system);
    const moduswechsel = vi.fn();
    const bereichswechsel = vi.fn();
    const anzeigen = (aktiv: 'oeffnen' | 'volltext', naechster?: 'alle' | 'gesetz') =>
      act(async () =>
        dom.root.render(
          <UiGroesseContext.Provider value={{ faktor: 1, plattformart }}>
            <SuchmodusLeiste
              aktiv={aktiv}
              onModusWechseln={moduswechsel}
              suchbereich={naechster && { naechster, kurztitel: 'BGB', wechseln: bereichswechsel }}
            />
          </UiGroesseContext.Provider>,
        ),
      );
    const knoepfe = () => [...dom.host.querySelectorAll('button')];
    const klicke = async (position: number) => {
      const knopf = knoepfe()[position];
      assert(knopf);
      await act(async () => knopf.click());
    };
    await anzeigen('oeffnen', 'alle');
    expect(knoepfe().map((knopf) => knopf.textContent)).toEqual([
      `Norm öffnen${o}`,
      `Volltextsuche${f}`,
    ]);
    expect(knoepfe().map((knopf) => knopf.getAttribute('aria-pressed'))).toEqual(['true', 'false']);
    if (plattformart === 'mobile')
      expect(knoepfe().map((knopf) => knopf.style.minHeight)).toEqual(['44px', '44px']);
    await klicke(0);
    expect(moduswechsel).not.toHaveBeenCalled();
    await klicke(1);
    expect(moduswechsel).toHaveBeenCalledExactlyOnceWith('volltext');
    await anzeigen('volltext');
    expect(knoepfe().map((knopf) => knopf.getAttribute('aria-pressed'))).toEqual(['false', 'true']);
    await anzeigen('volltext', 'alle');
    expect(knoepfe()[2]?.textContent).toBe('Alle Gesetze');
    expect(knoepfe()[2]?.getAttribute('aria-pressed')).toBeNull();
    await klicke(2);
    await anzeigen('volltext', 'gesetz');
    expect(knoepfe()[2]?.textContent).toBe('Nur BGB');
    await klicke(2);
    expect(bereichswechsel).toHaveBeenCalledTimes(2);
    expect(moduswechsel).toHaveBeenCalledTimes(1);
  },
);

it('aktualisiert sichtbare Scrollkanten nach Scrollen, Größe und zusätzlichem Knopf', async () => {
  plattform.mockReturnValue('macos');
  let groesseGeaendert!: () => void;
  vi.stubGlobal(
    'ResizeObserver',
    class {
      constructor(aktualisieren: () => void) {
        groesseGeaendert = aktualisieren;
      }
      disconnect() {}
      observe() {}
    },
  );
  const anzeigen = (mitAktion: boolean) =>
    act(async () =>
      dom.root.render(
        <SuchmodusLeiste
          aktiv="volltext"
          onModusWechseln={vi.fn()}
          suchbereich={
            mitAktion ? { naechster: 'alle', kurztitel: 'BGB', wechseln: vi.fn() } : undefined
          }
        />,
      ),
    );
  await anzeigen(false);
  const viewport = dom.host.querySelector<HTMLElement>('[role="group"]');
  assert(viewport);
  let breite = 200;
  Object.defineProperties(viewport, {
    clientWidth: { get: () => breite },
    scrollWidth: { get: () => viewport.children.length * 100 },
  });
  const fades = () => [...dom.host.querySelectorAll<HTMLElement>('[data-scroll-fade]')];
  const kanten = () => fades().map((fade) => fade.style.opacity);
  const scrollen = (position: number) =>
    act(async () => {
      viewport.scrollLeft = position;
      viewport.dispatchEvent(new Event('scroll'));
    });
  await act(async () => groesseGeaendert());
  expect(kanten()).toEqual(['0', '0']);
  await anzeigen(true);
  await vi.waitFor(() => expect(kanten()).toEqual(['0', '1']));
  await scrollen(50);
  expect(kanten()).toEqual(['1', '1']);
  await scrollen(100);
  expect(kanten()).toEqual(['1', '0']);
  expect(fades().map((fade) => fade.style.pointerEvents)).toEqual(['none', 'none']);
  await scrollen(0);
  breite = 300;
  await act(async () => groesseGeaendert());
  expect(kanten()).toEqual(['0', '0']);
  breite = 200;
  await act(async () => groesseGeaendert());
  expect(kanten()).toEqual(['0', '1']);
  await anzeigen(false);
  await vi.waitFor(() => expect(kanten()).toEqual(['0', '0']));
});
