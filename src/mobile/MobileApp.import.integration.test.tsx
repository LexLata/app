// @vitest-environment jsdom
// MobileApp.import.integration.test.tsx
// Echte Mobile-Wurzel: Importauftrag und Navigationsabsicht sind getrennt
// (Plan Mobile 1, Phase 1b). Nur der Netzabruf des Imports ist ersetzt; jeder
// Import wird über ein kontrolliertes Promise abgeschlossen. Eigene Datei, weil
// der fensterlokale Importindex-Zwischenspeicher je Modulstand nur einmal lädt.
import { leseBannerStand, zeigeBanner } from '@/lib/banner/banner.index';
import { liesSpeicherbareNorm } from '@/lib/domain/aktives-element/aktives-element.index';
import { io } from '@/test/einfuehrung/einfuehrungNativeAttrappe';
import { ausstehendesPromise } from '@/test/plattform/ausstehendesPromise';
import { act } from 'react';
import { warteAufSpeicherBatchAbschluss } from '@/lib/persistenz/gesetz/gesetz.index';
import { assert, expect, it, vi } from 'vitest';
import {
  drueckeMobileTaste,
  mobileAppTestumgebung,
  mobileImportTestvorbereitung,
  offeneOverlayArten,
  wischeBanner,
} from '@/test/mobile/mobileAppTestumgebung';

const native = vi.hoisted(() => ({ getCurrent: vi.fn(), fetch: vi.fn() }));
vi.mock('@tauri-apps/plugin-http', () => ({ fetch: native.fetch }));
vi.mock('@tauri-apps/plugin-os', () => ({ platform: () => 'ios' }));
vi.mock('@tauri-apps/plugin-deep-link', () => ({ getCurrent: native.getCurrent }));
vi.mock('@tauri-apps/api/path', () => ({
  join: async (...teile: string[]) => teile.join('/'),
  resolveResource: async (pfad: string) => pfad,
}));
const { dom, starten, warm } = mobileAppTestumgebung(native);

const importe = mobileImportTestvorbereitung(native, ['Neuges', 'Zweitges'], {
  bwIndexinhalt:
    '<gesetz><kurztitel>LBO</kurztitel><langtitel>Landesbauordnung</langtitel><abrufkennung>lbo</abrufkennung></gesetz>',
});

const finde = <T extends HTMLElement = HTMLElement>(selektor: string) =>
  dom.host.querySelector<T>(selektor);
async function klicke(element: Element | null | undefined) {
  assert(element instanceof HTMLElement);
  await act(async () => element.click());
}
const text = () => dom.host.textContent?.replaceAll('\u00a0', ' ') ?? '';
const overlayArten = () => offeneOverlayArten(dom.host);
const importzeile = () => finde('[data-idx] [role="progressbar"]')?.closest('[data-idx]');
const bannerhost = () => finde('[data-mobile-bannerhost]');
async function suche(wert: string, bereich = '') {
  const eingabe = finde<HTMLInputElement>(`${bereich} input`);
  const setzen = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')?.set;
  assert(eingabe && setzen);
  await act(async () => {
    setzen.call(eingabe, wert);
    eingabe.dispatchEvent(new Event('input', { bubbles: true }));
  });
}
async function findeTreffer(beginn: string) {
  let zeile: HTMLElement | undefined;
  await vi.waitFor(async () => {
    await act(async () => {});
    zeile = [...dom.host.querySelectorAll<HTMLElement>('[data-idx]')].find((e) =>
      e.textContent?.startsWith(beginn),
    );
    expect(zeile).toBeDefined();
  });
  return zeile;
}
async function waehleTreffer(beginn: string) {
  await klicke(await findeTreffer(beginn));
  if (beginn.endsWith('ges')) await vi.waitFor(() => expect(importe.has(beginn)).toBe(true));
}
function verzoegereBestandspruefung() {
  const freigabe = ausstehendesPromise<void>();
  const invoke = io.invoke.getMockImplementation();
  io.invoke.mockImplementation(async (name, args) => {
    if (name === 'gesetz_dateistempel_lesen') await freigabe.promise;
    return invoke?.(name, args);
  });
  return freigabe;
}
async function schliesseAb(kurztitel: string, erfolg = true) {
  const auftrag = importe.get(kurztitel);
  assert(auftrag);
  await act(async () => auftrag.abschliessen(erfolg));
  await act(async () => {
    await vi.waitFor(() => {
      const datei = io.dateien.get('cache/suchverzeichnis.json');
      if (erfolg) expect(datei, text()).toContain(kurztitel);
    });
  });
}

