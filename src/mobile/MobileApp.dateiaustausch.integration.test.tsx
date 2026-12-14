// @vitest-environment jsdom
import { io } from '@/test/einfuehrung/einfuehrungNativeAttrappe';
import { act } from 'react';
import { afterEach, assert, beforeEach, expect, it, vi } from 'vitest';
import { strFromU8, unzipSync } from 'fflate';
import { exportiere, exportiereMobil } from '@/lib/import-export/import-export.index';
import {
  mobileAppTestumgebung,
  offeneOverlayArten,
  drueckeMobileTaste as taste,
} from '@/test/mobile/mobileAppTestumgebung';

const native = vi.hoisted(() => ({ getCurrent: vi.fn() }));
vi.mock('@tauri-apps/api/path', () => ({
  join: async (...teile: string[]) => teile.join('/'),
  resolveResource: async (pfad: string) => pfad,
  downloadDir: async () => '/Downloads',
  dirname: async (pfad: string) => pfad.slice(0, pfad.lastIndexOf('/')),
}));
vi.mock('@tauri-apps/plugin-os', () => ({ platform: () => 'ios' }));
vi.mock('@tauri-apps/plugin-deep-link', () => ({ getCurrent: native.getCurrent }));
const { dom, starten } = mobileAppTestumgebung(native);

beforeEach(() => {
  vi.stubEnv('DEV', false);
});

afterEach(() => {
  dom.host.remove();
  vi.unstubAllEnvs();
});

const arten = () => offeneOverlayArten(dom.host);
const finde = <T extends HTMLElement = HTMLElement>(selektor: string) =>
  dom.host.querySelector<T>(selektor);

async function klicke(element: HTMLElement | null | undefined) {
  assert(element);
  await act(async () => element.click());
}

function mitText(selektor: string, text: string) {
  return [...dom.host.querySelectorAll<HTMLElement>(selektor)].find(
    (element) => element.textContent === text && !element.closest('[data-overlay-schliessend]'),
  );
}

function exportBefehle() {
  return io.invoke.mock.calls.filter(([name]) => name.startsWith('mobiler_export_'));
}

function simuliereExportausgabe(ausgabe: () => Promise<{ status: string; fehler?: string }>) {
  const bisher = io.invoke.getMockImplementation();
  const daten: number[] = [];
  io.invoke.mockImplementation(async (name, args: { daten: number[] }) => {
    if (name === 'mobiler_export_beginnen') return 'export';
    if (name === 'mobiler_export_schreiben') {
      for (const byte of args.daten) daten.push(byte);
      return;
    }
    if (name === 'mobiler_export_ausgeben') return ausgabe();
    if (name === 'mobiler_export_verwerfen') return;
    return bisher?.(name, args);
  });
  return daten;
}

it('öffnet per Cmd+E nur den Exportbereich über dem Menü', async () => {
  document.body.append(dom.host);
  await starten();
  await klicke(finde('[aria-label="Menü"]'));
  expect(await taste('e', { ctrlKey: true })).toBe(false);
  expect(await taste('e', { metaKey: true })).toBe(true);
  expect(arten()).toEqual(['menue', 'dateiaustausch']);
  expect(document.activeElement?.querySelector('h2')?.textContent).toBe('Export');
  expect(Element.prototype.scrollIntoView).toHaveBeenCalledWith({ block: 'start' });
  const button = mitText('button', 'Dateien auswählen');
  expect(button).toHaveProperty('disabled', false);
  expect(dom.host.textContent).toContain('Vollständige Sammlung');
  expect(dom.host.textContent).toContain('Ausgewählte Gesetze');
  expect(dom.host.textContent).not.toContain('Gesetzeskurzbefehle');
  const vorher = [...dom.host.querySelectorAll('input[type="checkbox"]:checked')];
  expect(await taste('m')).toBe(false);
  expect(await taste('Enter')).toBe(false);
  expect(await taste('Enter', { metaKey: true })).toBe(false);
  expect([...dom.host.querySelectorAll('input[type="checkbox"]:checked')]).toEqual(vorher);
  expect(exportBefehle()).toEqual([]);
  expect(io.message).not.toHaveBeenCalled();
  await taste('Escape');
  expect(arten()).toEqual(['menue']);
});

