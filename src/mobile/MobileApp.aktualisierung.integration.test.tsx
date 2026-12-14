// @vitest-environment jsdom
// Prüft die Aktualisierung über Menü, Tastatur und den mobilen Overlay-Stapel.
import { act } from 'react';
import { zipSync, strToU8 } from 'fflate';
import { afterEach, assert, beforeEach, expect, it, vi } from 'vitest';
import { io } from '@/test/einfuehrung/einfuehrungNativeAttrappe';
import { emrkFixture, importindexFixture } from '@/test/import/europaImportFixtures';
import {
  drueckeMobileTaste,
  mobileAppTestumgebung,
  offeneOverlayArten,
  tippe,
  verlasseEingabe,
} from '@/test/mobile/mobileAppTestumgebung';

import { warteAufSpeicherBatchAbschluss } from '@/lib/persistenz/gesetz/gesetz.index';
import { initialisiereMarkierungen } from '@/lib/markierungen/markierungskonflikte/markierungskonflikte.index';

const nativ = vi.hoisted(() => ({ getCurrent: vi.fn(), fetch: vi.fn() }));
vi.mock('@tauri-apps/api/path', () => ({
  join: async (...teile: string[]) => teile.join('/'),
  resolveResource: async (pfad: string) => pfad,
}));
vi.mock('@tauri-apps/plugin-os', () => ({ platform: () => 'ios' }));
vi.mock('@tauri-apps/plugin-deep-link', () => ({ getCurrent: nativ.getCurrent }));
vi.mock('@tauri-apps/plugin-http', () => ({ fetch: nativ.fetch }));

const { dom, starten } = mobileAppTestumgebung(nativ);
const arten = () => offeneOverlayArten(dom.host);
const aktiv = (art: string) =>
  dom.host.querySelector<HTMLElement>(
    `[data-overlay-art="${art}"]:not([data-overlay-schliessend])`,
  );
function mitText<T extends HTMLElement>(wurzel: ParentNode, selektor: string, text: string) {
  return [...wurzel.querySelectorAll<T>(selektor)].find(
    (element) => element.textContent?.replaceAll(' ', ' ').trim() === text,
  );
}
const knopf = (wurzel: ParentNode, text: string) =>
  mitText<HTMLButtonElement>(wurzel, 'button', text);

const datenbankhaken = (wurzel: ParentNode) =>
  [...wurzel.querySelectorAll('label')]
    .find((label) => label.textContent?.includes('über die LexLata-Datenbank aktualisieren'))
    ?.querySelector<HTMLInputElement>('input[type="checkbox"]');

async function klicke(element: HTMLElement | null | undefined) {
  assert(element);
  await act(async () => element.click());
}
async function oeffneAusMenue() {
  await klicke(dom.host.querySelector<HTMLElement>('[aria-label="Menü"]'));
  const menue = aktiv('menue');
  assert(menue);
  await klicke(mitText<HTMLElement>(menue, '[role="button"]', 'Gesetze aktualisieren'));
  const ansicht = aktiv('aktualisieren');
  assert(ansicht);
  await vi.waitFor(() => expect(knopf(ansicht, 'Alle aktualisieren')?.disabled).toBe(false));
  return ansicht;
}