it('Import läuft nach dem Schließen des Overlays weiter, aktualisiert den Bestand und navigiert nicht', async () => {
  await starten('lexlata://de-bund/bgb/433');
  const ausgang = finde('[aria-label="Gesetzestext"]');
  await klicke(finde('[aria-label="Gesetz oder Norm öffnen"]'));
  await suche('Neuges', '[data-overlay-art="suche"]');
  await waehleTreffer('Neuges');
  expect(importzeile()?.textContent).toContain('Neuges');
  await klicke(finde('[data-overlay-art="suche"] [aria-label="Zurück"]'));
  expect(overlayArten()).toEqual([]);
  expect(importzeile()).toBeUndefined();
  await schliesseAb('Neuges');
  expect(JSON.parse(io.dateien.get('cache/suchverzeichnis.json') ?? '{}').eintraege).toEqual(
    expect.arrayContaining([expect.objectContaining({ kurztitel: 'Neuges' })]),
  );
  expect(finde('[aria-label="Gesetzestext"]')).toBe(ausgang);
  expect(text()).toMatch(/^BGB/);
  expect(overlayArten()).toEqual([]);
});

it('aktualisiert die bereits geöffnete Volltextsuche nach einem abgelösten Import und erhält den Verlauf', async () => {
  await starten('lexlata://de-bund/bgb/433');
  await warm('lexlata://bund/bgb/1');
  await vi.waitFor(() => expect(liesSpeicherbareNorm()?.gesetz.normgeber).toBe('bund'));
  await klicke(finde('[aria-label="Gesetz oder Norm öffnen"]'));
  await suche('999 Neuges', '[data-overlay-art="suche"]');
  await waehleTreffer('Neuges');
  await klicke(finde('[data-overlay-art="suche"] [aria-label="Zurück"]'));

  await klicke(finde('[aria-label="Gesetz oder Norm öffnen"]'));
  const volltext = '[data-overlay-art="suche"]:not([inert])';
  await klicke(
    [...dom.host.querySelectorAll(`${volltext} [role="group"] button`)].find(
      (knopf) => knopf.textContent === 'Volltextsuche',
    ),
  );
  await klicke(finde(`${volltext} [role="group"] button:not([aria-pressed])`));
  await suche('Anfang de-bund', volltext);
  await vi.waitFor(() => expect(finde(`${volltext} [data-idx]`)?.textContent).toContain('Anfang'));
  await suche('Inhalt Neuges', volltext);
  expect(finde(`${volltext} [data-idx]`)).toBeNull();

  await schliesseAb('Neuges');
  await vi.waitFor(() =>
    expect(finde(`${volltext} [data-idx]`)?.textContent).toContain('Inhalt Neuges'),
  );
  expect(overlayArten()).toEqual(['suche']);
  expect(liesSpeicherbareNorm()?.gesetz.normgeber).toBe('bund');
  expect(bannerhost()?.textContent ?? '').not.toContain('gewünschte Norm');

  await klicke(finde(`${volltext} [data-idx]`));
  await vi.waitFor(() => expect(liesSpeicherbareNorm()?.gesetz.kurztitel).toBe('Neuges'));
  expect(overlayArten()).toEqual([]);
  await klicke(verlaufspfeil('Zurück'));
  await vi.waitFor(() => expect(liesSpeicherbareNorm()?.gesetz.normgeber).toBe('bund'));
  await klicke(verlaufspfeil('Zurück'));
  await vi.waitFor(() => expect(liesSpeicherbareNorm()?.bezeichnung).toBe('§ 433'));
  expect(verlaufspfeil('Zurück')?.disabled).toBe(true);
  await klicke(verlaufspfeil('Vorwärts'));
  await vi.waitFor(() => expect(liesSpeicherbareNorm()?.gesetz.normgeber).toBe('bund'));
  await klicke(verlaufspfeil('Vorwärts'));
  await vi.waitFor(() => expect(liesSpeicherbareNorm()?.gesetz.kurztitel).toBe('Neuges'));
  expect(verlaufspfeil('Vorwärts')?.disabled).toBe(true);
});

it('neue Auswahl während eines Imports gewinnt; verspäteter Erfolg und Fehler verändern die neue Ansicht nicht', async () => {
  await starten();
  await suche('Neuges');
  await waehleTreffer('Neuges');
  expect(importzeile()?.textContent).toContain('Neuges');
  // Eingabe und Liste bleiben während des Imports bedienbar.
  await suche('Zweitges');
  expect(importzeile()).toBeUndefined();
  await waehleTreffer('Zweitges');
  expect(importzeile()?.textContent).toContain('Zweitges');
  await schliesseAb('Neuges', false);
  expect(text()).not.toContain('Das Gesetz konnte nicht importiert werden.');
  expect(importzeile()?.textContent).toContain('Zweitges');
  await schliesseAb('Zweitges');
  await vi.waitFor(() => expect(text()).toMatch(/^Zweitges§ 1/), { timeout: 2500 });
  expect(importzeile()).toBeUndefined();

  // Installierte Auswahl löst einen laufenden Import ab.
  await klicke(finde('[aria-label="Gesetz oder Norm öffnen"]'));
  importe.delete('Neuges');
  await suche('Neuges', '[data-overlay-art="suche"]');
  await waehleTreffer('Neuges');
  await suche('BGB', '[data-overlay-art="suche"]');
  await waehleTreffer('BGB');
  await vi.waitFor(() => expect(text()).toContain('Ziel de-bund'));
  expect(overlayArten()).toEqual([]);
  await schliesseAb('Neuges');
  expect(text()).toContain('Ziel de-bund');
  expect(text()).not.toMatch(/^Neuges/);
});

