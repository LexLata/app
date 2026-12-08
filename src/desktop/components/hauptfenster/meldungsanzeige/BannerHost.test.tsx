// @vitest-environment jsdom
// BannerHost.test.tsx
// Prüft Schutz an der realen Banneranzeige und unveränderte Aktionsdaten.
import { act } from 'react';
import { createRoot } from 'react-dom/client';
import { afterEach, expect, it, vi } from 'vitest';
import { readFileSync } from 'node:fs';
import { BannerHost } from './meldungsanzeige.index';
import { richteNativeEreignisgrenzeEin } from '@/test/start/nativeEreignisgrenze';
import { gesetzMitNormen } from '@/test/gesetz/gesetzFabriken';
import { gesetzOeffnenFixture } from '@/test/hauptfenster/gesetzOeffnenFixture';
import { einzelzugriffFuerTest } from '@/test/tabs/einzelzugriffFuerTest';
import { useAppTabs } from '@/desktop/hooks/tabs/useAppTabs';
import { useGesetzOeffnen } from '@/desktop/hooks/tabs/useGesetzOeffnen';
import {
  alleBannerSchliessen,
  leseBannerStand,
  zeigeBanner,
  bannerAktualisieren,
} from '@/lib/banner/banner.index';
vi.mock('@/desktop/components/tableiste/Tableiste.hoehe', () => ({
  useTableisteHoehe: () => ({ gesamt: 30 }),
}));
afterEach(() => {
  alleBannerSchliessen();
  vi.useRealTimers();
  vi.unstubAllGlobals();
});
it('entfernt den beim Öffnen angezeigten Normfehler nach genau fünf Sekunden', async () => {
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true);
  richteNativeEreignisgrenzeEin(async () => undefined);
  const gesetz = gesetzMitNormen(['§ 90']);
  let navigation: ReturnType<typeof useGesetzOeffnen>;
  function Probe() {
    const tabs = useAppTabs();
    navigation = useGesetzOeffnen({
      ...gesetzOeffnenFixture(tabs, [gesetz]),
      ladeGesetz: einzelzugriffFuerTest(async () => ({
        liste: [gesetz],
        befunde: [],
        ordnerLesbar: true,
      })),
    });
    return <BannerHost />;
  }
  const host = document.createElement('div');
  const root = createRoot(host);
  try {
    await act(async () => root.render(<Probe />));
    vi.useFakeTimers();
    await act(async () => navigation.handleLesezeichenOeffnen('§ 9', gesetz));
    expect(host.textContent).toContain('Norm nicht gefunden.');
    await act(async () => vi.advanceTimersByTime(4999));
    expect(host.textContent).toContain('Norm nicht gefunden.');
    await act(async () => vi.advanceTimersByTime(1));
    expect(host.textContent).toBe('');
    expect(leseBannerStand()).toEqual([]);
  } finally {
    await act(async () => root.unmount());
  }
});
it('zeigt den Ladeindikator links in Akzentfarbe ohne Importaktion und blendet ihn nach Ladeende aus', async () => {
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true);
  const id = zeigeBanner({ art: 'systemfehler', text: 'BGB wird importiert …' });
  bannerAktualisieren(id, { laedt: true });
  const host = document.createElement('div');
  const root = createRoot(host);
  try {
    await act(async () => root.render(<BannerHost />));
    const indikator = host.querySelector('.banner-ladeindikator') as HTMLElement;
    expect(indikator).not.toBeNull();
    expect(indikator.getAttribute('aria-hidden')).toBe('true');
    expect(indikator.style.borderColor).toContain('var(--akzent)');
    expect(indikator.nextElementSibling?.textContent).toBe('BGB wird importiert …');
    expect(host.querySelectorAll('button')).toHaveLength(0);
    expect(readFileSync('src/index.css', 'utf8')).toMatch(
      /@media\s*\(prefers-reduced-motion:\s*reduce\)\s*\{\s*\.banner-ladeindikator\s*\{\s*animation:\s*none;/,
    );
    await act(async () => bannerAktualisieren(id, { laedt: false }));
    expect(host.querySelector('.banner-ladeindikator')).toBeNull();
    expect(leseBannerStand()[0]?.text).toBe('BGB wird importiert …');
  } finally {
    await act(async () => root.unmount());
  }
});
it('zeigt Zielbezeichnung Art. 1 Abs. 1 geschützt und wahrt Rohtext, Aktion und Ladezustand', async () => {
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true);
  const roh = 'Die Bezeichnung führt zu Art. 1 Abs. 1 GG.';
  const aktion = { label: 'Art. 1 öffnen', onClick: vi.fn() };
  const id = zeigeBanner({ art: 'systemfehler', text: roh, aktion });
  const host = document.createElement('div');
  const root = createRoot(host);
  try {
    await act(async () => root.render(<BannerHost />));
    expect(host.textContent).toContain('Art.\u00a01 Abs.\u00a01');
    expect(
      [...host.querySelectorAll('span')]
        .filter((n) => n.style.whiteSpace === 'nowrap')
        .map((n) => n.textContent),
    ).toContain('Art.\u00a01');
    const button = host.querySelector('button')!;
    expect(button.textContent).toBe('Art.\u00a01 öffnen');
    await act(async () => button.click());
    expect(aktion.onClick).toHaveBeenCalledExactlyOnceWith(expect.anything());
    await act(async () => bannerAktualisieren(id, { laedt: true }));
    expect(button.disabled).toBe(true);
    expect(leseBannerStand()[0]).toMatchObject({ text: roh, aktion });
  } finally {
    await act(async () => root.unmount());
  }
});
async function mitBannerHost(
  ablauf: (host: HTMLDivElement, root: ReturnType<typeof createRoot>) => Promise<void>,
) {
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true);
  const host = document.createElement('div');
  document.body.append(host);
  const root = createRoot(host);
  try {
    await act(async () => root.render(<BannerHost />));
    await ablauf(host, root);
  } finally {
    await act(async () => root.unmount());
    host.remove();
  }
}
const warte = (ms: number) => act(async () => vi.advanceTimersByTime(ms));
function ueberfahre(element: Element | undefined, betreten: boolean) {
  return act(async () =>
    element?.dispatchEvent(
      new MouseEvent(betreten ? 'mouseover' : 'mouseout', {
        bubbles: true,
        relatedTarget: document.body,
      }),
    ),
  );
}
/** Zeigt einen Bedienhinweis, wartet 3 s und überfährt sein innerstes Textelement. */
async function hinweisNachDreiSekundenUeberfahren(host: HTMLDivElement) {
  await act(async () => zeigeBanner({ art: 'bedienhinweis', text: 'Hinweis' }));
  await warte(3000);
  const text = Array.from(host.querySelectorAll('*'))
    .reverse()
    .find((e) => e.textContent === 'Hinweis');
  await ueberfahre(text, true);
  return text;
}
it('pausiert die Bedienhinweis-Zeit beim Überfahren und setzt sie danach fort', async () => {
  vi.useFakeTimers();
  await mitBannerHost(async (host) => {
    const text = await hinweisNachDreiSekundenUeberfahren(host);
    await warte(10_000);
    expect(host.textContent).toContain('Hinweis');
    await ueberfahre(text, false);
    await warte(1999);
    expect(host.textContent).toContain('Hinweis');
    await warte(1);
    expect(leseBannerStand()).toEqual([]);
  });
});
it('startet die Zeit eines erneut ausgelösten gleichen Bedienhinweises neu', async () => {
  vi.useFakeTimers();
  await mitBannerHost(async (host) => {
    await act(async () => zeigeBanner({ art: 'bedienhinweis', text: 'Hinweis' }));
    await warte(4000);
    await act(async () => zeigeBanner({ art: 'bedienhinweis', text: 'Hinweis' }));
    await warte(4000);
    expect(host.textContent).toContain('Hinweis');
    expect(leseBannerStand()).toHaveLength(1);
    await warte(1000);
    expect(leseBannerStand()).toEqual([]);
  });
});
it('gewährt nach erneutem Auslösen während des Überfahrens die volle Dauer ab Verlassen', async () => {
  vi.useFakeTimers();
  await mitBannerHost(async (host) => {
    const text = await hinweisNachDreiSekundenUeberfahren(host);
    await warte(1000);
    await act(async () => zeigeBanner({ art: 'bedienhinweis', text: 'Hinweis' }));
    await warte(1000);
    await ueberfahre(text, false);
    await warte(4999);
    expect(leseBannerStand()).toHaveLength(1);
    await warte(1);
    expect(leseBannerStand()).toEqual([]);
  });
});
it('lässt Vorgangsergebnis und Bedienhinweis mit Aktion stehen', async () => {
  vi.useFakeTimers();
  await mitBannerHost(async () => {
    await act(async () => {
      zeigeBanner({ art: 'vorgangsergebnis', text: 'Ergebnis' });
      zeigeBanner({
        art: 'bedienhinweis',
        text: 'Mit Aktion',
        aktion: { label: 'X', onClick: vi.fn() },
      });
    });
    await warte(60_000);
    expect(leseBannerStand()).toHaveLength(2);
  });
});

