// @vitest-environment jsdom
// Durchgehender mobiler Arbeitsablauf für Markierungen und fachlichen Verlauf.
import { io } from '@/test/einfuehrung/einfuehrungNativeAttrappe';
import { afterEach, assert, beforeEach, expect, it, vi } from 'vitest';
import { act } from 'react';
import { AUSBLEND_MS } from './overlay/stapel/useOverlaySteuerung';
import { alleBannerSchliessen, leseBannerStand } from '@/lib/banner/banner.index';
import { initialisiereMarkierungen } from '@/lib/markierungen/markierungskonflikte/markierungskonflikte.index';
import { markierungsformularBedienung } from '@/test/mobile/markierungsformularBedienung';
import { gibImportsperrenFrei, mobileAppTestumgebung } from '@/test/mobile/mobileAppTestumgebung';

const nativ = vi.hoisted(() => ({ getCurrent: vi.fn() }));
vi.mock('@tauri-apps/plugin-deep-link', () => ({ getCurrent: nativ.getCurrent }));
vi.mock('@tauri-apps/plugin-os', () => ({ platform: () => 'ios' }));
const { dom, starten, warm } = mobileAppTestumgebung(nativ);
const kommentar = markierungsformularBedienung(() => dom.host, 'kommentar');
const verweis = markierungsformularBedienung(() => dom.host, 'verweis');
const { finde, tippe } = kommentar;
const datei = 'markierungen/BGB_de-bund-markierungen.xml';
const xml = () => io.dateien.get(datei);
const gesetzestext = () => finde('[aria-label="Gesetzestext"]');

beforeEach(() => {
  initialisiereMarkierungen();
  gibImportsperrenFrei();
  document.body.append(dom.host);
  io.dateien.set(
    'gesetze/ZPO_de-bund.xml',
    '<gesetz><infos><kurztitel>ZPO</kurztitel><normgeber>de-bund</normgeber></infos><inhalt><norm id="p1"><bezeichnung>§ 1</bezeichnung><text>ZPO-Zieltext</text></norm></inhalt></gesetz>',
  );
});
afterEach(() => {
  window.getSelection()?.removeAllRanges();
  dom.host.remove();
});

async function waehleAktion(text: string, aktion: string) {
  await kommentar.waehleText(0, text.length, text);
  const symbol = () => finde(`[data-auswahlleiste] [title="${aktion}"]`);
  await vi.waitFor(() => expect(symbol()).not.toBeNull());
  await tippe(symbol());
}

async function speichere(formular: typeof kommentar, text: string) {
  await formular.schreibe(text);
  const knopf = [...(formular.overlay()?.querySelectorAll('button') ?? [])].find(
    (button) => button.textContent === 'Speichern',
  );
  await tippe(knopf);
  await vi.waitFor(() => expect(formular.overlay()).toBeNull());
}

async function menueAktion(aktion: string) {
  await tippe(finde('.mobile-seitenleiste [aria-label="Menü"]'));
  const knopf = finde<HTMLButtonElement>(
    `[data-overlay-art="menue"]:not([data-overlay-schliessend]) [aria-label="${aktion}"]`,
  );
  expect(knopf?.disabled).toBe(false);
  await tippe(knopf);
  await vi.waitFor(() =>
    expect(finde('[data-overlay-art="menue"]:not([data-overlay-schliessend])')).toBeNull(),
  );
}