it('Importfehler erhält die Trefferliste und die Wiederholung lädt in derselben Trefferzeile', async () => {
  await starten();
  await suche('Neuges');
  const zeile = await findeTreffer('Neuges');
  const bestandspruefung = verzoegereBestandspruefung();
  vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
  try {
    await klicke(zeile);
    await act(async () => vi.advanceTimersByTimeAsync(200));
    expect(importe.has('Neuges')).toBe(false);
    expect(importzeile()).toBeUndefined();
    expect(bannerhost()?.textContent ?? '').not.toContain('Neuges wird geladen');
  } finally {
    vi.useRealTimers();
    await act(async () => bestandspruefung.resolve());
  }
  await vi.waitFor(() => expect(importe.has('Neuges')).toBe(true));
  expect(importzeile()?.textContent).toContain('Neuges');
  expect(bannerhost()?.textContent ?? '').not.toContain('wird importiert');
  await klicke(importzeile());
  expect(native.fetch).toHaveBeenCalledOnce();
  await schliesseAb('Neuges', false);
  // Der Fehler steht als zweite Zeile im Treffer; erneutes Wählen versucht es erneut.
  const fehlertext = 'Das Gesetz konnte nicht importiert werden.';
  await vi.waitFor(() => expect(finde('[data-idx]')?.textContent).toContain(fehlertext));
  expect(finde('[role="status"]')?.textContent).toBe(fehlertext);
  expect(bannerhost()?.textContent ?? '').not.toContain(fehlertext);
  expect(importzeile()).toBeUndefined();
  expect(finde<HTMLInputElement>('input')?.value).toBe('Neuges');
  expect(finde('[data-idx]')?.textContent).toContain('Neuges');
  importe.delete('Neuges');
  await klicke(finde('[data-idx]'));
  await vi.waitFor(() => expect(importe.has('Neuges')).toBe(true));
  expect(importzeile()?.textContent).toContain('Neuges');
  expect(bannerhost()?.textContent ?? '').not.toContain('wird importiert');
  await schliesseAb('Neuges');
  await vi.waitFor(() => expect(text()).toContain('Inhalt Neuges'));
  expect(importzeile()).toBeUndefined();
});

it('eine geänderte Normeingabe desselben Importangebots ersetzt die Wahl und teilt den Abruf', async () => {
  await starten();
  await suche('999 Neuges');
  await waehleTreffer('Neuges');
  expect(importzeile()?.textContent).toContain('Neuges');
  await suche('1 Neuges');
  await klicke(await findeTreffer('Neuges'));
  expect(importzeile()?.textContent).toContain('Neuges');
  // Unveränderte erneute Wahl lässt den laufenden Auftrag weiterlaufen.
  await klicke(importzeile());
  expect(importzeile()?.textContent).toContain('Neuges');
  expect(native.fetch).toHaveBeenCalledOnce();
  await schliesseAb('Neuges');
  await vi.waitFor(() => expect(text()).toMatch(/^Neuges§ 1/));
  await vi.waitFor(() => expect(liesSpeicherbareNorm()?.bezeichnung).toBe('§ 1'));
  expect(text()).not.toContain('die gewünschte Norm im importierten Gesetz nicht gefunden wurde');
  expect(native.fetch).toHaveBeenCalledOnce();
});

it('zeigt den Fehler einer durch Weitertippen ausgefilterten Trefferzeile als Banner', async () => {
  await starten();
  await suche('Neuges');
  await waehleTreffer('Neuges');
  await suche('Zweitges');
  expect(importzeile()).toBeUndefined();
  await schliesseAb('Neuges', false);
  const fehlertext = 'Das Gesetz konnte nicht importiert werden.';
  await vi.waitFor(() => expect(bannerhost()?.textContent ?? '').toContain(fehlertext));
  expect(finde('[data-idx]')?.textContent ?? '').not.toContain(fehlertext);
  // Die Wiederholung im Banner startet den Abruf erneut.
  importe.delete('Neuges');
  await klicke(
    [...(bannerhost()?.querySelectorAll('button') ?? [])].find(
      (knopf) => knopf.textContent === 'Erneut versuchen',
    ),
  );
  await vi.waitFor(() => expect(importe.has('Neuges')).toBe(true));
  expect(bannerhost()?.textContent ?? '').not.toContain(fehlertext);
  await schliesseAb('Neuges');
  await vi.waitFor(() => expect(text()).toContain('Inhalt Neuges'));
});