it('behält beim erneuten Einhängen nach einer Inhaltsergänzung die ursprüngliche Restzeit', async () => {
  vi.useFakeTimers();
  await mitBannerHost(async (host, root) => {
    let id = '';
    await act(async () => {
      id = zeigeBanner({ art: 'erfolg', text: 'Erfolg' });
    });
    await warte(2000);
    await act(async () => root.render(null));
    await warte(1000);
    await act(async () => bannerAktualisieren(id, { text: 'Erfolg ergänzt' }));
    await act(async () => root.render(<BannerHost />));
    expect(host.textContent).toContain('Erfolg ergänzt');
    await warte(1999);
    expect(host.textContent).toContain('Erfolg ergänzt');
    await warte(1);
    expect(host.textContent).toBe('');
  });
});

it('nutzt den themenabhängigen Bannerschatten, hält den Scroll-Puffer frei und lässt „Alle löschen“ ohne Schatten', async () => {
  await mitBannerHost(async (host) => {
    await act(async () => {
      zeigeBanner({ art: 'systemfehler', text: 'Erstes Banner' });
      zeigeBanner({ art: 'systemfehler', text: 'Zweites Banner' });
    });

    const container = host.firstElementChild;
    if (!(container instanceof HTMLElement)) throw new Error('Container fehlt');
    expect(container.style.top).toBe('46px');
    expect(container.style.padding).toBe('16px');
    expect(container.style.margin).toBe('-16px');
    expect(container.style.maxHeight).toBe('calc(100vh - 30px)');
    expect(container.style.overflowY).toBe('auto');
    expect(container.style.pointerEvents).toBe('none');

    const erstesBannerText = Array.from(host.querySelectorAll('*'))
      .reverse()
      .find((e) => e.textContent === 'Erstes Banner');
    await ueberfahre(erstesBannerText, true);

    const alleLoeschen = Array.from(host.querySelectorAll('button')).find(
      (b) => b.textContent === 'Alle löschen',
    );
    if (!(alleLoeschen instanceof HTMLButtonElement)) throw new Error('Alle-löschen-Knopf fehlt');
    expect(alleLoeschen.style.boxShadow).toBe('');

    const schliessen = host.querySelector('[aria-label="Banner schließen"]');
    if (!(schliessen instanceof HTMLButtonElement)) throw new Error('Schließen-Knopf fehlt');
    expect(schliessen.style.boxShadow).toBe('');

    const bannerKarte = alleLoeschen.parentElement;
    if (!(bannerKarte instanceof HTMLElement)) throw new Error('Banner-Karte fehlt');
    expect(bannerKarte.style.boxShadow).toBe('0 2px 8px var(--banner-schatten)');

    const tokensCss = readFileSync('src/design-tokens.css', 'utf8');
    expect(tokensCss).toContain('--banner-schatten-alpha: 8%;');
    expect(tokensCss).toContain('--banner-schatten-alpha: 25%;');
    expect(tokensCss).toContain('--banner-schatten: oklch(0% 0 0 / var(--banner-schatten-alpha));');
    expect(tokensCss).toContain('--banner-schatten: rgba(0, 0, 0, 0.08);');
    expect(tokensCss).toContain('--banner-schatten: rgba(0, 0, 0, 0.25);');
  });
});
