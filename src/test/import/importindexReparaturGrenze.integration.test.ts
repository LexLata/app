// Dauerhaft unlesbarer Importindex: automatische Wiederherstellung je Kategorie
// höchstens einmal bis zu einem Fremdschreibvorgang; Mock nur an der nativen Grenze.
import { beforeEach, expect, it, vi } from 'vitest';
import { europaRessourceFixture } from '@/test/import/europaImportFixtures';
import { verweigereRessourcenAuflistung } from '@/test/plattform/ressourcenAuflistung';

const nativ = vi.hoisted(() => {
  const schreibungen: string[] = [];
  const lesungen: string[] = [];
  const gesendet: unknown[] = [];
  return {
    dateien: new Map<string, string>(),
    unlesbar: new Set<string>(),
    schreibungen,
    lesungen,
    gesendet,
  };
});
const BASIS = '/daten/LexLata/';
vi.mock('@tauri-apps/api/core', () => ({
  isTauri: () => false,
  invoke: async (name: string, args: { relativerPfad: string; inhalt: string }) => {
    if (name === 'datenordner_pfad') return BASIS.slice(0, -1);
    if (name === 'atomar_datei_schreiben') {
      nativ.schreibungen.push(args.relativerPfad);
      if (nativ.schreibungen.length > 50) throw Error('Endlosschreiben');
      nativ.dateien.set(args.relativerPfad, args.inhalt);
      return;
    }
    throw Error(`Unerwarteter Befehl ${name}`);
  },
}));
vi.mock('@tauri-apps/api/path', () => ({
  join: async (...t: string[]) => t.join('/'),
  resolveResource: async (p: string) => `bundle:${p}`,
}));
vi.mock('@tauri-apps/api/event', () => ({
  emitTo: async (_ziel: unknown, _name: string, payload: unknown) => {
    nativ.gesendet.push(payload);
  },
  listen: async () => () => {},
}));
vi.mock('@tauri-apps/plugin-fs', () => ({
  mkdir: async () => {},
  exists: async () => false,
  readDir: async (p: string) => {
    verweigereRessourcenAuflistung(p.replace('bundle:', ''));
    return [];
  },
  readTextFile: async (p: string) => {
    if (p.startsWith('bundle:')) return europaRessourceFixture(p);
    const relativ = p.replace(BASIS, '');
    nativ.lesungen.push(relativ);
    if (nativ.lesungen.length > 200) throw Error('Endloslesen');
    const inhalt = nativ.dateien.get(relativ);
    if (nativ.unlesbar.has(relativ) || inhalt === undefined) throw Error(`unlesbar: ${relativ}`);
    return inhalt;
  },
}));

let api: typeof import('@/lib/import/importindex/importindex.index');
beforeEach(async () => {
  vi.resetModules();
  vi.spyOn(console, 'error').mockImplementation(() => {});
  nativ.dateien.clear();
  nativ.unlesbar.clear();
  nativ.schreibungen.length = 0;
  nativ.lesungen.length = 0;
  nativ.gesendet.length = 0;
  for (const name of ['de-bund.xml', 'de-bw.xml', 'eu.xml'])
    nativ.dateien.set(`importindizes/${name}`, europaRessourceFixture(name));
  nativ.unlesbar.add('importindizes/de-bund.xml');
  api = await import('@/lib/import/importindex/importindex.index');
});

const bundSchreibungen = () =>
  nativ.schreibungen.filter((p) => p === 'importindizes/de-bund.xml').length;

it('repariert einen dauerhaft unlesbaren Index nur einmal und liefert den Teilfehler ohne Endlosschleife', async () => {
  const invalidierungen = vi.fn();
  api.beiImportindexInvalidiert(invalidierungen);
  const ergebnis = await api.sucheKandidatenAlleQuellen();
  expect(api.istImportindexSuchbestandVollstaendig(ergebnis)).toBe(false);
  expect(ergebnis['de-bund']).toEqual([]);
  expect(ergebnis['de-bw'].map((e) => e.kurztitel)).toEqual(['PolG']);
  expect(bundSchreibungen()).toBe(1);
  expect(invalidierungen).toHaveBeenCalledTimes(1);
  // Erfolgreiche Schreibung bleibt gemeldet.
  expect(nativ.gesendet).toEqual([expect.objectContaining({ kategorie: 'de-bund' })]);

  // Erneute Suche wiederholt den Teilfehler, schreibt aber nicht erneut.
  const erneut = await api.sucheKandidatenAlleQuellen();
  expect(api.istImportindexSuchbestandVollstaendig(erneut)).toBe(false);
  expect(bundSchreibungen()).toBe(1);
  expect(invalidierungen).toHaveBeenCalledTimes(1);
});

it('erlaubt nach einem Fremdschreibvorgang wieder eine automatische Wiederherstellung', async () => {
  await api.sucheKandidatenAlleQuellen();
  expect(bundSchreibungen()).toBe(1);
  await api.stelleStandardWieder('de-bund');
  expect(bundSchreibungen()).toBe(2);
  await api.sucheKandidatenAlleQuellen();
  expect(bundSchreibungen()).toBe(3);
  await api.sucheKandidatenAlleQuellen();
  expect(bundSchreibungen()).toBe(3);
  // Ist der Bestand wieder lesbar, ist das Ergebnis vollständig.
  nativ.unlesbar.clear();
  expect(api.istImportindexSuchbestandVollstaendig(await api.sucheKandidatenAlleQuellen())).toBe(
    true,
  );
});