const vermerk = 'Zuletzt geändert durch ein sehr ausführlich bezeichnetes Änderungsgesetz';
beforeEach(() => {
  nativ.fetch.mockReset();
  // Die Fälle betreffen den Direktweg; Datenbankfälle setzen das Intervall ausdrücklich.
  localStorage.setItem('lexlata.datenbankAktualisierungsintervall', 'nie');
  dom.host.ownerDocument.body.append(dom.host);
  io.dateien.set(
    'gesetze/BGB_de-bund.xml',
    `<gesetz><infos><kurztitel>BGB</kurztitel><langtitel>Bürgerliches Gesetzbuch</langtitel><stand><aenderungsvermerk>${vermerk}</aenderungsvermerk></stand><normgeber>de-bund</normgeber><quellabrufzeit>2020-01-01T00:00:00Z</quellabrufzeit></infos><inhalt><norm id="p1"><bezeichnung>§ 1</bezeichnung><text>Anfang</text></norm></inhalt></gesetz>`,
  );
  for (const titel of ['GG', 'Fehlt']) {
    io.dateien.set(
      `gesetze/${titel}_de-bund.xml`,
      `<gesetz><infos><kurztitel>${titel}</kurztitel><normgeber>de-bund</normgeber><quellabrufzeit>2020-01-01T00:00:00Z</quellabrufzeit></infos><inhalt><norm id="p1"><bezeichnung>§ 1</bezeichnung><text>Text</text></norm></inhalt></gesetz>`,
    );
  }
  io.dateien.set(
    'resources/importindizes/de-bund.xml',
    importindexFixture(
      'de-bund',
      ['BGB', 'GG']
        .map(
          (titel) =>
            `<gesetz><kurztitel>${titel}</kurztitel><langtitel>Gesetz</langtitel><abrufkennung>${titel}</abrufkennung></gesetz>`,
        )
        .join(''),
    ),
  );
  const invoke = io.invoke.getMockImplementation();
  io.invoke.mockImplementation(async (name, args) => {
    if (name === 'import_aktualisierung_starten') return args?.vorgangskennung;
    if (name === 'import_aktualisierung_beenden' || name === 'datei_sperre_unterbrechen') return;
    return invoke?.(name, args);
  });
});
afterEach(() => dom.host.remove());

it('legt Suchfeld und scrollende Aktionen auseinander und bewahrt die Ansicht unter weiteren Infos', async () => {
  await starten();
  const ansicht = await oeffneAusMenue();
  const suche = ansicht.querySelector('input');
  const scrollbar = ansicht.querySelector<HTMLElement>('.mobile-suchtreffer-scroll');
  assert(suche && scrollbar);
  const infos = knopf(ansicht, 'Weitere Infos');
  assert(infos);
  expect(document.activeElement).not.toBe(suche);
  expect(scrollbar.contains(suche)).toBe(false);
  expect(scrollbar.contains(knopf(ansicht, 'Alle aktualisieren') ?? null)).toBe(true);
  expect(scrollbar.contains(infos)).toBe(true);
  expect(scrollbar.textContent).toContain(vermerk);
  expect(scrollbar.textContent).not.toContain('Bürgerliches Gesetzbuch');
  expect(scrollbar.textContent).not.toContain('steht nicht im Importindex');
  expect(scrollbar.textContent).not.toContain('Quelle:');

  await tippe(suche, 'Bürgerliches');
  expect(knopf(ansicht, '1 Gesetz aktualisieren')?.disabled).toBe(false);
  expect(knopf(ansicht, 'Aktualisieren')).toBeDefined();
  scrollbar.scrollTop = 90;
  suche.focus();
  await act(async () => {
    scrollbar.dispatchEvent(new WheelEvent('wheel', { bubbles: true, deltaY: 10 }));
    scrollbar.scrollTop = 105;
    scrollbar.dispatchEvent(new Event('scroll'));
  });
  expect(document.activeElement).not.toBe(suche);
  await klicke(infos);
  expect(arten()).toEqual(['menue', 'aktualisieren', 'aktualisierungsinfos']);
  expect(aktiv('aktualisierungsinfos')?.textContent).toContain(
    '1 Gesetz steht nicht im Importindex',
  );
  expect(aktiv('aktualisierungsinfos')?.textContent).toContain('Quelle: gesetze-im-internet.de');
  expect(ansicht.closest('[inert]')).not.toBeNull();
  expect(await drueckeMobileTaste('r', { metaKey: true })).toBe(false);
  await drueckeMobileTaste('Escape');
  expect(suche.value).toBe('Bürgerliches');
  expect(scrollbar.scrollTop).toBe(105);
  expect(document.activeElement).toBe(infos);

  await tippe(suche, 'unerwartet-selten');
  expect(knopf(ansicht, '0 Gesetze aktualisieren')?.disabled).toBe(true);
  expect(scrollbar.textContent).toContain('Keine Treffer.');
  expect(nativ.fetch).not.toHaveBeenCalled();
});