it('hält die Auswahl bei Abbruch und Schreibfehler und schließt bei bestätigter Übergabe nur den Export', async () => {
  await starten();
  await klicke(finde('[aria-label="Menü"]'));
  await klicke(mitText('[role="button"]', 'Import / Export'));
  const exportieren = mitText('button', 'Exportieren');
  const gesetze = mitText('label', 'Gesetze')?.querySelector('input');
  const einstellungen = mitText('label', 'Einstellungen')?.querySelector('input');
  await klicke(gesetze);
  await klicke(einstellungen);

  let ende!: (wert: { status: string; fehler?: string }) => void;
  const warten = new Promise<{ status: string; fehler?: string }>((resolve) => (ende = resolve));
  const ausgabe = vi.fn().mockReturnValueOnce(warten);
  const daten = simuliereExportausgabe(ausgabe);
  io.message.mockResolvedValueOnce('Abbrechen');
  await klicke(exportieren);
  await vi.waitFor(() => {
    expect(io.message).toHaveBeenCalledOnce();
    expect(exportieren).toHaveProperty('disabled', false);
  });
  expect(exportBefehle()).toEqual([]);
  expect(einstellungen?.checked).toBe(true);

  io.message.mockResolvedValueOnce('Speichern');
  await klicke(exportieren);
  await vi.waitFor(() => expect(ausgabe).toHaveBeenCalledOnce());
  expect(finde('[data-overlay-art="dateiaustausch"] [aria-label="Zurück"]')).toHaveProperty(
    'disabled',
    true,
  );
  const importieren = mitText('button', 'Dateien auswählen');
  expect(importieren).toHaveProperty('disabled', true);
  await klicke(importieren);
  await taste('I', { metaKey: true, shiftKey: true });
  expect(io.invoke.mock.calls.map(([name]) => name)).not.toContain(
    'mobile_importdateien_auswaehlen',
  );
  await klicke(exportieren);
  await taste('Escape');
  expect(arten()).toEqual(['menue', 'dateiaustausch']);
  expect(ausgabe).toHaveBeenCalledOnce();
  await act(async () => ende({ status: 'fehlgeschlagen', fehler: 'Zugriff verweigert' }));
  expect(dom.host.textContent).toContain('Die Datei konnte nicht exportiert werden.');
  expect(arten()).toEqual(['menue', 'dateiaustausch']);
  expect(einstellungen?.checked).toBe(true);
  expect(importieren).toHaveProperty('disabled', false);
  expect(exportBefehle().at(-1)).toEqual(['mobiler_export_verwerfen', { kennung: 'export' }]);
  expect(strFromU8(Uint8Array.from(daten))).toContain('plattform="mobile"');

  io.message.mockResolvedValueOnce('Teilen');
  ausgabe.mockResolvedValueOnce({ status: 'uebergeben' });
  await klicke(exportieren);
  await vi.waitFor(() => expect(arten()).toEqual(['menue']));
  expect(exportBefehle()).toContainEqual([
    'mobiler_export_ausgeben',
    { kennung: 'export', ziel: 'teilen' },
  ]);
  expect(finde('[data-banner-id]')).toBeNull();
});

it('exportiert aus den Gesetzesübersichtsaktionen genau die gewählte Gesetzesdatei', async () => {
  await starten();
  await klicke(finde('[aria-label="Menü"]'));
  await klicke(mitText('[role="button"]', 'Gesetzesübersicht'));
  await klicke(
    finde('[data-overlay-art="gesetzesuebersicht"] button[aria-label^="Aktionen für BGB"]'),
  );
  io.message.mockResolvedValueOnce('Speichern');
  const daten = simuliereExportausgabe(async () => ({ status: 'gespeichert' }));
  await klicke(finde('[aria-label="BGB exportieren"]'));
  await vi.waitFor(() => expect(arten()).toEqual(['menue', 'gesetzesuebersicht']));
  const name = exportBefehle().find(([befehl]) => befehl === 'mobiler_export_beginnen')?.[1].name;
  expect(['BGB_bund.xml', 'BGB_de-bund.xml']).toContain(name);
  expect(strFromU8(Uint8Array.from(daten))).toBe(io.dateien.get(`gesetze/${name}`));
});