it.each(['Schließen', 'neue Zielwahl'])(
  'nach %s erscheint für den älteren Import kein Fehlerbanner',
  async (weg) => {
    await starten('lexlata://de-bund/bgb/433');
    await klicke(finde('[aria-label="Gesetz oder Norm öffnen"]'));
    await suche('Neuges', '[data-overlay-art="suche"]');
    await waehleTreffer('Neuges');
    await suche('Zweitges', '[data-overlay-art="suche"]');
    if (weg === 'Schließen')
      await klicke(finde('[data-overlay-art="suche"] [aria-label="Zurück"]'));
    else await waehleTreffer('Zweitges');
    await schliesseAb('Neuges', false);
    for (let i = 0; i < 5; i++) await act(async () => {});
    expect(bannerhost()?.textContent ?? '').not.toContain('nicht importiert werden');
    expect(text()).not.toContain('Erneut versuchen');
  },
);

it.each(['geschlossen', 'abgelöst'])(
  'nennt den Titelbefund eines per Tiefenlink begonnenen, im Öffnen gewählten Imports genau einmal unter „Importiert“ (Öffnung %s)',
  async (weg) => {
    io.dateien.set('resources/nichtamtliche-titel/de-bund/Neuges.xml', '<titel/>');
    const invoke = io.invoke.getMockImplementation();
    io.invoke.mockImplementation(async (name, args) => {
      if (
        name === 'atomar_datei_schreiben' &&
        String(args?.relativerPfad).startsWith('nichtamtliche-titel/')
      )
        throw new Error('Titeldatei gesperrt');
      return invoke?.(name, args);
    });
    await starten('lexlata://de-bund/bgb/433');
    await warm('lexlata://de-bund/neuges/1');
    await vi.waitFor(() => expect(importe.has('Neuges')).toBe(true));
    await klicke(finde('[aria-label="Gesetz oder Norm öffnen"]'));
    await suche('Neuges', '[data-overlay-art="suche"]');
    await klicke(await findeTreffer('Neuges'));
    expect(importzeile()?.textContent).toContain('Neuges');
    if (weg === 'geschlossen')
      await klicke(finde('[data-overlay-art="suche"] [aria-label="Zurück"]'));
    else {
      await suche('BGB', '[data-overlay-art="suche"]');
      await waehleTreffer('BGB');
    }
    await schliesseAb('Neuges');
    await vi.waitFor(() =>
      expect(leseBannerStand().map((banner) => banner.text)).toContainEqual(
        expect.stringContaining('Importiert: Neuges (ohne nichtamtliche Titel).'),
      ),
    );
    await act(async () => warteAufSpeicherBatchAbschluss());
    const titelbefunde = leseBannerStand().filter((banner) =>
      /nichtamtliche/.test(banner.text + JSON.stringify(banner.gliederung ?? '')),
    );
    expect(titelbefunde).toHaveLength(1);
    expect(titelbefunde[0]?.text.match(/nichtamtliche/g)).toHaveLength(1);
    expect(titelbefunde[0]?.text).toContain('Importiert: Neuges');
    expect(io.dateien.get('gesetze/Neuges_de-bund.xml')).toContain('Inhalt Neuges');
    expect(text()).not.toContain('Inhalt Neuges');
  },
);

it('Import, der während der Ausblendung des geschlossenen Overlays endet, navigiert nicht', async () => {
  await starten('lexlata://de-bund/bgb/433');
  const ausgang = finde('[aria-label="Gesetzestext"]');
  await klicke(finde('[aria-label="Gesetz oder Norm öffnen"]'));
  await suche('Neuges', '[data-overlay-art="suche"]');
  await waehleTreffer('Neuges');
  vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
  try {
    await klicke(finde('[data-overlay-art="suche"] [aria-label="Zurück"]'));
    expect(overlayArten()).toEqual([]);
    const auftrag = importe.get('Neuges');
    assert(auftrag);
    await act(async () => auftrag.abschliessen(true));
    for (let i = 0; i < 20; i++) await act(async () => {});
    // Noch in der Ausblendphase: die geschlossene Ebene ist weiterhin eingehängt.
    expect(finde('[data-overlay-schliessend]')).not.toBeNull();
    expect(finde('[aria-label="Gesetzestext"]')).toBe(ausgang);
    expect(text()).toMatch(/^BGB/);
    await act(async () => vi.runAllTimersAsync());
  } finally {
    vi.useRealTimers();
  }
});