it('beansprucht Cmd+R nur ohne fokussierte Eingabe und außerhalb der Komposition', async () => {
  await starten();
  await vi.waitFor(() => expect(dom.host.querySelector('[aria-label="Menü"]')).not.toBeNull());
  // Das Suchfeld der Hauptansicht ist nach dem Start fokussiert und behält Cmd+R.
  const suchfeld = dom.host.querySelector('input');
  expect(document.activeElement).toBe(suchfeld);
  expect(await drueckeMobileTaste('r', { metaKey: true })).toBe(false);
  await verlasseEingabe();
  expect(await drueckeMobileTaste('r', { ctrlKey: true })).toBe(false);
  expect(await drueckeMobileTaste('r', { metaKey: true, isComposing: true })).toBe(false);
  expect(await drueckeMobileTaste('r', { metaKey: true })).toBe(true);
  const ansicht = aktiv('aktualisieren');
  assert(ansicht);
  expect(await drueckeMobileTaste('r', { metaKey: true })).toBe(true);
  expect(aktiv('aktualisieren')).toBe(ansicht);
  ansicht.querySelector('input')?.focus();
  expect(await drueckeMobileTaste('r', { metaKey: true })).toBe(false);
  expect(nativ.fetch).not.toHaveBeenCalled();
  await drueckeMobileTaste('Escape');
  expect(arten()).toEqual([]);
});

it('erhält den Sammelauftrag nach Schließen, öffnet ihn per Kürzel erneut und bricht ihn sichtbar ab', async () => {
  const netzsignale: AbortSignal[] = [];
  nativ.fetch.mockImplementation(
    (_url, optionen: { signal: AbortSignal }) =>
      new Promise((_aufloesen, ablehnen) => {
        const { signal } = optionen;
        netzsignale.push(signal);
        signal.addEventListener('abort', () => ablehnen(signal.reason), { once: true });
      }),
  );
  await starten();
  const ansicht = await oeffneAusMenue();
  const suche = ansicht.querySelector('input');
  assert(suche);
  await tippe(suche, 'BGB');
  await klicke(datenbankhaken(ansicht));
  expect(datenbankhaken(ansicht)?.checked).toBe(false);
  await klicke(knopf(ansicht, '1 Gesetz aktualisieren'));
  await vi.waitFor(() => expect(nativ.fetch).toHaveBeenCalledOnce());
  expect(nativ.fetch.mock.calls[0]?.[0]).toContain('/bgb/');
  expect(ansicht.querySelector('[role="status"]')?.textContent).toContain('0 von 1');
  expect(ansicht.querySelector('progress, [role="progressbar"]')).toBeNull();
  expect(ansicht.textContent).not.toContain('Zuletzt geprüft:');
  await klicke(ansicht.querySelector<HTMLElement>('[aria-label="Zurück"]'));
  expect(arten()).toEqual(['menue']);
  expect(netzsignale[0]?.aborted).toBe(false);

  expect(await drueckeMobileTaste('r', { metaKey: true })).toBe(true);
  const wieder = aktiv('aktualisieren');
  assert(wieder);
  expect(await drueckeMobileTaste('r', { metaKey: true })).toBe(true);
  expect(aktiv('aktualisieren')).toBe(wieder);
  await klicke(knopf(wieder, 'Aktualisierung abbrechen'));
  await vi.waitFor(() => expect(wieder.textContent).toContain('Aktualisierung abgebrochen'));
  expect(wieder.textContent).toContain('Zuletzt geprüft:');
  expect(netzsignale[0]?.aborted).toBe(true);
  expect(nativ.fetch).toHaveBeenCalledOnce();
  expect(arten()).toEqual(['menue', 'aktualisieren']);
});

it('bricht die Sammelaktion mit gesetztem Datenbankhaken ohne Gesetzesabruf ab, wenn der Datenbankindex fehlt', async () => {
  const fehler = vi.spyOn(console, 'error').mockImplementation(() => {});
  await starten();
  const ansicht = await oeffneAusMenue();
  expect(datenbankhaken(ansicht)?.checked).toBe(true);
  await klicke(knopf(ansicht, 'Alle aktualisieren'));
  await vi.waitFor(() =>
    expect(ansicht.textContent).toContain('Die LexLata-Datenbank ist derzeit nicht erreichbar.'),
  );
  expect(ansicht.textContent).toContain('entfernen Sie den Haken');
  // Nur der gescheiterte Indexabruf, kein Gesetzesabruf.
  expect(nativ.fetch.mock.calls.map(([url]) => url)).toEqual([
    'https://raw.githubusercontent.com/lexlata/gesetze/main/datenbankindex.xml',
  ]);
  expect(knopf(ansicht, 'Alle aktualisieren')?.disabled).toBe(false);
  fehler.mockRestore();
});

