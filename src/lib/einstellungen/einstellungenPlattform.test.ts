// @vitest-environment jsdom
// Export und Übernahme in allen Richtungen zwischen Desktop und Mobile.
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import {
  einstellungenImportNativ,
  richteEinstellungenImportProbeEin,
} from '@/test/einstellungen/einstellungenImportNativeAttrappe';
import { strToU8, zipSync } from 'fflate';

const SCHRIFT = 'lexlata.schriftgroesse';
const UI = 'lexlata.uiGroesse';
const FARBE = 'lexlata.farbschema';
const LEISTEN = 'lexlata.leistenTauschen';
const TASTATUR = 'lexlata.mobile.tastaturModus';
const GROESSE = 'lexlata.mobile.seitenleistenGroesse';
const POSITION = 'lexlata.mobile.seitenleisteLinks';
const IMPORTPFAD = '/import/Einstellungen.xml';
const BACKUP = 'einstellungen/einstellungen-backup.xml';

const nativ = vi.hoisted(() => ({ platform: vi.fn() }));
vi.mock('@tauri-apps/plugin-os', () => nativ);

beforeEach(() => vi.resetModules());
afterEach(async () => {
  await vi.runAllTimersAsync();
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

async function startePlattform(ziel: 'desktop' | 'mobile') {
  nativ.platform.mockReturnValue(ziel === 'mobile' ? 'ios' : 'linux');
  const { holePlattform } = await import('@/lib/plattform/tauriHelpers');
  await holePlattform();
  await richteEinstellungenImportProbeEin();
  return import('./einstellungen.index');
}

it.each([
  ['desktop', 'desktop', '18', 'true', 'system', '44', 'false'],
  ['mobile', 'mobile', '18', 'false', 'lexlata', '56', 'true'],
  ['desktop', 'mobile', '13', 'false', 'system', '44', 'false'],
  ['mobile', 'desktop', '13', 'false', 'system', '44', 'false'],
] as const)(
  'übernimmt Einstellungen von %s nach %s im vorgesehenen Umfang',
  async (quelle, ziel, schrift, leisten, tastatur, groesse, position) => {
    const { baueEinstellungenXML, vergleicheEinstellungsbestand, wendeEinstellungenXMLAn } =
      await startePlattform(ziel);
    localStorage.setItem(SCHRIFT, '18');
    localStorage.setItem(UI, 'gross');
    localStorage.setItem(LEISTEN, 'true');
    localStorage.setItem(TASTATUR, 'lexlata');
    localStorage.setItem(GROESSE, '56');
    localStorage.setItem(POSITION, 'true');
    const xml = baueEinstellungenXML(quelle);
    expect(xml).toContain(`<einstellungen version="1" plattform="${quelle}">`);
    expect(xml.includes('<leistenTauschen>')).toBe(quelle === 'desktop');
    for (const tag of ['tastaturModus', 'seitenleistenGroesse', 'seitenleisteLinks'])
      expect(xml.includes(`<${tag}>`)).toBe(quelle === 'mobile');

    localStorage.setItem(SCHRIFT, '13');
    localStorage.setItem(FARBE, 'dunkel');
    localStorage.setItem(LEISTEN, 'false');
    localStorage.setItem(TASTATUR, 'system');
    localStorage.setItem(GROESSE, '44');
    localStorage.setItem(POSITION, 'false');
    expect(vergleicheEinstellungsbestand(xml, ziel)).toBe('abweichend');
    expect((await wendeEinstellungenXMLAn(xml)).aenderungsstand).toBe('vollstaendig');
    expect(localStorage.getItem(UI)).toBe('gross');
    expect(localStorage.getItem(FARBE)).toBeNull();
    expect(localStorage.getItem(SCHRIFT)).toBe(schrift);
    expect(localStorage.getItem(LEISTEN)).toBe(leisten);
    expect(localStorage.getItem(TASTATUR)).toBe(tastatur);
    expect(localStorage.getItem(GROESSE)).toBe(groesse);
    expect(localStorage.getItem(POSITION)).toBe(position);
    expect(vergleicheEinstellungsbestand(xml)).toBe('gleich');

    await vi.advanceTimersByTimeAsync(1000);
    expect(einstellungenImportNativ.dateien.get(BACKUP)).toContain(`plattform="${ziel}"`);
  },
);

it.each([
  ['desktop', 'mobile'],
  ['mobile', 'desktop'],
] as const)(
  'importiert %s nach %s über die Datei-Import-Pipeline ohne Konflikt über plattformspezifische Werte',
  async (quelle, ziel) => {
    const { baueEinstellungenXML } = await startePlattform(ziel);
    const { importierePfade } = await import('@/test/import/dateiImportTesthilfe');
    localStorage.setItem(LEISTEN, 'true');
    localStorage.setItem(TASTATUR, 'system');
    localStorage.setItem(SCHRIFT, '18');
    localStorage.setItem(FARBE, 'dunkel');
    const xml = baueEinstellungenXML(quelle);
    localStorage.removeItem(FARBE);
    localStorage.setItem(SCHRIFT, '15');
    einstellungenImportNativ.dateien.set(IMPORTPFAD, xml);

    const lauf = importierePfade([IMPORTPFAD]);
    await vi.advanceTimersByTimeAsync(1000);
    const ersterImport = await lauf;
    expect(ersterImport.fehler).toEqual([]);
    expect(ersterImport.konflikte).toEqual([]);
    expect(ersterImport.berichtEintraege).toMatchObject([
      { aktion: 'neu', kategorie: 'einstellungen' },
    ]);
    expect(localStorage.getItem(FARBE)).toBe('dunkel');
    expect(localStorage.getItem(SCHRIFT)).toBe('15');
    expect(localStorage.getItem(LEISTEN)).toBe('true');
    expect(localStorage.getItem(TASTATUR)).toBe('system');

    const gleicherImport = await importierePfade([IMPORTPFAD]);
    expect(gleicherImport.konflikte).toEqual([]);
    expect(gleicherImport.berichtEintraege).toMatchObject([
      { aktion: 'unveraendert', kategorie: 'einstellungen' },
    ]);
  },
);

it.each(['', ' plattform=""', ' plattform="android"'])(
  'meldet ungültige Herkunft vor Änderungen in XML und ZIP (%j)',
  async (attribut) => {
    const { wendeEinstellungenXMLAn } = await startePlattform('desktop');
    const { importierePfade } = await import('@/test/import/dateiImportTesthilfe');
    const xml = `<einstellungen version="1"${attribut}><verarbeitungszeit>2026-10-24T00:00:00Z</verarbeitungszeit><farbschema>hell</farbschema></einstellungen>`;
    const archiv = '/import/Sammlung.zip';
    einstellungenImportNativ.dateien.set(IMPORTPFAD, xml);
    einstellungenImportNativ.archive.set(
      archiv,
      zipSync({ 'Einstellungen/Einstellungen.xml': strToU8(xml) }),
    );
    await expect(wendeEinstellungenXMLAn(xml)).rejects.toThrow('gültige Plattformart');

    const ergebnis = await importierePfade([IMPORTPFAD, archiv]);
    expect(ergebnis.fehler).toEqual([
      {
        grund: 'meldung',
        datei: 'Einstellungen.xml',
        detail: expect.stringContaining('gültige Plattformart'),
      },
      {
        grund: 'meldung',
        datei: 'Sammlung.zip → Einstellungen/Einstellungen.xml',
        detail: expect.stringContaining('gültige Plattformart'),
      },
    ]);
    expect(ergebnis.berichtEintraege).toEqual([]);
    expect(ergebnis.konflikte).toEqual([]);
    expect(localStorage.getItem(FARBE)).toBeNull();
    expect(einstellungenImportNativ.dateien.has(BACKUP)).toBe(false);
  },
);