it('bearbeitet Markierungen, folgt einem Verweis und bedient die Markierungshistorie vom anderen Gesetz aus', async () => {
  await starten('lexlata://de-bund/bgb/1');
  await waehleAktion('de-bund', 'Hervorheben');
  await vi.waitFor(() => expect(xml()).toContain('<hervorhebung>'));

  await waehleAktion('Anfang', 'Kommentar hinzufügen');
  const bezug = kommentar.overlay()?.querySelector<HTMLInputElement>('input[type=checkbox]');
  expect(bezug?.checked).toBe(true);
  await tippe(bezug);
  vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
  try {
    await speichere(kommentar, 'Erster Kommentar');
    const kommentarsymbol = () =>
      [...dom.host.querySelectorAll<HTMLElement>('[data-anzeigeanhang]')].find(
        (e) => e.textContent === 'ⓘ',
      );
    const schliessendesFormular = () =>
      finde<HTMLTextAreaElement>(
        '[data-overlay-art="kommentar"][data-overlay-schliessend] textarea',
      );
    const erstesFeld = schliessendesFormular();
    expect(erstesFeld?.value).toBe('Erster Kommentar');
    await vi.waitFor(() => expect(kommentarsymbol()).toBeDefined());
    await tippe(kommentarsymbol());
    expect(kommentar.feld()?.value).toBe('Erster Kommentar');
    expect(kommentar.feld()).not.toBe(erstesFeld);
    expect(schliessendesFormular()).toBe(erstesFeld);
    await act(async () => vi.advanceTimersByTimeAsync(AUSBLEND_MS));
    expect(schliessendesFormular()).toBeNull();
    expect(kommentar.feld()?.value).toBe('Erster Kommentar');
  } finally {
    vi.useRealTimers();
  }
  await speichere(kommentar, 'Bearbeiteter Kommentar');

  await waehleAktion('Anfang', 'Verweis hinzufügen');
  await speichere(verweis, '§ 433');
  await vi.waitFor(() =>
    expect(
      [...dom.host.querySelectorAll('[data-xml-id="p1"] [data-anzeigeanhang]')].some((anhang) =>
        anhang.textContent?.includes('433'),
      ),
    ).toBe(true),
  );
  await waehleAktion('Anfang', 'Normverweis bearbeiten');
  expect(verweis.feld()?.value).toBe('§ 433');
  await speichere(verweis, 'ZPO');

  const link = () =>
    [...(gesetzestext()?.querySelectorAll<HTMLElement>('[data-anzeigeanhang] span') ?? [])].find(
      (teil) => teil.style.cursor === 'pointer' && teil.textContent?.trim() === 'ZPO',
    );
  await vi.waitFor(() => expect(link()).toBeDefined());
  await tippe(link());
  await vi.waitFor(() => expect(gesetzestext()?.textContent).toContain('ZPO-Zieltext'));
  await tippe(finde('.mobile-seitenleiste [aria-label="Zurück"]'));
  await vi.waitFor(() => expect(gesetzestext()?.textContent).toContain('Anfang'));

  await waehleAktion('de-bund', 'Markierung löschen');
  await vi.waitFor(() => expect(xml()).not.toContain('<hervorhebung>'));
  expect(xml()).toContain('Bearbeiteter Kommentar');
  expect(xml()).toContain('<verweismarkierung>');
  await warm('lexlata://de-bund/zpo/1');
  await vi.waitFor(() => expect(gesetzestext()?.textContent).toContain('ZPO-Zieltext'));
  const aktuelleAnsicht = gesetzestext();

  await menueAktion('Markierung rückgängig machen');
  expect(xml()).toContain('<hervorhebung>');
  expect(leseBannerStand().map(({ text }) => text)).toContain(
    'Markierungsänderung rückgängig gemacht (BGB)',
  );
  await menueAktion('Markierung wiederholen');
  expect(xml()).not.toContain('<hervorhebung>');
  expect(leseBannerStand().map(({ text }) => text)).toContain(
    'Markierungsänderung wiederholt (BGB)',
  );
  expect(gesetzestext()).toBe(aktuelleAnsicht);
  await tippe(finde('.mobile-seitenleiste [aria-label="Zurück"]'));
  await vi.waitFor(() => expect(gesetzestext()?.textContent).toContain('Anfang'));
});

it('blockiert neue Markierungen bei Auswahl der Anhänge eines pauschalen Kommentars und eines textbezogenen Verweises', async () => {
  await starten('lexlata://de-bund/bgb/1');
  await waehleAktion('Anfang', 'Kommentar hinzufügen');
  await tippe(kommentar.overlay()?.querySelector<HTMLInputElement>('input[type=checkbox]'));
  await speichere(kommentar, 'Pauschaler Kommentar');
  await waehleAktion('Anfang', 'Verweis hinzufügen');
  await speichere(verweis, 'ZPO');

  const anhaenge = () => [
    ...dom.host.querySelectorAll<HTMLElement>('[data-xml-id="p1"] [data-anzeigeanhang]'),
  ];
  await vi.waitFor(() => expect(anhaenge()).toHaveLength(2));
  const [symbol, verweistext] = anhaenge();
  assert(symbol && verweistext);
  expect(symbol.textContent).toBe('ⓘ');
  expect(verweistext.textContent?.trim()).toBe('ZPO');

  const dateistand = xml();
  io.schreiben.mockClear();
  const symbolAuswahl = document.createRange();
  symbolAuswahl.selectNodeContents(symbol);
  const verweisAuswahl = document.createRange();
  verweisAuswahl.selectNodeContents(verweistext);
  const gemischteAuswahl = document.createRange();
  gemischteAuswahl.setStartBefore(symbol);
  gemischteAuswahl.setEndAfter(verweistext);
  expect(gemischteAuswahl.toString()).toContain('ⓘ');
  expect(gemischteAuswahl.toString()).toContain('Anfang');
  expect(gemischteAuswahl.toString()).toContain('ZPO');

  const aktionen = [
    { range: symbolAuswahl, titel: 'Hervorheben' },
    { range: verweisAuswahl, titel: 'Verweis hinzufügen' },
    { range: gemischteAuswahl, taste: 'K', shiftKey: true },
    { range: verweisAuswahl, taste: 'u', shiftKey: false },
  ];
  for (const { range, titel, taste, shiftKey } of aktionen) {
    await act(async () => alleBannerSchliessen());
    await act(async () => {
      const auswahl = window.getSelection();
      assert(auswahl);
      auswahl.removeAllRanges();
      auswahl.addRange(range);
      document.dispatchEvent(new Event('selectionchange'));
    });
    expect(window.getSelection()?.toString()).toBe(range.toString());
    expect(finde('[data-auswahlleiste] [title="Markierung löschen"]')).toBeNull();
    if (titel) {
      await tippe(finde(`[data-auswahlleiste] [title="${titel}"]`));
    } else {
      assert(taste);
      expect(await kommentar.druecke(taste, { metaKey: true, shiftKey })).toBe(true);
    }
    await vi.waitFor(() =>
      expect(leseBannerStand().map(({ text }) => text)).toContain(
        'Es kann nicht mehrere Markierungen an der gleichen Stelle geben.',
      ),
    );
    expect(kommentar.overlay()).toBeNull();
    expect(verweis.overlay()).toBeNull();
  }
  expect(xml()).toBe(dateistand);
  expect(io.schreiben).not.toHaveBeenCalled();
});