it('P30-A1: startet mit den Standardwerten die Datenbankautomatik mit genau einem Indexabruf', async () => {
  localStorage.removeItem('lexlata.datenbankAktualisierungsintervall');
  const invoke = io.invoke.getMockImplementation();
  io.invoke.mockImplementation(async (name, args) =>
    name === 'import_aktualisierung_automatisch_starten'
      ? args?.vorgangskennung
      : invoke?.(name, args),
  );
  const fehler = vi.spyOn(console, 'error').mockImplementation(() => {});
  nativ.fetch.mockRejectedValue(new Error('offline'));
  await starten();
  await vi.waitFor(() => expect(nativ.fetch).toHaveBeenCalled());
  expect(nativ.fetch.mock.calls[0]?.[0]).toBe(
    'https://raw.githubusercontent.com/lexlata/gesetze/main/datenbankindex.xml',
  );
  fehler.mockRestore();
});

it('P30-A1/A3: blendet bei ausgeschalteter LexLata-Datenbank den Haken aus und ruft keinen Index ab', async () => {
  localStorage.setItem('lexlata.datenbankVerwenden', 'false');
  localStorage.setItem('lexlata.datenbankAktualisierungsintervall', 'stuendlich');
  localStorage.setItem('lexlata.direktAktualisierungsintervall', 'nie');
  nativ.fetch.mockRejectedValue(new Error('offline'));
  await starten();
  const ansicht = await oeffneAusMenue();
  expect(datenbankhaken(ansicht)).toBeUndefined();
  await klicke(knopf(ansicht, 'Alle aktualisieren'));
  await vi.waitFor(() => expect(knopf(ansicht, 'Alle aktualisieren')?.disabled).toBe(false));
  expect(nativ.fetch.mock.calls.map(([url]) => String(url))).not.toContainEqual(
    expect.stringContaining('lexlata/gesetze'),
  );
  expect(nativ.fetch).toHaveBeenCalled();
  expect(localStorage.getItem('lexlata.datenbankAktualisierungsintervall')).toBe('stuendlich');
});

it('zeigt den Indexfehler und sperrt Aktualisierungen, wenn der Index unlesbar bleibt', async () => {
  io.dateien.set('importindizes/de-bund.xml', '<defekt/>');
  io.dateien.set('resources/importindizes/de-bund.xml', '<defekt/>');
  await starten();
  await verlasseEingabe();
  expect(await drueckeMobileTaste('r', { metaKey: true })).toBe(true);
  const ansicht = aktiv('aktualisieren');
  assert(ansicht);
  await vi.waitFor(() =>
    expect(ansicht.textContent).toContain('Der Importindex konnte nicht gelesen werden.'),
  );
  expect(knopf(ansicht, 'Alle aktualisieren')?.disabled).toBe(true);
  expect(knopf(ansicht, 'Aktualisieren')).toBeUndefined();
  expect(nativ.fetch).not.toHaveBeenCalled();
});