it.each([true, false])(
  'ein neuerer fehlschlagender Tiefenlink löst die Importanzeige in der Trefferzeile ab (älterer Erfolg=%s)',
  async (erfolg) => {
    await starten('lexlata://de-bund/bgb/433');
    await klicke(finde('[aria-label="Gesetz oder Norm öffnen"]'));
    await suche('Neuges', '[data-overlay-art="suche"]');
    await waehleTreffer('Neuges');
    await warm('lexlata://de-bund/fehlt/1');
    expect(text()).toContain('Das Linkziel konnte nicht geöffnet werden');
    expect(overlayArten()).toEqual(['suche']);
    expect(importzeile()).toBeUndefined();
    await schliesseAb('Neuges', erfolg);
    expect(importzeile()).toBeUndefined();
    expect(text()).not.toContain('Erneut versuchen');
    expect(overlayArten()).toEqual(['suche']);
    expect(text()).toContain('Ziel de-bund');
  },
);

it('ein älterer erfolgreicher Import lässt die Anzeige eines jüngeren Imports bestehen', async () => {
  await starten();
  await suche('Neuges');
  await waehleTreffer('Neuges');
  await suche('Zweitges');
  await waehleTreffer('Zweitges');
  await schliesseAb('Neuges');
  expect(importzeile()?.textContent).toContain('Zweitges');
  await schliesseAb('Zweitges', false);
  await vi.waitFor(() => expect(text()).toContain('Das Gesetz konnte nicht importiert werden.'));
  expect(importzeile()).toBeUndefined();
});

it('eine frühe Linknavigation bleibt erhalten, während Import und abgelöste Normauflösung enden', async () => {
  const abfrage = ausstehendesPromise<string[]>();
  native.getCurrent.mockReturnValue(abfrage.promise);
  const { default: MobileApp } = await import('./MobileApp');
  await act(async () => dom.root.render(<MobileApp />));
  await vi.waitFor(() => expect(native.getCurrent).toHaveBeenCalled());
  await warm('lexlata://de-bund/bgb/433');
  await act(async () => abfrage.resolve(['lexlata://bund/bgb/1']));
  await vi.waitFor(
    async () => {
      await act(async () => {});
      expect(text()).toContain('Ziel de-bund');
      expect(io.dateien.get('cache/suchverzeichnis.json')).toContain('"abgeglichen":true');
    },
    { timeout: 2500 },
  );
  await klicke(finde('[aria-label="Gesetz oder Norm öffnen"]'));
  await suche('999 Neuges', '[data-overlay-art="suche"]');
  await waehleTreffer('Neuges');

  // Erst speichern lassen, dann wartet der spätere Öffnungsabschluss auf das Suchverzeichnis.
  const lesesperren: Array<() => void> = [];
  io.vorLesen = (pfad) =>
    pfad.endsWith('/cache/suchverzeichnis.json')
      ? new Promise<void>((resolve) => lesesperren.push(resolve))
      : undefined;
  try {
    const auftrag = importe.get('Neuges');
    assert(auftrag);
    await act(async () => auftrag.abschliessen(true));
    await act(async () => vi.waitFor(() => expect(lesesperren.length).toBeGreaterThan(0)));
    await klicke(finde('[data-overlay-art="suche"] [aria-label="Zurück"]'));
    expect(overlayArten()).toEqual([]);
  } finally {
    io.vorLesen = () => undefined;
    await act(async () => lesesperren.splice(0).forEach((freigeben) => freigeben()));
  }
  await vi.waitFor(() => expect(io.dateien.get('cache/suchverzeichnis.json')).toContain('Neuges'));
  expect(text()).not.toContain('Der Sprung zur gewünschten Norm ist fehlgeschlagen');
  expect(text()).toContain('Ziel de-bund');
});

it.each(['Kreuz', 'Wischen', 'Alle löschen'])(
  'Kaltstartimport meldet Fehler nach Ausblenden des Fortschrittsbanners per %s und erlaubt Wiederholung',
  async (schliessweg) => {
    const leseRechteck = HTMLElement.prototype.getBoundingClientRect;
    if (schliessweg === 'Alle löschen') {
      vi.spyOn(HTMLElement.prototype, 'getBoundingClientRect').mockImplementation(function (
        this: HTMLElement,
      ) {
        return this.matches('.mobile-bannerliste')
          ? new DOMRect(0, 0, 390, 1000)
          : leseRechteck.call(this);
      });
    }
    await starten('lexlata://de-bund/neuges/1');
    expect(finde<HTMLInputElement>('input')?.disabled).toBe(false);
    expect(finde('.mobile-seitenleiste [aria-label="Zurück"]')).toBeNull();
    expect(finde('[data-mobile-hauptansicht]')?.hasAttribute('inert')).toBe(false);
    expect(text()).not.toContain('Lädt …');
    expect(text()).toContain('neuges wird importiert');
    await vi.waitFor(() => expect(importe.has('Neuges')).toBe(true));
    if (schliessweg === 'Wischen') {
      await wischeBanner(bannerhost()?.querySelector('[role="status"]'), -90);
    } else if (schliessweg === 'Alle löschen') {
      await act(async () => void zeigeBanner({ art: 'systemfehler', text: 'Zusätzliche Meldung' }));
      await klicke(
        [...dom.host.querySelectorAll('button')].find(
          (knopf) => knopf.textContent === 'Alle löschen',
        ),
      );
    } else {
      await klicke(bannerhost()?.querySelector('[aria-label="Banner schließen"]'));
    }
    expect(text()).not.toContain('neuges wird importiert');
    await schliesseAb('Neuges', false);
    await vi.waitFor(() => expect(text()).toContain('Erneut versuchen'));
    expect(finde('input')).not.toBeNull();
    importe.delete('Neuges');
    await klicke(
      [...dom.host.querySelectorAll('button')].find(
        (knopf) => knopf.textContent === 'Erneut versuchen',
      ),
    );
    await vi.waitFor(() => expect(importe.has('Neuges')).toBe(true));
    expect(text()).toContain('neuges wird importiert');
    await schliesseAb('Neuges');
    await vi.waitFor(() => expect(text()).toContain('Inhalt Neuges'));
    expect(text()).not.toContain('Erneut versuchen');
  },
);

