// @vitest-environment jsdom
// MobileApp.banner.integration.test.tsx
// Der mobile Bannerhost wird über die App mit Messwerten des Browserlayouts geprüft.
import { act } from 'react';
import { assert, beforeEach, expect, it, vi } from 'vitest';
import { bannerAktualisieren, zeigeBanner } from '@/lib/banner/banner.index';
import {
  mobileAppTestumgebung,
  sendeTouchzeiger,
  wischeBanner,
} from '@/test/mobile/mobileAppTestumgebung';

const native = vi.hoisted(() => ({ getCurrent: vi.fn() }));
vi.mock('@tauri-apps/api/path', () => ({
  join: async (...teile: string[]) => teile.join('/'),
  resolveResource: async (pfad: string) => pfad,
}));
vi.mock('@tauri-apps/plugin-deep-link', () => ({ getCurrent: native.getCurrent }));
vi.mock('@tauri-apps/plugin-os', () => ({ platform: () => 'ios' }));
const { dom, starten } = mobileAppTestumgebung(native);

let viewport: EventTarget & { height: number; offsetTop: number };
let groessenaenderungen: Array<() => void>;
let textspalte: DOMRect | undefined;

function listenhoehe(liste: Element | null) {
  return [...(liste?.children ?? [])].reduce(
    (hoehe, karte) => hoehe + (karte.textContent?.includes('Ausführliche Meldung') ? 550 : 110),
    0,
  );
}

beforeEach(() => {
  viewport = Object.assign(new EventTarget(), { height: 600, offsetTop: 0 });
  vi.stubGlobal('visualViewport', viewport);
  groessenaenderungen = [];
  textspalte = undefined;
  const TestResizeObserver = ResizeObserver;
  vi.stubGlobal(
    'ResizeObserver',
    class extends TestResizeObserver {
      observe(element: Element) {
        super.observe(element);
        if (element.matches('.mobile-bannerliste, [data-mobile-bannerhost]')) {
          groessenaenderungen.push(() => super.observe(element));
        }
      }
    },
  );

  const leseRechteck = HTMLElement.prototype.getBoundingClientRect;
  vi.spyOn(HTMLElement.prototype, 'getBoundingClientRect').mockImplementation(function (
    this: HTMLElement,
  ) {
    if (this.matches('[data-mobile-bannerhost]'))
      return new DOMRect(0, 0, 390, viewport.height / 2);
    if (this.matches('.mobile-bannerliste')) return new DOMRect(0, 0, 390, listenhoehe(this));
    if (textspalte && this.matches('.mobiler-gesetzestext > :first-child')) return textspalte;
    return leseRechteck.call(this);
  });
});

const finde = (selektor: string) => dom.host.querySelector<HTMLElement>(selektor);
const host = () => finde('[data-mobile-bannerhost]');
const meldung = (text: string) =>
  [...(host()?.querySelectorAll<HTMLElement>('[role="status"], [role="alert"]') ?? [])].find((e) =>
    e.textContent?.includes(text),
  );

async function messen() {
  await act(async () => groessenaenderungen.forEach((melden) => melden()));
}

async function melden(text: string, aktion?: () => void) {
  let id = '';
  await act(async () => {
    id = zeigeBanner({
      art: 'systemfehler',
      text,
      aktion: aktion ? { label: 'Wiederholen', onClick: aktion } : undefined,
    });
  });
  await messen();
  return id;
}

async function klick(element: HTMLElement | null | undefined) {
  assert(element);
  await act(async () => element.click());
}

function aktionsknopf(text: string) {
  return [...(host()?.querySelectorAll('button') ?? [])].find(
    (knopf) => knopf.textContent === text,
  );
}

it('zeigt den Sammelkopf nur bei natürlichem Überlauf mehrerer Banner und passt sich dem sichtbaren Viewport an', async () => {
  await starten();
  const aktion = vi.fn();
  const erste = await melden('Erste Meldung', aktion);
  await melden('Zweite Meldung');
  expect(aktionsknopf('Alle löschen')).toBeUndefined();
  expect(finde('[role="region"][aria-label="Meldungen"]')).toBeNull();

  await melden('Dritte Meldung');
  expect(host()?.textContent).toContain('3 Meldungen');
  const scrollbar = finde('[role="region"][aria-label="Meldungen"]');
  assert(scrollbar);
  Object.defineProperties(scrollbar, {
    clientHeight: { value: 250 },
    scrollHeight: { value: 330 },
  });
  const fade = (kante: string) =>
    host()?.querySelector<HTMLElement>(`[data-scroll-fade="${kante}"]`)?.style.opacity;
  await act(async () => scrollbar.dispatchEvent(new Event('scroll')));
  expect(fade('anfang')).toBe('0');
  expect(fade('ende')).toBe('1');
  scrollbar.scrollTop = 80;
  await act(async () => scrollbar.dispatchEvent(new Event('scroll')));
  expect(fade('anfang')).toBe('1');
  expect(fade('ende')).toBe('0');
  await wischeBanner(meldung('Dritte Meldung'), -90);
  expect(meldung('Dritte Meldung')).toBeDefined();

  viewport.height = 660;
  await act(async () => viewport.dispatchEvent(new Event('resize')));
  await messen();
  expect(aktionsknopf('Alle löschen')).toBeUndefined();
  expect(finde('[role="region"][aria-label="Meldungen"]')).toBeNull();

  await act(async () => bannerAktualisieren(erste, { text: 'Ausführliche Meldung' }));
  await messen();
  expect(host()?.textContent).toContain('3 Meldungen');
  expect(meldung('Erste Meldung')).toBeUndefined();
  await klick(aktionsknopf('Alle löschen'));
  expect(aktion).not.toHaveBeenCalled();
  expect(host()).toBeNull();
});

