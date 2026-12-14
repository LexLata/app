// @vitest-environment jsdom
// Suchmoduswahl, Aktionsbeschriftung und Kanten des horizontalen Scrollbereichs.
import { readFileSync } from 'node:fs';
import { act } from 'react';
import { afterEach, assert, expect, it, vi } from 'vitest';
import { UiGroesseContext } from '@/hooks/einstellungen/useUiGroesse';
import { domTestWurzel } from '@/test/plattform/domTestWurzel';
import { SuchmodusLeiste } from './SuchmodusLeiste';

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
    const anzeigen = (aktiv: 'normmodus' | 'volltextmodus', naechster?: 'alle' | 'gesetz') =>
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
    await anzeigen('normmodus', 'alle');
    expect(knoepfe().map((knopf) => knopf.textContent)).toEqual([
      `Norm öffnen${o}`,
      `Volltextsuche${f}`,
    ]);
    expect(knoepfe().map((knopf) => knopf.getAttribute('aria-pressed'))).toEqual(['true', 'false']);
    expect(dom.host.querySelector('[role="group"]')?.getAttribute('aria-label')).toBe('Suchmodus');
    if (plattformart === 'mobile')
      expect(knoepfe().map((knopf) => knopf.style.minHeight)).toEqual(['44px', '44px']);
    await klicke(0);
    expect(moduswechsel).not.toHaveBeenCalled();
    await klicke(1);
    expect(moduswechsel).toHaveBeenCalledExactlyOnceWith('volltextmodus');
    await anzeigen('volltextmodus');
    expect(knoepfe().map((knopf) => knopf.getAttribute('aria-pressed'))).toEqual(['false', 'true']);
    await anzeigen('volltextmodus', 'alle');
    expect(knoepfe()[2]?.textContent).toBe('Alle Gesetze');
    expect(knoepfe()[2]?.getAttribute('aria-pressed')).toBeNull();
    await klicke(2);
    await anzeigen('volltextmodus', 'gesetz');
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
          aktiv="volltextmodus"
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

it.each([
  [1, '0px 16px', 44, '3px 8px'],
  [1.15, '0px 18px', 51, '3px 9px'],
] as const)(
  'zeigt mobil (Faktor %s) flachere Knopfflächen mittig in unveränderter Touchfläche',
  async (faktor, leistenPadding, touchHoehe, flaechenPadding) => {
    plattform.mockReturnValue('ios');
    await act(async () =>
      dom.root.render(
        <UiGroesseContext.Provider value={{ faktor, plattformart: 'mobile' }}>
          <SuchmodusLeiste
            aktiv="volltextmodus"
            onModusWechseln={vi.fn()}
            suchbereich={{ naechster: 'alle', kurztitel: 'BGB', wechseln: vi.fn() }}
          />
        </UiGroesseContext.Provider>,
      ),
    );
    const leiste = dom.host.querySelector<HTMLElement>('[role="group"]');
    assert(leiste);
    // Kein zusätzlicher vertikaler Leistenabstand; Touchflächen nebeneinander mit Abstand.
    expect(leiste.style.padding).toBe(leistenPadding);
    expect(leiste.style.gap).toBe(`${Math.round(6 * faktor)}px`);
    expect(leiste.style.overflowX).toBe('auto');
    const knoepfe = [...dom.host.querySelectorAll<HTMLElement>('button')];
    expect(knoepfe).toHaveLength(3);
    for (const knopf of knoepfe) {
      // Touchfläche: Mindestbedienfläche, selbst ohne Fläche und Innenabstand.
      expect(knopf.style.minHeight).toBe(`${touchHoehe}px`);
      expect(knopf.style.padding).toBe('0px');
      expect(knopf.style.background).toBe('transparent');
      expect(knopf.style.alignItems).toBe('center');
      const flaeche = knopf.querySelector<HTMLElement>(':scope > .suchmodus-flaeche');
      assert(flaeche);
      expect(flaeche.style.padding).toBe(flaechenPadding);
      // Sichtbare Höhe aus Zeilenhöhe und Innenabstand liegt mit Abstand oben und unten darin.
      const zeile = parseFloat(knopf.style.fontSize) * parseFloat(knopf.style.lineHeight);
      const sichtbar = zeile + 2 * parseFloat(flaeche.style.paddingTop);
      expect((touchHoehe - sichtbar) / 2).toBeGreaterThanOrEqual(Math.round(6 * faktor));
    }
    // Der Bereichsknopf trägt seinen Rahmen an der sichtbaren Fläche, nicht an der Touchfläche.
    expect(knoepfe[2]?.style.borderStyle).toBe('none');
    expect(knoepfe[2]?.querySelector<HTMLElement>('.suchmodus-flaeche')?.style.border).toBe(
      '1px solid var(--rahmen)',
    );
  },
);