it('meldet einen fehlgeschlagenen Export aus den Gesetzesübersichtsaktionen mit dem gemeinsamen Fehlertext', async () => {
  vi.spyOn(console, 'error').mockImplementation(() => {});
  await starten();
  await klicke(finde('[aria-label="Menü"]'));
  await klicke(mitText('[role="button"]', 'Gesetzesübersicht'));
  await klicke(
    finde('[data-overlay-art="gesetzesuebersicht"] button[aria-label^="Aktionen für BGB"]'),
  );
  io.message.mockResolvedValueOnce('Speichern');
  simuliereExportausgabe(async () => ({ status: 'fehlgeschlagen', fehler: 'Zugriff verweigert' }));
  await klicke(finde('[aria-label="BGB exportieren"]'));
  await vi.waitFor(() =>
    expect(dom.host.textContent).toContain('Die Datei konnte nicht exportiert werden.'),
  );
  expect(arten()).toEqual(['menue', 'gesetzesuebersicht', 'gesetzesuebersichtsaktionen']);
});

it('gibt Importindizes auf beiden Plattformen bytegleich als XML oder ZIP aus und überspringt fehlende Dateien', async () => {
  const kategorien = new Set(['importindizes'] as const);
  await expect(exportiere(kategorien, {})).resolves.toBe('keineDaten');
  await expect(exportiereMobil(kategorien, {})).resolves.toBe('keineDaten');
  expect(io.save).not.toHaveBeenCalled();
  expect(io.message).not.toHaveBeenCalled();

  const indizes = Object.fromEntries(
    ['de-bund', 'de-bw', 'eu'].map((normgeber) => [
      `${normgeber}.xml`,
      `<importindex version="1"><infos><quellabrufzeit>2026-10-26T00:00:00Z</quellabrufzeit><letzteNeuerung>2026-10-26T00:00:00Z</letzteNeuerung><normgeber>${normgeber}</normgeber><datenquelle name="Behörde"/></infos><inhalt/></importindex>`,
    ]),
  );
  const bund = indizes['de-bund.xml'];
  assert(bund);
  io.dateien.set('importindizes/de-bund.xml', bund);
  io.save.mockResolvedValueOnce('/daten/de-bund.xml');
  await expect(exportiere(kategorien, {})).resolves.toBe('exportiert');
  expect(io.dateien.get('/daten/de-bund.xml')).toBe(bund);
  io.message.mockResolvedValueOnce('Speichern');
  const ausgabe = vi
    .fn()
    .mockResolvedValueOnce({ status: 'gespeichert' })
    .mockResolvedValueOnce({ status: 'uebergeben' });
  const daten = simuliereExportausgabe(ausgabe);
  await expect(exportiereMobil(kategorien, {})).resolves.toBe('gespeichert');
  expect(exportBefehle()[0]).toEqual(['mobiler_export_beginnen', { name: 'de-bund.xml' }]);
  expect(strFromU8(Uint8Array.from(daten))).toBe(bund);
  daten.length = 0;

  for (const [name, xml] of Object.entries(indizes)) io.dateien.set(`importindizes/${name}`, xml);
  io.save.mockResolvedValueOnce('/daten/Importindizes.zip');
  await expect(exportiere(kategorien, {})).resolves.toBe('exportiert');
  io.message.mockResolvedValueOnce('Teilen');
  await expect(exportiereMobil(kategorien, {})).resolves.toBe('uebergeben');
  const desktopBytes = io.writeFile.mock.calls[0]?.[1];
  assert(desktopBytes);
  expect(Uint8Array.from(daten)).toEqual(desktopBytes);
  const dateien = unzipSync(desktopBytes);
  expect(
    Object.fromEntries(Object.entries(dateien).map(([name, bytes]) => [name, strFromU8(bytes)])),
  ).toEqual(
    Object.fromEntries(
      Object.entries(indizes).map(([name, xml]) => [`Importindizes/${name}`, xml]),
    ),
  );
});