it('meldet den Einzelabbruch lokal unter Weitere Infos, den verdeckten Abschluss als Banner', async () => {
  let netzsignal: AbortSignal | undefined;
  let ablehnen!: (ursache: unknown) => void;
  nativ.fetch.mockImplementation(
    (_url, { signal }: { signal: AbortSignal }) =>
      new Promise((_aufloesen, reject) => {
        ablehnen = reject;
        netzsignal = signal;
      }),
  );
  await starten();
  const ansicht = await oeffneAusMenue();
  const suche = ansicht.querySelector('input');
  assert(suche);
  await tippe(suche, 'BGB');
  await klicke(knopf(ansicht, 'Aktualisieren'));
  await vi.waitFor(() => expect(nativ.fetch).toHaveBeenCalledOnce());
  const abbrechen = ansicht.querySelector<HTMLButtonElement>(
    '[aria-label="Aktualisierung von BGB abbrechen"]',
  );
  assert(abbrechen);
  expect(abbrechen.style.color).toBe('var(--akzent-warnung)');
  expect(abbrechen.style.minHeight).toBe('44px');
  await klicke(abbrechen);
  expect(netzsignal?.aborted).toBe(true);
  await klicke(knopf(ansicht, 'Weitere Infos'));
  await act(async () => ablehnen(netzsignal?.reason));
  await vi.waitFor(() => expect(ansicht.textContent).toContain('Abgebrochen'));
  const banner = () => dom.host.querySelector('.mobile-bannerstapel')?.textContent ?? '';
  expect(banner()).not.toContain('Aktualisierung abgebrochen');
  await drueckeMobileTaste('Escape');

  const wiederholen = ansicht.querySelector<HTMLButtonElement>(
    '[aria-label="BGB erneut aktualisieren"]',
  );
  assert(wiederholen);
  expect(wiederholen.style.width).toBe('44px');
  expect(wiederholen.style.height).toBe('44px');
  await klicke(wiederholen);
  await vi.waitFor(() => expect(nativ.fetch).toHaveBeenCalledTimes(2));
  await drueckeMobileTaste('Escape');
  await act(async () => ablehnen(new Error('Netz nicht erreichbar')));
  await vi.waitFor(() => expect(banner()).toContain('BGB'));
  expect(arten()).toEqual(['menue']);

  await drueckeMobileTaste('r', { metaKey: true });
  const wieder = aktiv('aktualisieren');
  assert(wieder);
  expect(wieder.querySelector('[aria-label="BGB erneut aktualisieren"]')).not.toBeNull();
  await klicke(wieder.querySelector<HTMLElement>('[aria-label="Zurück"]'));
  expect(arten()).toEqual(['menue']);
  await drueckeMobileTaste('r', { metaKey: true });
  const neu = aktiv('aktualisieren');
  assert(neu);
  expect(neu.querySelector('[aria-label$="erneut aktualisieren"]')).toBeNull();
  expect(knopf(neu, 'Aktualisieren')).toBeDefined();
});

it('startet Automatik nach Bestandsbereitschaft ohne Overlay und bricht die Quellenprüfung sichtbar ab', async () => {
  const invoke = io.invoke.getMockImplementation();
  io.invoke.mockImplementation(async (name, args) =>
    name === 'import_aktualisierung_automatisch_starten'
      ? args?.vorgangskennung
      : invoke?.(name, args),
  );
  let netzsignal: AbortSignal | undefined;
  let verwerfeAbruf!: (ursache: unknown) => void;
  nativ.fetch.mockImplementation(
    (_url, { signal }: { signal: AbortSignal }) =>
      new Promise((_aufloesen, ablehnen) => {
        netzsignal = signal;
        verwerfeAbruf = ablehnen;
      }),
  );
  await starten();
  await vi.waitFor(() => expect(nativ.fetch).toHaveBeenCalledOnce());
  expect(nativ.fetch.mock.calls[0]?.[0]).toContain('/gii-toc.xml');
  expect(arten()).toEqual([]);
  await verlasseEingabe();
  expect(await drueckeMobileTaste('r', { metaKey: true })).toBe(true);
  const ansicht = aktiv('aktualisieren');
  assert(ansicht);
  expect(ansicht.querySelector('[role="status"]')?.textContent).toContain(
    'Aktualisierung wird vorbereitet',
  );
  await klicke(knopf(ansicht, 'Aktualisierung abbrechen'));
  expect(knopf(ansicht, 'Wird abgebrochen …')?.disabled).toBe(true);
  expect(netzsignal?.aborted).toBe(true);
  await klicke(knopf(ansicht, 'Weitere Infos'));
  await act(async () => verwerfeAbruf(netzsignal?.reason));
  await vi.waitFor(() => expect(ansicht.textContent).toContain('Aktualisierung abgebrochen'));
  expect(dom.host.querySelector('.mobile-bannerstapel')?.textContent ?? '').not.toContain(
    'Aktualisierung abgebrochen',
  );
  expect(nativ.fetch).toHaveBeenCalledOnce();
  expect(localStorage.getItem('lexlata.direktAktualisierungsintervall')).toBeNull();
});

