// Sammel-Export übernimmt fertige Nutzerdatendateien ohne deren Speicherpfade.
const { mitDatenordner } = await vi.hoisted(() => import('@/test/plattform/datenordnerAttrappe'));
import { beforeEach, expect, it, vi } from 'vitest';
import { strFromU8, unzipSync } from 'fflate';
const favoriten = vi.fn(async () => [{ name: 'BGB-favoriten.xml', inhalt: 'Favoriten roh' }]);
const lesezeichen = vi.fn(async () => [{ name: 'lesezeichen.xml', inhalt: 'Lesezeichen roh' }]);
const gesetzeskurzbefehle = vi.fn(async () => [
  { name: 'gesetzeskurzbefehle.xml', inhalt: 'Gesetzeskurzbefehle roh' },
]);
const writeFile = vi.fn<(pfad: string, inhalt: Uint8Array) => void>();
const writeTextFile = vi.fn();
const rohLesen = vi.fn();
const ordnerLesen = vi.fn();
vi.mock('@tauri-apps/plugin-fs', async (original) => ({
  ...(await original<typeof import('@tauri-apps/plugin-fs')>()),
  writeFile: (...args: Parameters<typeof writeFile>) => writeFile(...args),
  writeTextFile: (...args: unknown[]) => writeTextFile(...args),
  readTextFile: (...args: unknown[]) => rohLesen(...args),
  readDir: (...args: unknown[]) => ordnerLesen(...args),
}));
vi.mock('@tauri-apps/api/core', async (original) => {
  const kern = await original<typeof import('@tauri-apps/api/core')>();
  return { ...kern, invoke: mitDatenordner(kern.invoke) };
});
vi.mock('@tauri-apps/api/path', () => ({
  join: async (...teile: string[]) => teile.join('/'),
}));
vi.mock('@/lib/persistenz/gesetz/gesetz.index', () => ({
  ladeAlleGesetze: vi.fn(),
  ladeGesetzesXML: vi.fn(),
  leseGesetzInfos: vi.fn(),
  leseNichtamtlicheTitelFuerExport: vi.fn(),
}));
vi.mock('@/lib/persistenz/nutzerdaten/favoritenSpeicher', () => ({
  leseFavoritenFuerExport: () => favoriten(),
}));
vi.mock('@/lib/persistenz/nutzerdaten/lesezeichenSpeicher', () => ({
  leseLesezeichenFuerExport: () => lesezeichen(),
}));
vi.mock('@/lib/persistenz/nutzerdaten/gesetzeskurzbefehlSpeicher', () => ({
  leseGesetzeskurzbefehleFuerExport: () => gesetzeskurzbefehle(),
}));
vi.mock('@/lib/import/importindex/importindex.index', () => ({
  leseImportindizesFuerExport: vi.fn(),
}));
vi.mock('@/lib/einstellungen/einstellungen.index', async (original) => ({
  ...(await original<typeof import('@/lib/einstellungen/einstellungen.index')>()),
  baueEinstellungenXML: vi.fn(),
}));
import { exportiere } from './exportSpeicher';

function exportiertesZip() {
  const inhalt = writeFile.mock.lastCall?.[1];
  if (!inhalt) throw new Error('ZIP-Datei erwartet.');
  return unzipSync(inhalt);
}

beforeEach(() => {
  vi.clearAllMocks();
});
it('übernimmt rohe Inhalte und bisherige ZIP-Namen über die drei Speicherabfragen', async () => {
  await expect(
    exportiere(new Set(['alleFavoriten', 'lesezeichen', 'gesetzeskurzbefehle']), {}),
  ).resolves.toBe('exportiert');
  const zip = exportiertesZip();
  expect(
    Object.fromEntries(Object.entries(zip).map(([name, inhalt]) => [name, strFromU8(inhalt)])),
  ).toEqual({
    'Favoriten/BGB-favoriten.xml': 'Favoriten roh',
    'lesezeichen.xml': 'Lesezeichen roh',
    'Einstellungen/gesetzeskurzbefehle.xml': 'Gesetzeskurzbefehle roh',
  });
  expect(favoriten).toHaveBeenCalledOnce();
  expect(lesezeichen).toHaveBeenCalledOnce();
  expect(gesetzeskurzbefehle).toHaveBeenCalledOnce();
  expect(rohLesen).not.toHaveBeenCalled();
});
it('leere Speicherabfrage liefert keineDaten und schreibt keine Exportdatei', async () => {
  gesetzeskurzbefehle.mockResolvedValueOnce([]);
  await expect(exportiere(new Set(['gesetzeskurzbefehle']), {})).resolves.toBe('keineDaten');
  expect(writeFile).not.toHaveBeenCalled();
  expect(writeTextFile).not.toHaveBeenCalled();
  expect(rohLesen).not.toHaveBeenCalled();
  expect(favoriten).not.toHaveBeenCalled();
  expect(lesezeichen).not.toHaveBeenCalled();
});

vi.mock('@/lib/import-export/exportZiel', () => ({
  waehleExportZiel: async (name: string) => `/export/${name}`,
}));

// Bestehende Szenarioattrappe des früheren Sammelwegs nur im Testzugang.
vi.mock('@/test/tabs/gesetzSpeicherTestzugang', async (original) => ({
  ...(await original<typeof import('@/test/tabs/gesetzSpeicherTestzugang')>()),
  ladeAlleGesetze: vi.fn(),
}));

it('exportiert lesbare MarkierungsXML unter ihren gespeicherten Namen und überspringt die übrigen Dateien', async () => {
  const erste = '<markierungen>\n  <eintrag />\n</markierungen>\n';
  const zweite = '<markierungen />\n';
  ordnerLesen.mockResolvedValueOnce([
    { name: 'BGB-markierungen.xml' },
    { name: 'SGB-markierungen.xml' },
    { name: 'GG-markierungen.xml' },
    { name: 'hinweis.txt' },
  ]);
  rohLesen
    .mockResolvedValueOnce(erste)
    .mockRejectedValueOnce(new Error('Datei nicht lesbar'))
    .mockResolvedValueOnce(zweite);

  await expect(exportiere(new Set(['alleMarkierungen']), {})).resolves.toBe('exportiert');

  const zip = exportiertesZip();
  expect(
    Object.fromEntries(Object.entries(zip).map(([name, inhalt]) => [name, strFromU8(inhalt)])),
  ).toEqual({
    'Markierungen/BGB-markierungen.xml': erste,
    'Markierungen/GG-markierungen.xml': zweite,
  });
  expect(rohLesen.mock.calls.map(([pfad]) => pfad)).toEqual([
    '/daten/LexLata/markierungen/BGB-markierungen.xml',
    '/daten/LexLata/markierungen/SGB-markierungen.xml',
    '/daten/LexLata/markierungen/GG-markierungen.xml',
  ]);
});

it('behandelt einen fehlenden Markierungsordner als leere Exportkategorie', async () => {
  ordnerLesen.mockRejectedValueOnce(new Error('Ordner fehlt'));

  await expect(exportiere(new Set(['alleMarkierungen']), {})).resolves.toBe('keineDaten');
  expect(rohLesen).not.toHaveBeenCalled();
  expect(writeFile).not.toHaveBeenCalled();
  expect(writeTextFile).not.toHaveBeenCalled();
});