it('blendet nach Schließen des Ladebanners auch den folgenden Importfortschritt aus', async () => {
  await starten();
  const bestandspruefung = verzoegereBestandspruefung();
  vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
  try {
    await warm('lexlata://de-bund/neuges/1');
    await act(async () => vi.advanceTimersByTimeAsync(200));
    expect(bannerhost()?.textContent).toContain('neuges wird geladen');
    await klicke(bannerhost()?.querySelector('[aria-label="Banner schließen"]'));
  } finally {
    vi.useRealTimers();
    await act(async () => bestandspruefung.resolve());
  }
  await vi.waitFor(() => expect(importe.has('Neuges')).toBe(true));
  expect(bannerhost()?.textContent ?? '').not.toContain('neuges wird importiert');
  await schliesseAb('Neuges');
  await vi.waitFor(() => expect(text()).toContain('Inhalt Neuges'));
});

it('ein neuerer Tiefenlink zum selben Gesetz teilt den Startimport und bestätigt nur das aktuelle Normziel', async () => {
  await starten('lexlata://de-bund/neuges/999');
  await warm('lexlata://de-bund/neuges/1');
  expect(importe.size).toBe(1);
  expect(native.fetch).toHaveBeenCalledOnce();
  await schliesseAb('Neuges');
  await vi.waitFor(() => expect(text()).toContain('Inhalt Neuges'));
  expect(text()).not.toContain('Das Linkziel konnte nicht geöffnet werden');
});

it('installierte Auswahl während des Kaltstartimports verdrängt auch ein fehlendes Normziel', async () => {
  await starten('lexlata://de-bund/neuges/999');
  await suche('BGB');
  await waehleTreffer('BGB');
  await vi.waitFor(() => expect(text()).toContain('Ziel de-bund'));
  await schliesseAb('Neuges');
  expect(text()).toContain('Ziel de-bund');
  expect(text()).not.toContain('Das Linkziel konnte nicht geöffnet werden');
  expect(finde('.mobile-seitenleiste [aria-label="Zurück"]:disabled')).not.toBeNull();
});

it.each([
  ['1 Neuges', false],
  ['999 Neuges', true],
])(
  'löst beim importierten Suchtreffer die Anfrage %s im gespeicherten Suchverzeichnis auf',
  async (anfrage, normFehlt) => {
    await starten();
    await suche(anfrage);
    await waehleTreffer('Neuges');
    await schliesseAb('Neuges');
    await vi.waitFor(() => expect(text()).toContain('Inhalt Neuges'));
    expect(text().includes('die gewünschte Norm im importierten Gesetz nicht gefunden wurde')).toBe(
      normFehlt,
    );
  },
);

it('bietet fehlendes Landesrecht mobil an und öffnet die gewünschte Norm nach dem Import', async () => {
  const invoke = io.invoke.getMockImplementation();
  io.invoke.mockImplementation(async (name, args) => {
    if (name === 'lade_gesetz_html_bw') {
      return '<html><head><title>Landesrecht BW - LBO | Landesnorm Baden-Württemberg | Gesamtausgabe | Landesbauordnung (LBO) vom 1. Januar 2000 | gültig ab: 2000-01-01</title></head><body><div class="docLayoutText"><h4 style="font-family: Arial">§ 1 Erste Norm</h4><p>Erste Regelung</p><h4 style="font-family: Arial">§ 2 Zielnorm</h4><p>Zweite Regelung</p></div></body></html>';
    }
    return invoke?.(name, args);
  });
  document.body.append(dom.host);
  try {
    await starten();
    await suche('2 LBO');
    await klicke(await findeTreffer('LBO'));
    await vi.waitFor(async () => {
      await act(async () => {});
      expect(finde('[data-xml-id="2"]')?.textContent).toContain('Zielnorm');
      expect(finde('[data-xml-id="2"] [style*="var(--aktiv-element)"]')).toBeTruthy();
    });
  } finally {
    dom.host.remove();
  }
  // rufeBefehl reicht ein leeres drittes Argument (Aufrufoptionen) an invoke weiter.
  const bwAbrufe = io.invoke.mock.calls.filter(([name]) => name === 'lade_gesetz_html_bw');
  expect(bwAbrufe.map(([, argumente]) => argumente)).toEqual([{ kuerzel: 'lbo' }]);
  expect(io.dateien.get('gesetze/LBO_de-bw.xml')).toContain('Zweite Regelung');
});