it('übernimmt die automatisch geänderte aktive Fassung und behält bei unveränderter Prüfung die Textansicht', async () => {
  const invoke = io.invoke.getMockImplementation();
  io.invoke.mockImplementation(async (name, args) => {
    if (name === 'import_aktualisierung_automatisch_starten') return args?.vorgangskennung;
    if (name === 'pruefvorgang_registrieren') return 'pruefung';
    if (name === 'pruefvorgang_wiederholung_uebernehmen') return false;
    if (name.startsWith('pruefvorgang_'))
      return { offeneQuellen: 0, offenePruefungen: 0, vollbedarf: false };
    return invoke?.(name, args);
  });
  const pfad = 'gesetze/BGB_de-bund.xml';
  const neueFassung =
    '<dokumente doknr="G001"><norm doknr="G001"><metadaten><jurabk>BGB</jurabk><langue>Bürgerliches Gesetzbuch</langue></metadaten></norm><norm doknr="N001"><metadaten><enbez>§ 1</enbez></metadaten><textdaten><text><Content><P>Geänderter Gesetzestext.</P></Content></text></textdaten></norm></dokumente>';
  const zip = zipSync({ 'bgb.xml': strToU8(neueFassung) });
  let liefereFassung!: () => void;
  const ersteLieferung = new Promise<void>((loeseAuf) => {
    liefereFassung = loeseAuf;
  });
  const lieferungen: string[] = [];
  nativ.fetch.mockImplementation(async (url: string) => {
    if (url.endsWith('gii-toc.xml')) return new Response(null);
    if (!url.includes('/bgb/')) return { ok: false, status: 404 };
    lieferungen.push(url);
    await ersteLieferung;
    return { ok: true, arrayBuffer: async () => zip.buffer };
  });
  io.dateien.set(
    'resources/importindizes/de-bund.xml',
    importindexFixture(
      'de-bund',
      '<gesetz><kurztitel>BGB</kurztitel><langtitel>Bürgerliches Gesetzbuch</langtitel><abrufkennung>bgb</abrufkennung></gesetz>',
    ),
  );
  initialisiereMarkierungen();
  io.dateien.set('resources/europa/EMRK_europarat.xml', emrkFixture);
  io.dateien.set('resources/europa/europaKuratiert.json', '[]');
  localStorage.setItem('lexlata.nachbereitungBeiImport', 'aus');
  await starten('lexlata://de-bund/bgb/1');
  await vi.waitFor(() => expect(dom.host.textContent).toContain('Anfang'));
  await vi.waitFor(() => expect(lieferungen).toHaveLength(1));
  expect(arten()).toEqual([]);
  await verlasseEingabe();
  expect(await drueckeMobileTaste('r', { metaKey: true })).toBe(true);
  const ansicht = aktiv('aktualisieren');
  const suche = ansicht?.querySelector('input');
  assert(ansicht && suche);
  await tippe(suche, 'keine Treffer');
  expect(ansicht.querySelector('[role="status"]')?.textContent).toContain(
    '0 von 1 Gesetzen geprüft',
  );
  expect(knopf(ansicht, 'Aktualisierung abbrechen')?.disabled).toBe(false);
  await drueckeMobileTaste('Escape');
  await act(async () => liefereFassung());
  await vi.waitFor(() => expect(dom.host.textContent).toContain('Geänderter Gesetzestext.'));
  const textbereich = dom.host.querySelector('[aria-label="Gesetzestext"]');
  expect(textbereich).not.toBeNull();
  expect(arten()).toEqual([]);
  const banner = () => dom.host.querySelector('.mobile-bannerstapel')?.textContent ?? '';
  expect(banner()).toContain('BGB automatisch aktualisiert.');

  const sichtbar = vi.spyOn(document, 'visibilityState', 'get').mockReturnValue('hidden');
  const vorher = io.dateien.get(pfad);
  // Die zweite, fällige Prüfung hat denselben Inhalt, aber einen späteren Prüfzeitpunkt.
  vi.useFakeTimers({ toFake: ['Date'] });
  vi.setSystemTime(new Date('2099-01-01'));
  // Eine leere Liste meldet nur gepflegte Verzeichnismetadaten, keine Inhaltsänderung.
  const broadcastZahl = () =>
    io.emitTo.mock.calls.filter(
      ([, name, betroffene]) =>
        name === 'gesetze-geaendert' && Array.isArray(betroffene) && betroffene.length > 0,
    ).length;
  const broadcastsVorher = broadcastZahl();
  try {
    await act(async () => void document.dispatchEvent(new Event('visibilitychange')));
    sichtbar.mockReturnValue('visible');
    await act(async () => void document.dispatchEvent(new Event('visibilitychange')));
    await vi.waitFor(() => expect(lieferungen).toHaveLength(2));
    await vi.waitFor(() => expect(io.dateien.get(pfad)).not.toBe(vorher));
    // Der Speicherbatch schließt erst nach seiner Nachlauffrist ab; sonst pflegte
    // er das Suchverzeichnis des folgenden Tests mit diesem Gesetzesstand.
    await act(() => warteAufSpeicherBatchAbschluss());
    expect(broadcastZahl()).toBe(broadcastsVorher);
    expect(dom.host.querySelector('[aria-label="Gesetzestext"]')).toBe(textbereich);
    expect(banner()).not.toContain('Keine Neuerungen');
    expect(arten()).toEqual([]);
  } finally {
    sichtbar.mockRestore();
    vi.useRealTimers();
  }
});