it('scrollt einen einzelnen langen Banner ohne Sammelkopf und lässt ihn per Kreuz schließen', async () => {
  await starten();
  await melden('Ausführliche Meldung');
  expect(finde('[role="region"][aria-label="Meldungen"]')).not.toBeNull();
  expect(aktionsknopf('Alle löschen')).toBeUndefined();
  await wischeBanner(meldung('Ausführliche Meldung'), -90);
  expect(meldung('Ausführliche Meldung')).toBeDefined();
  await klick(finde('[aria-label="Banner schließen"]'));
  expect(host()).toBeNull();
});

it('schließt beim eindeutigen Aufwärtswischen genau einen Banner und respektiert kurze Züge, Abbruch und Aktion', async () => {
  await starten();
  const aktion = vi.fn();
  await melden('Erste Meldung', aktion);
  await melden('Zweite Meldung');
  const erste = meldung('Erste Meldung');
  await wischeBanner(erste, -26);
  expect(erste?.style.transform).toBe('');
  await wischeBanner(erste, -90, 'pointercancel');
  expect(erste?.style.transform).toBe('');
  await wischeBanner(aktionsknopf('Wiederholen'), -90);
  expect(aktion).not.toHaveBeenCalled();
  await klick(aktionsknopf('Wiederholen'));
  expect(aktion).toHaveBeenCalledOnce();
  await wischeBanner(erste, -90);
  expect(meldung('Erste Meldung')).toBeUndefined();
  expect(meldung('Zweite Meldung')).toBeDefined();
});

it.each([false, true])(
  'hält den Kopf und die Seitenleiste beim Wechsel zur Suchansicht unabhängig von Bannern (links=%s)',
  async (links) => {
    localStorage.setItem('lexlata.mobile.seitenleisteLinks', String(links));
    vi.spyOn(document.documentElement, 'clientWidth', 'get').mockReturnValue(390);
    textspalte = new DOMRect(links ? 58 : 0, 0, 332, 600);
    await starten('lexlata://de-bund/bgb/433');
    const gesetzeskopf = finde('[aria-label="BGB – Gesetzesinformation öffnen"]');
    assert(gesetzeskopf);
    expect(gesetzeskopf.parentElement?.getBoundingClientRect()).toMatchObject({
      left: links ? 58 : 0,
      width: 332,
    });
    await melden('Meldung über dem Gesetzeskopf');

    const stapel = host();
    assert(stapel);
    const randMitLeiste = links ? stapel.style.left : stapel.style.right;
    expect(Number(randMitLeiste.match(/\d+/)?.[0]), stapel.style.cssText).toBeGreaterThan(58);
    expect(stapel.style.top).toContain('safe-area-inset-top');
    expect(stapel.style.height).toContain('0.5');
    expect(stapel.style.height).toContain('safe-area-inset-bottom');
    expect(gesetzeskopf.closest('[data-mobile-bannerhost]')).toBeNull();

    await klick(finde('.mobile-seitenleiste [aria-label="Gesetz oder Norm öffnen"]'));
    expect(finde('[data-overlay-art="oeffnen"] input')).not.toBeNull();
    expect(host()).toBe(stapel);
    expect(stapel.style.left).toContain('safe-area-inset-left');
    expect(stapel.style.right).toContain('safe-area-inset-right');
    await act(async () => {
      sendeTouchzeiger(stapel, 'pointerdown', 8, 24);
      sendeTouchzeiger(stapel, 'pointermove', 280, 24);
      sendeTouchzeiger(stapel, 'pointerup', 280, 24);
    });
    expect(finde('[data-overlay-art="oeffnen"]:not([data-overlay-schliessend])')).not.toBeNull();
    expect(meldung('Meldung über dem Gesetzeskopf')).toBeDefined();
    await klick(finde('[data-overlay-art="oeffnen"] [aria-label="Zurück"]'));
    expect(finde('[aria-label="BGB – Gesetzesinformation öffnen"]')).toBe(gesetzeskopf);
    expect(links ? stapel.style.left : stapel.style.right).toBe(randMitLeiste);
  },
);

it('setzt nach einer abgebrochenen Schließgeste nur die verbleibende Zeit fort', async () => {
  await starten();
  vi.useFakeTimers();
  try {
    await act(async () => {
      zeigeBanner({ art: 'bedienhinweis', text: 'Kurzer Hinweis' });
    });
    await act(async () => vi.advanceTimersByTimeAsync(4000));
    const hinweis = meldung('Kurzer Hinweis');
    assert(hinweis);
    await act(async () => {
      sendeTouchzeiger(hinweis, 'pointerdown', 100, 160);
      sendeTouchzeiger(hinweis, 'pointermove', 100, 128);
    });
    expect(hinweis.style.transform).toBe('translateY(-32px)');
    await act(async () => vi.advanceTimersByTimeAsync(3000));
    expect(meldung('Kurzer Hinweis')).toBe(hinweis);
    await act(async () => sendeTouchzeiger(hinweis, 'pointercancel', 100, 128));
    await act(async () => vi.advanceTimersByTimeAsync(999));
    expect(meldung('Kurzer Hinweis')).toBe(hinweis);
    await act(async () => vi.advanceTimersByTimeAsync(1));
    expect(host()).toBeNull();
  } finally {
    vi.useRealTimers();
  }
});
