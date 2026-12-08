// @vitest-environment jsdom
// EinfuehrungsOverlay.test.tsx
// Prüft Schrittanzeige, Aktionen, Verbindungshinweis und Textskalierung der Einführung.
import { act } from 'react';
import { createRoot } from 'react-dom/client';
import { renderToStaticMarkup } from 'react-dom/server';
import { UiGroesseContext } from '@/hooks/einstellungen/useUiGroesse';
import { afterEach, expect, it, vi } from 'vitest';
import { EINFUEHRUNGS_TEILAKTIONEN } from './EinfuehrungsOverlay.teilaktionen';
import { EinfuehrungsOverlay } from './EinfuehrungsOverlay';
vi.mock('@tauri-apps/plugin-os', () => ({ platform: () => 'macos' }));
afterEach(() => vi.unstubAllGlobals());
it('zeigt die Schritte an und bietet Überspringen und Abschließen an', async () => {
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true);
  vi.stubGlobal(
    'requestAnimationFrame',
    vi.fn(() => 1),
  );
  vi.stubGlobal('cancelAnimationFrame', vi.fn());
  const ueberspringen = vi.fn();
  const fertig = vi.fn();
  const host = document.createElement('div');
  const root = createRoot(host);
  const props = {
    teilaktion: 0,
    fertig: false,
    appName: '§ 9999',
    istAktuellFavorit: false,
    onUeberspringen: ueberspringen,
    onFertig: fertig,
  };
  try {
    await act(async () => root.render(<EinfuehrungsOverlay {...props} />));
    expect(host.textContent).toContain('Schritt 1 von 5');
    for (const [teilaktion, zahl] of [1, 2, 3, 3, 4, 5, 5, 5].entries()) {
      await act(async () =>
        root.render(<EinfuehrungsOverlay {...props} teilaktion={teilaktion} />),
      );
      expect(host.textContent).toContain(`Schritt ${zahl} von 5`);
      expect(host.firstElementChild?.hasAttribute('data-overlay-aktiv')).toBe(
        [0, 1, 3].includes(teilaktion),
      );
    }
    await act(async () => root.render(<EinfuehrungsOverlay {...props} teilaktion={3} />));
    await act(async () => host.querySelector('button')!.click());
    expect(ueberspringen).toHaveBeenCalledTimes(1);
    await act(async () => root.render(<EinfuehrungsOverlay {...props} teilaktion={8} fertig />));
    expect(host.textContent).toContain('Einführung abgeschlossen');
    expect(host.textContent).toMatch(/§\s+9999/);
    expect(host.firstElementChild?.hasAttribute('data-overlay-aktiv')).toBe(false);
    await act(async () => host.querySelector('button')!.click());
    expect(fertig).toHaveBeenCalledTimes(1);
  } finally {
    await act(async () => root.unmount());
  }
});

it('zeigt den Verbindungshinweis nur bei fehlender Verbindung in Teilaktion 1', async () => {
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true);
  vi.stubGlobal(
    'requestAnimationFrame',
    vi.fn(() => 1),
  );
  vi.stubGlobal('cancelAnimationFrame', vi.fn());
  const host = document.createElement('div');
  const root = createRoot(host);
  try {
    for (const teilaktion of [0, 1, 2, 8]) {
      for (const keineVerbindung of [true, false]) {
        await act(async () =>
          root.render(
            <EinfuehrungsOverlay
              teilaktion={teilaktion}
              fertig={teilaktion === 8}
              appName="LexLata"
              istAktuellFavorit={false}
              keineVerbindung={keineVerbindung}
              onUeberspringen={() => {}}
              onFertig={() => {}}
            />,
          ),
        );
        expect(
          host.textContent?.includes('Ohne Internetverbindung lässt sich das Gesetz nicht laden.'),
        ).toBe(teilaktion === 1 && keineVerbindung);
      }
    }
  } finally {
    await act(async () => root.unmount());
  }
});

it.each([
  [0.9, 13],
  [1, 15],
  [1.15, 17],
])('skaliert alle Einführungstexte mit 1,15 und dem UI-Faktor %s', (faktor, erwartet) => {
  for (const fertig of [false, true]) {
    const doc = new DOMParser().parseFromString(
      renderToStaticMarkup(
        <UiGroesseContext.Provider value={{ faktor, plattformart: 'desktop' }}>
          <EinfuehrungsOverlay
            teilaktion={fertig ? 8 : 0}
            fertig={fertig}
            appName="LexLata"
            istAktuellFavorit={false}
            onUeberspringen={() => {}}
            onFertig={() => {}}
          />
        </UiGroesseContext.Provider>,
      ),
      'text/html',
    );
    const texte = [...doc.querySelectorAll<HTMLElement>('[style]')].filter((el) =>
      el.style.fontSize.endsWith('px'),
    );
    expect(texte.length).toBeGreaterThanOrEqual(3);
    expect(texte.every((el) => el.style.fontSize === `${erwartet}px`)).toBe(true);
  }
});

it('enthält in keiner Teilaktion mehr Favoritentasten oder Tastenkappen-Tokens', () => {
  for (const teilaktion of EINFUEHRUNGS_TEILAKTIONEN) {
    expect(teilaktion.haupttext + (teilaktion.zusatztext ?? '')).not.toMatch(
      /\{taste:|per Taste|ersten Favoriten/,
    );
  }
});