it('überspringt eine unerreichbare Quelle ohne Abschlussbanner und gibt den Vorgang frei', async () => {
  const invoke = io.invoke.getMockImplementation();
  io.invoke.mockImplementation(async (name, args) =>
    name === 'import_aktualisierung_automatisch_starten'
      ? args?.vorgangskennung
      : invoke?.(name, args),
  );
  nativ.fetch.mockRejectedValue(new Error('Netz nicht erreichbar'));
  await starten();
  await vi.waitFor(() =>
    expect(io.invoke.mock.calls.some(([name]) => name === 'import_aktualisierung_beenden')).toBe(
      true,
    ),
  );
  expect(nativ.fetch).toHaveBeenCalledOnce();
  expect(dom.host.querySelector('.mobile-bannerstapel')?.textContent ?? '').toBe('');
  expect(arten()).toEqual([]);
});

it('übernimmt das Aktualisierungsintervall erst nach Abschluss der Einstellungen', async () => {
  localStorage.setItem('lexlata.direktAktualisierungsintervall', 'nie');
  const invoke = io.invoke.getMockImplementation();
  io.invoke.mockImplementation(async (name, args) =>
    name === 'import_aktualisierung_automatisch_starten'
      ? args?.vorgangskennung
      : invoke?.(name, args),
  );
  nativ.fetch.mockImplementation(() => new Promise(() => {}));
  let sichtbarkeit: DocumentVisibilityState = 'visible';
  vi.spyOn(document, 'visibilityState', 'get').mockImplementation(() => sichtbarkeit);
  const kehreZurueck = async () => {
    for (const zustand of ['hidden', 'visible'] as const) {
      sichtbarkeit = zustand;
      await act(async () => void document.dispatchEvent(new Event('visibilitychange')));
    }
  };
  await starten();
  expect(nativ.fetch).not.toHaveBeenCalled();
  await verlasseEingabe();
  expect(await drueckeMobileTaste(',', { metaKey: true })).toBe(true);
  const einstellungen = aktiv('einstellungen');
  assert(einstellungen);
  const auswahl = einstellungen.querySelector<HTMLSelectElement>('#auto-aktualisierung-select');
  assert(auswahl);
  await act(async () => {
    auswahl.value = 'taeglich';
    auswahl.dispatchEvent(new Event('change', { bubbles: true }));
  });
  // Zwischenwert: keine Prüfung bei Rückkehr in den Vordergrund.
  await kehreZurueck();
  expect(nativ.fetch).not.toHaveBeenCalled();
  expect(localStorage.getItem('lexlata.direktAktualisierungsintervall')).toBe('nie');

  await klicke(einstellungen.querySelector<HTMLElement>('[aria-label="Zurück"]'));
  expect(arten()).toEqual([]);
  expect(localStorage.getItem('lexlata.direktAktualisierungsintervall')).toBe('taeglich');
  expect(nativ.fetch).not.toHaveBeenCalled();
  await kehreZurueck();
  await vi.waitFor(() => expect(nativ.fetch).toHaveBeenCalledOnce());
});