it('übergibt große XML-Dateien abschnittsweise und verwirft den temporären Export nach Abbruch', async () => {
  const xml = `<importindex>${'ä'.repeat(140_000)}</importindex>`;
  io.dateien.set('importindizes/de-bund.xml', xml);
  io.message.mockResolvedValueOnce('Speichern');
  const daten = simuliereExportausgabe(async () => ({ status: 'abgebrochen' }));
  const exportieren = () => exportiereMobil(new Set(['importindizes']), {});
  const ersterExport = exportieren();
  await expect(exportieren()).resolves.toBe('abgebrochen');
  await expect(ersterExport).resolves.toBe('abgebrochen');
  expect(io.message).toHaveBeenCalledOnce();
  const befehle = exportBefehle();
  expect(befehle.map(([name]) => name)).toEqual([
    'mobiler_export_beginnen',
    'mobiler_export_schreiben',
    'mobiler_export_schreiben',
    'mobiler_export_ausgeben',
    'mobiler_export_verwerfen',
  ]);
  expect(befehle[1]?.[1].daten).toHaveLength(256 * 1024);
  expect(strFromU8(Uint8Array.from(daten))).toBe(xml);
});

it('exportiert die Plattformbestände bei Einzelwahl und die vollständige Sammlung mit allen Importindizes', async () => {
  const ausgewaehlt = '<ausgewaehlteGesetze version="1"><infos/><inhalt/></ausgewaehlteGesetze>';
  const kurzbefehle = '<gesetzeskurzbefehle version="1"><inhalt/></gesetzeskurzbefehle>';
  io.dateien.set('ausgewaehlte-gesetze/ausgewaehlte-gesetze.xml', ausgewaehlt);
  io.dateien.set('einstellungen/gesetzeskurzbefehle.xml', kurzbefehle);
  const indizes = ['de-bund', 'de-bw', 'eu'].map((name) => {
    const xml = `<importindex version="1"><infos><normgeber>${name}</normgeber></infos><inhalt/></importindex>`;
    io.dateien.set(`importindizes/${name}.xml`, xml);
    return [`Importindizes/${name}.xml`, xml];
  });

  await expect(exportiere(new Set(['ausgewaehlteGesetze']), {})).resolves.toBe('keineDaten');
  await expect(exportiereMobil(new Set(['gesetzeskurzbefehle']), {})).resolves.toBe('keineDaten');
  expect(io.save).not.toHaveBeenCalled();
  expect(io.message).not.toHaveBeenCalled();

  io.save.mockResolvedValueOnce('/daten/gesetzeskurzbefehle.xml');
  await expect(exportiere(new Set(['gesetzeskurzbefehle']), {})).resolves.toBe('exportiert');
  expect(io.dateien.get('/daten/gesetzeskurzbefehle.xml')).toBe(kurzbefehle);
  io.message.mockResolvedValueOnce('Speichern');
  const daten = simuliereExportausgabe(async () => ({ status: 'gespeichert' }));
  await expect(exportiereMobil(new Set(['ausgewaehlteGesetze']), {})).resolves.toBe('gespeichert');
  expect(exportBefehle()[0]).toEqual([
    'mobiler_export_beginnen',
    { name: 'ausgewaehlte-gesetze.xml' },
  ]);
  expect(strFromU8(Uint8Array.from(daten))).toBe(ausgewaehlt);
  daten.length = 0;

  const sammlung = new Set(['vollstaendigeSammlung'] as const);
  io.save.mockResolvedValueOnce('/daten/Sammlung.zip');
  await expect(exportiere(sammlung, {})).resolves.toBe('exportiert');
  io.message.mockResolvedValueOnce('Speichern');
  await expect(exportiereMobil(sammlung, {})).resolves.toBe('gespeichert');
  const desktop = io.writeFile.mock.lastCall?.[1];
  assert(desktop);
  for (const [plattform, bytes, erwartet, ausgeschlossen, xml] of [
    [
      'desktop',
      desktop,
      'Einstellungen/gesetzeskurzbefehle.xml',
      'Ausgewählte Gesetze/ausgewaehlte-gesetze.xml',
      kurzbefehle,
    ],
    [
      'mobile',
      Uint8Array.from(daten),
      'Ausgewählte Gesetze/ausgewaehlte-gesetze.xml',
      'Einstellungen/gesetzeskurzbefehle.xml',
      ausgewaehlt,
    ],
  ] as const) {
    const dateien = Object.fromEntries(
      Object.entries(unzipSync(bytes)).map(([pfad, inhalt]) => [pfad, strFromU8(inhalt)]),
    );
    expect(dateien).toMatchObject(Object.fromEntries(indizes));
    expect(dateien[erwartet]).toBe(xml);
    expect(dateien[ausgeschlossen]).toBeUndefined();
    expect(dateien['Einstellungen/Einstellungen.xml']).toContain(`plattform="${plattform}"`);
  }
});