it('protokolliert die genaue Ursache eines gescheiterten Landesrecht-Imports, ohne den Banner zu ändern', async () => {
  const fehlerausgabe = vi.spyOn(console, 'error').mockImplementation(() => {});
  const invoke = io.invoke.getMockImplementation();
  io.invoke.mockImplementation(async (name, args) => {
    if (name === 'lade_gesetz_html_bw')
      throw 'Der Link zum Gesamtausgabe-Tab ist nicht rechtzeitig erschienen.';
    return invoke?.(name, args);
  });
  await starten();
  await suche('LBO');
  await klicke(await findeTreffer('LBO'));
  await vi.waitFor(() => expect(text()).toContain('Das Gesetz konnte nicht importiert werden.'));
  expect(text()).not.toContain('Gesamtausgabe-Tab');
  const protokoll = fehlerausgabe.mock.calls.map((aufruf) => aufruf.join(' '));
  expect(protokoll).toContainEqual(
    expect.stringMatching(
      /LBO.*download.*Der Link zum Gesamtausgabe-Tab ist nicht rechtzeitig erschienen\./,
    ),
  );
  // Als Text, damit Android-logcat (Tauri/Console) die Meldung nicht als [object Object] zeigt.
  expect(
    fehlerausgabe.mock.calls.some(
      (aufruf) =>
        aufruf.every((teil) => typeof teil === 'string') &&
        aufruf.join(' ').includes('Gesamtausgabe-Tab'),
    ),
  ).toBe(true);
});

it('importiert das fehlende Gesetz bei Antippen eines fremden Normverweises', async () => {
  const datei = 'gesetze/BGB_de-bund.xml';
  const xml = io.dateien.get(datei);
  assert(typeof xml === 'string');
  io.dateien.set(
    datei,
    xml.replace(
      'Anfang de-bund',
      '<verweis gesetz="Neuges" normgeber="de-bund" norm="§ 1">Zielimport</verweis>',
    ),
  );
  await starten('lexlata://de-bund/bgb/1');
  const link = [...dom.host.querySelectorAll('span')].find(
    (element) => element.textContent === 'Zielimport' && element.onclick,
  );
  await klicke(link);
  await vi.waitFor(() => expect(importe.has('Neuges'), text()).toBe(true));
  expect(text()).toContain('Neuges wird importiert');
  await schliesseAb('Neuges');
  await vi.waitFor(() => expect(text()).toMatch(/^Neuges§ 1/));
  await vi.waitFor(() => expect(liesSpeicherbareNorm()?.bezeichnung).toBe('§ 1'));
});

it('zeigt das importierte Gesetz und unterscheidet ein nicht vorbereitetes Suchverzeichnis', async () => {
  await starten();
  await suche('1 Neuges');
  await waehleTreffer('Neuges');
  let gesetzGespeichert = false;
  io.vorLesen = (pfad) => {
    if (
      pfad.endsWith('/gesetze/Neuges_de-bund.xml') &&
      io.dateien.get('cache/suchverzeichnis.json')?.includes('Neuges')
    )
      gesetzGespeichert = true;
    if (gesetzGespeichert && pfad.endsWith('/cache/suchverzeichnis.json'))
      return Promise.reject(new Error('Suchverzeichnis vorübergehend nicht lesbar'));
  };
  try {
    const auftrag = importe.get('Neuges');
    assert(auftrag);
    await act(async () => auftrag.abschliessen(true));
    await vi.waitFor(() =>
      expect(text()).toContain('die Suche noch nicht vorbereitet werden konnte'),
    );
    expect(text()).toMatch(/^Neuges§ 1/);
  } finally {
    io.vorLesen = () => undefined;
  }
});

const verlaufspfeil = (name: 'Zurück' | 'Vorwärts') =>
  finde<HTMLButtonElement>(`.mobile-seitenleiste [aria-label="${name}"]`);
const warteLesefrist = (ms: number) => act(async () => vi.advanceTimersByTimeAsync(ms));