it('behält am Desktop die Knöpfe selbst als flache Fläche ohne Mindesthöhe', async () => {
  plattform.mockReturnValue('macos');
  await act(async () =>
    dom.root.render(
      <UiGroesseContext.Provider value={{ faktor: 1, plattformart: 'desktop' }}>
        <SuchmodusLeiste aktiv="normmodus" onModusWechseln={vi.fn()} />
      </UiGroesseContext.Provider>,
    ),
  );
  expect(dom.host.querySelector<HTMLElement>('[role="group"]')?.style.padding).toBe('6px 20px');
  for (const knopf of dom.host.querySelectorAll<HTMLElement>('button')) {
    expect(knopf.classList.contains('suchmodus-flaeche')).toBe(true);
    expect(knopf.style.minHeight).toBe('');
    expect(knopf.style.padding).toBe('3px 8px');
  }
});

it('sperrt in deaktiviertem Zustand jeden Wechsel und bleibt per Tastatur erreichbar', async () => {
  plattform.mockReturnValue('macos');
  const moduswechsel = vi.fn();
  const bereichswechsel = vi.fn();
  const anzeigen = (deaktiviert: boolean) =>
    act(async () =>
      dom.root.render(
        <SuchmodusLeiste
          aktiv="volltextmodus"
          onModusWechseln={moduswechsel}
          suchbereich={{ naechster: 'gesetz', kurztitel: 'BGB', wechseln: bereichswechsel }}
          deaktiviert={deaktiviert}
        />,
      ),
    );
  await anzeigen(true);
  const knoepfe = () => [...dom.host.querySelectorAll('button')];
  expect(knoepfe().map((knopf) => knopf.disabled)).toEqual([true, true, true]);
  // Die Leiste bleibt unverändert sichtbar, nur die Wechsel sind gesperrt.
  expect(knoepfe().map((knopf) => knopf.textContent)).toEqual([
    'Norm öffnen⌘\u202fO',
    'Volltextsuche⌘\u202fF',
    'Nur BGB',
  ]);
  await act(async () => knoepfe().forEach((knopf) => knopf.click()));
  expect(moduswechsel).not.toHaveBeenCalled();
  expect(bereichswechsel).not.toHaveBeenCalled();

  await anzeigen(false);
  document.body.append(dom.host);
  const sichtbar = vi.fn();
  for (const knopf of knoepfe()) {
    knopf.scrollIntoView = sichtbar;
    expect(knopf.type).toBe('button');
    await act(async () => knopf.focus());
    expect(document.activeElement).toBe(knopf);
  }
  // Ein per Tastatur fokussierter Knopf wird in den horizontalen Sichtbereich gerollt.
  expect(sichtbar).toHaveBeenCalledTimes(3);
  expect(sichtbar).toHaveBeenLastCalledWith({ block: 'nearest', inline: 'nearest' });
  await act(async () => knoepfe()[0]?.click());
  expect(moduswechsel).toHaveBeenCalledExactlyOnceWith('normmodus');
  dom.host.remove();
});

it('zeigt den Tastaturfokus mobil an der sichtbaren Knopffläche, nicht an der Touchfläche', async () => {
  plattform.mockReturnValue('ios');
  const stil = document.createElement('style');
  stil.textContent = readFileSync('src/components/suchansicht/suchmodus-leiste.css', 'utf8');
  document.head.append(stil);
  try {
    await act(async () =>
      dom.root.render(
        <UiGroesseContext.Provider value={{ faktor: 1, plattformart: 'mobile' }}>
          <SuchmodusLeiste aktiv="normmodus" onModusWechseln={vi.fn()} />
        </UiGroesseContext.Provider>,
      ),
    );
    const knopf = dom.host.querySelector<HTMLElement>('button[aria-pressed="false"]');
    const flaeche = knopf?.querySelector<HTMLElement>('.suchmodus-flaeche');
    assert(knopf && flaeche);
    document.body.append(dom.host);
    knopf.scrollIntoView = vi.fn();
    expect(getComputedStyle(flaeche).outlineStyle).not.toBe('solid');
    // Tastaturbedienung: Fokus nach Tab (sonst zeigt der Browser keinen Fokusrahmen).
    await act(async () => {
      document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Tab', bubbles: true }));
      knopf.focus();
    });
    expect(document.activeElement).toBe(knopf);
    expect(getComputedStyle(flaeche).outlineStyle).toBe('solid');
    expect(getComputedStyle(knopf).outlineStyle).toBe('none');
  } finally {
    stil.remove();
  }
});
