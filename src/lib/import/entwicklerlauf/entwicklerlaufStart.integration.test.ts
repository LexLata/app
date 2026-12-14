// entwicklerlaufStart.integration.test.ts
// Tatsächlicher Adapter-Diagnoseweg bleibt bis Terminalabschluss vor dem Exit offen.
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
const f = vi.hoisted(() => ({ invoke: vi.fn(), taggen: vi.fn() }));
vi.mock('@tauri-apps/api/core', () => ({ invoke: f.invoke }));
vi.mock('@/lib/import/intern/bundquelle/bundquelle.index', () => ({
  ladeUndEntpackeVonGesetzeImInternet: async () => ({ xmlString: 'roh' }),
}));
vi.mock('@/lib/import/intern/bund/bund.index', () => ({
  importiereBundXML: () => ({ xmlString: 'konvertiert' }),
}));
vi.mock('@/lib/import/intern/importindexbestand/importindexbestand.index', () => ({
  alleImportindexEintraege: vi.fn(),
  leseImportindexRoh: vi.fn(),
}));
vi.mock('@/lib/import/intern/quellenabruf/quellenabruf.index', async (importOriginal) => ({
  ...(await importOriginal<Record<string, unknown>>()),
  pruefeErreichbarkeit: vi.fn(),
}));
vi.mock('@/lib/darstellung/darstellung.index', () => ({
  parseGesetzesXML: () => ({ kurztitel: 'GG', elemente: [] }),
}));
vi.mock(
  '@/lib/import/intern/gesetzesxml-nachbereitung/gesetzesxml-nachbereitung.index',
  async (importOriginal) => ({
    ...(await importOriginal<Record<string, unknown>>()),
    taggeGesetzesXMLMitKontext: f.taggen,
  }),
);
vi.mock('@/lib/import/intern/importabschluss/importabschluss.index', () => ({
  mitReferenzKontext: async (
    arbeit: (kontext: object) => Promise<unknown>,
    empfangen: (meldung: { text: string }) => void,
  ) =>
    arbeit({
      gesetzesbezeichnungenFuer: async () => {
        empfangen({ text: 'Tagging-Diagnose' });
        return { finde: () => undefined };
      },
    }),
}));
import { starteEntwicklerlauf } from './entwicklerlauf.index';
// Warte die Modulinitialisierung vor den zeitgesteuerten Laufprüfungen ab.
import './entwicklerlaufStart';
beforeEach(() => {
  vi.clearAllMocks();
  f.taggen.mockImplementation(
    async (
      _xml,
      _kurztitel,
      _normgeber,
      kontext: { gesetzesbezeichnungenFuer: () => Promise<unknown> },
    ) => {
      await kontext.gesetzesbezeichnungenFuer();
      return 'getaggt';
    },
  );
});
afterEach(() => vi.restoreAllMocks());
it.each([false, true])(
  'wartet Tagger-Diagnose vor Exit ab und berücksichtigt Ausgabefehler (%s)',
  async (fehler) => {
    let abschliessen!: () => void;
    let ablehnen!: (grund: Error) => void;
    const diagnoseAusgabe = new Promise<void>((resolve, reject) => {
      abschliessen = resolve;
      ablehnen = reject;
    });
    f.invoke.mockImplementation(async (command: string, args: { zeile?: string }) => {
      if (command === 'entwicklerlauf_arbeitsdatei_lesen') return 'roh';
      if (command === 'entwicklerlauf_ausgabe' && args.zeile === 'Tagging-Diagnose')
        await diagnoseAusgabe;
    });
    const protokoll = vi.spyOn(console, 'error').mockImplementation(() => {});
    const lauf = starteEntwicklerlauf({
      modus: 'gesetzesxml',
      normgeber: 'de-bund',
      kennung: 'test',
      gesetze: [{ kurztitel: 'GG', langtitel: '', abrufkennung: 'gg' }],
    });
    try {
      await vi.waitFor(() =>
        expect(f.invoke).toHaveBeenCalledWith('entwicklerlauf_ausgabe', {
          zeile: 'Tagging-Diagnose',
          art: 'ergebnis',
        }),
      );
      await new Promise((resolve) => setTimeout(resolve, 0));
      expect(
        f.invoke.mock.calls.filter(([command]) => command === 'entwicklerlauf_beenden'),
      ).toEqual([]);
    } finally {
      if (fehler) ablehnen(new Error('Diagnoseausgabe gescheitert'));
      else abschliessen();
      await lauf;
    }
    expect(f.invoke.mock.calls.filter(([command]) => command === 'entwicklerlauf_beenden')).toEqual(
      [['entwicklerlauf_beenden', { code: fehler ? 1 : 0 }]],
    );
    if (fehler)
      expect(protokoll).toHaveBeenCalledWith(
        'Entwicklerlauf-Ausgabe fehlgeschlagen:',
        expect.any(Error),
      );
  },
);