it('lässt die Lesefrist bei einem gewöhnlichen Import in der sichtbaren Textansicht weiterlaufen', async () => {
  await starten('lexlata://de-bund/bgb/433');
  await warm('lexlata://de-bund/bgb/1');
  await klicke(verlaufspfeil('Zurück'));
  vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
  try {
    await klicke(finde('[data-xml-id="p1"] [data-scroll-koerper]'));
    await warteLesefrist(40_000);
    await warm('lexlata://de-bund/neuges/1');
    expect(text()).toContain('neuges wird importiert');
    expect(importe.has('Neuges')).toBe(true);
    expect(verlaufspfeil('Vorwärts')?.disabled).toBe(false);
    await warteLesefrist(19_999);
    expect(verlaufspfeil('Vorwärts')?.disabled).toBe(false);
    await warteLesefrist(1);
    expect(liesSpeicherbareNorm()?.bezeichnung).toBe('§ 1');
    expect(verlaufspfeil('Vorwärts')?.disabled).toBe(true);
  } finally {
    vi.useRealTimers();
    await schliesseAb('Neuges', false);
  }
});

it('pausiert die Lesefrist beim Verlaufsimport, nach Fehler beginnt sie neu und eine gültige Wiederholung pausiert sie erneut', async () => {
  await starten('lexlata://de-bund/bgb/433');
  await warm('lexlata://de-bund/zweitges/1');
  await vi.waitFor(() => expect(importe.has('Zweitges')).toBe(true));
  await schliesseAb('Zweitges');
  await vi.waitFor(() => expect(text()).toContain('Inhalt Zweitges'));
  await klicke(verlaufspfeil('Zurück'));

  const datei = [...io.dateien.keys()].find((pfad) => /^gesetze\/zweitges_.*\.xml$/i.test(pfad));
  assert(datei);
  io.dateien.delete(datei);
  await act(async () => {
    for (const empfangen of io.listener.get('gesetze-geaendert') ?? [])
      empfangen({ payload: [{ kurztitel: 'Zweitges', normgeber: 'de-bund' }] });
  });
  importe.delete('Zweitges');
  vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
  try {
    await klicke(finde('[data-xml-id="p1"] [data-scroll-koerper]'));
    await warteLesefrist(40_000);
    await klicke(verlaufspfeil('Vorwärts'));
    expect(importe.has('Zweitges')).toBe(true);
    await warteLesefrist(65_000);
    expect(verlaufspfeil('Vorwärts')?.disabled).toBe(false);
    const fehlversuch = importe.get('Zweitges');
    assert(fehlversuch);
    await act(async () => fehlversuch.abschliessen(false));
    expect(liesSpeicherbareNorm()?.gesetz.kurztitel).toBe('BGB');
    expect(text()).toContain('Erneut versuchen');
    expect(verlaufspfeil('Vorwärts')?.disabled).toBe(false);
    await warteLesefrist(59_999);
    expect(verlaufspfeil('Vorwärts')?.disabled).toBe(false);
    const wiederholen = [...dom.host.querySelectorAll('button')].find(
      (knopf) => knopf.textContent === 'Erneut versuchen',
    );
    importe.delete('Zweitges');
    await klicke(wiederholen);
    expect(importe.has('Zweitges')).toBe(true);
    await warteLesefrist(65_000);
    expect(verlaufspfeil('Vorwärts')?.disabled).toBe(false);
    expect(liesSpeicherbareNorm()?.bezeichnung).toBe('§ 1');
  } finally {
    vi.useRealTimers();
  }
  await schliesseAb('Zweitges');
  expect(text()).toContain('Inhalt Zweitges');
  expect(verlaufspfeil('Vorwärts')?.disabled).toBe(true);
});

it('sperrt Moduswechsel der Suchebene während eines laufenden Imports', async () => {
  await starten('lexlata://de-bund/bgb/433');
  await klicke(finde('[aria-label="Gesetz oder Norm öffnen"]'));
  const ebene = '[data-overlay-art="suche"]';
  const id = finde(ebene)?.dataset.overlayId;
  await suche('Neuges', ebene);
  await waehleTreffer('Neuges');
  expect(importzeile()?.textContent).toContain('Neuges');
  const volltextKnopf = () => finde(`${ebene} [role="group"] button[aria-pressed="false"]`);
  await klicke(volltextKnopf());
  // Auch das Hardware-Kürzel bleibt während des Imports wirkungslos.
  await drueckeMobileTaste('F', { metaKey: true, shiftKey: true });
  expect(finde(`${ebene} [role="dialog"]`)?.getAttribute('aria-label')).not.toBe('Volltextsuche');
  expect(importzeile()?.textContent).toContain('Neuges');
  await schliesseAb('Neuges', false);
  await vi.waitFor(() => expect(importzeile()).toBeUndefined());
  await klicke(volltextKnopf());
  expect(finde(`${ebene} [role="dialog"]`)?.getAttribute('aria-label')).toBe('Volltextsuche');
  expect(finde<HTMLInputElement>(`${ebene} input`)?.value).toBe('Neuges');
  expect(finde(ebene)?.dataset.overlayId).toBe(id);
  expect(overlayArten()).toEqual(['suche']);
});
