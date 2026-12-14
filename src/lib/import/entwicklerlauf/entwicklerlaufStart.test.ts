// entwicklerlaufStart.test.ts
// Terminalabschluss, Fehlerbericht, Abschlussantwort und Exit eines Dateiauftrags.
import { beforeEach, expect, it, vi } from 'vitest';
const f = vi.hoisted(() => ({
  invoke: vi.fn(),
  erzeugen: vi.fn(),
  dateilauf: vi.fn(),
  kontext: {},
}));
vi.mock('@tauri-apps/api/core', () => ({ invoke: f.invoke }));
vi.mock('./gesetzesxmlUmgebung', () => ({ erzeugeTauriGesetzesXMLUmgebung: f.erzeugen }));
vi.mock('./gesetzesxmlLauf', () => ({ fuehreGesetzesXMLLaufAus: f.dateilauf }));
vi.mock('@/lib/import/intern/importabschluss/importabschluss.index', () => ({
  mitReferenzKontext: async (
    arbeit: (k: unknown) => unknown,
    melden: (m: { text: string }) => void,
  ) => {
    try {
      return await arbeit(f.kontext);
    } finally {
      melden({ text: 'Referenzdiagnose' });
    }
  },
}));
import { starteEntwicklerlauf } from './entwicklerlauf.index';
const dateiauftrag = {
  modus: 'gesetzesxml' as const,
  normgeber: 'de-bund' as const,
  kennung: 'k1',
  gesetze: ['A', 'B'].map((k) => ({ kurztitel: k, langtitel: k, abrufkennung: k })),
};
beforeEach(() => {
  vi.clearAllMocks();
  f.invoke.mockResolvedValue(undefined);
  f.erzeugen.mockReturnValue({});
  f.dateilauf.mockResolvedValue({
    gespeichert: 2,
    teilerfolge: [],
    fehlgeschlagen: [{ kurztitel: 'X', meldung: 'Download' }],
  });
});
it('beendet ordnungsgemäßen Lauf mit Zusammenfassung, Referenzdiagnose und Code 0', async () => {
  f.dateilauf.mockResolvedValueOnce({ gespeichert: 2, teilerfolge: [], fehlgeschlagen: [] });
  await starteEntwicklerlauf(dateiauftrag);
  expect(f.erzeugen).toHaveBeenCalledWith(f.kontext, 'de-bund');
  expect(f.invoke).toHaveBeenCalledWith('entwicklerlauf_ausgabe', {
    art: 'ergebnis',
    zeile: expect.stringContaining('Entwicklerlauf abgeschlossen:'),
  });
  expect(f.invoke).toHaveBeenCalledWith('entwicklerlauf_ausgabe', {
    zeile: 'Referenzdiagnose',
    art: 'ergebnis',
  });
  expect(f.invoke.mock.calls.filter(([command]) => command === 'entwicklerlauf_beenden')).toEqual([
    ['entwicklerlauf_beenden', { code: 0 }],
  ]);
  expect(f.invoke.mock.calls.at(-1)?.[0]).toBe('entwicklerlauf_beenden');
});
it('meldet schwere Fehler und beendet genau einmal mit Code 1', async () => {
  f.dateilauf.mockRejectedValueOnce(new Error('Schreibfehler'));
  await starteEntwicklerlauf(dateiauftrag);
  expect(f.invoke).toHaveBeenCalledWith('entwicklerlauf_ausgabe', {
    art: 'ergebnis',
    zeile: expect.stringContaining('Schreibfehler'),
  });
  expect(f.invoke.mock.calls.filter(([command]) => command === 'entwicklerlauf_beenden')).toEqual([
    ['entwicklerlauf_beenden', { code: 1 }],
  ]);
});

it('schreibt einen lesbaren Fehlerbericht vor dem Beenden und nennt dessen Pfad', async () => {
  f.invoke.mockImplementation(async (command: string) =>
    command === 'entwicklerlauf_bericht_schreiben'
      ? '/arbeitsdaten/berichte/fehler-bund-test.txt'
      : undefined,
  );
  await starteEntwicklerlauf(dateiauftrag);
  const schreiben = f.invoke.mock.calls.findIndex(
    ([command]) => command === 'entwicklerlauf_bericht_schreiben',
  );
  expect(schreiben).toBeGreaterThanOrEqual(0);
  expect(f.invoke.mock.calls[schreiben]?.[1]).toMatchObject({
    inhalt: expect.stringContaining('X: Download'),
  });
  expect(f.invoke.mock.calls[schreiben]?.[1].inhalt).toContain('Erfolgreich gespeichert: 2');
  expect(f.invoke).toHaveBeenCalledWith('entwicklerlauf_ausgabe', {
    art: 'ergebnis',
    zeile: expect.stringContaining('/arbeitsdaten/berichte/fehler-bund-test.txt'),
  });
  // Gesetzfehler beenden einen Dateiauftrag mit Code 1.
  expect(f.invoke.mock.calls.at(-1)).toEqual(['entwicklerlauf_beenden', { code: 1 }]);
});
it('meldet einen Berichtsfehler und beendet mit Code 1', async () => {
  f.invoke.mockImplementation(async (command: string) => {
    if (command === 'entwicklerlauf_bericht_schreiben') throw new Error('Bericht nicht schreibbar');
  });
  await starteEntwicklerlauf(dateiauftrag);
  expect(f.invoke).toHaveBeenCalledWith('entwicklerlauf_ausgabe', {
    art: 'ergebnis',
    zeile: expect.stringContaining('Bericht nicht schreibbar'),
  });
  expect(f.invoke.mock.calls.at(-1)).toEqual(['entwicklerlauf_beenden', { code: 1 }]);
});

it('erhält gespeicherte Erfolge und Gesetzfehler bei schwerem Abbruch', async () => {
  f.dateilauf.mockImplementationOnce(async (_auftrag, _umgebung, meldeBericht) => {
    meldeBericht({
      gespeichert: 1,
      teilerfolge: [],
      fehlgeschlagen: [{ kurztitel: 'A', meldung: 'Download' }],
    });
    throw new Error('Liste nicht schreibbar');
  });
  await starteEntwicklerlauf(dateiauftrag);
  const bericht = f.invoke.mock.calls.find(
    ([command]) => command === 'entwicklerlauf_bericht_schreiben',
  )?.[1].inhalt;
  expect(bericht).toContain('Erfolgreich gespeichert: 1');
  expect(bericht).toContain('A: Download');
  expect(bericht).toContain('Liste nicht schreibbar');
});

it('beginnt den Fehlerbericht mit derselben Zusammenfassung wie die Terminalausgabe', async () => {
  await starteEntwicklerlauf(dateiauftrag);
  const zusammenfassung = 'Erfolgreich gespeichert: 2 / Teilerfolge: 0 / Fehlgeschlagen: 1';
  const bericht = f.invoke.mock.calls.find(
    ([command]) => command === 'entwicklerlauf_bericht_schreiben',
  )?.[1].inhalt;
  expect(bericht.startsWith(zusammenfassung + '\n')).toBe(true);
  expect(bericht).toContain('\n\nTeilerfolge\nKeine.\n\nFehlgeschlagen\nX: Download\n');
  expect(f.invoke).toHaveBeenCalledWith('entwicklerlauf_ausgabe', {
    art: 'ergebnis',
    zeile: `Entwicklerlauf abgeschlossen: ${zusammenfassung}`,
  });
});

const antwort = () =>
  JSON.parse(
    f.invoke.mock.calls.find(([c]) => c === 'entwicklerlauf_antwort_schreiben')?.[1].inhalt,
  );
it.each([
  [
    'vollständigem Erfolg',
    { gespeicherteGesetze: ['A', 'B'], teilerfolge: [], fehlgeschlagen: [] },
    0,
  ],
  [
    'Teilerfolg',
    {
      gespeicherteGesetze: ['A'],
      teilerfolge: [{ kurztitel: 'B', meldung: 'T' }],
      fehlgeschlagen: [],
    },
    1,
  ],
  [
    'Gesetzfehler',
    {
      gespeicherteGesetze: ['A'],
      teilerfolge: [],
      fehlgeschlagen: [{ kurztitel: 'B', meldung: 'F' }],
    },
    1,
  ],
])(
  'schreibt beim Dateiauftrag nach %s die Antwort vor dem Exit mit Code %s',
  async (_, b, code) => {
    f.dateilauf.mockResolvedValueOnce({ gespeichert: b.gespeicherteGesetze.length, ...b });
    await starteEntwicklerlauf(dateiauftrag);
    expect(antwort()).toEqual({
      kennung: 'k1',
      normgeber: 'de-bund',
      abgeschlossen: true,
      bericht: b,
    });
    expect(f.invoke.mock.calls.at(-1)).toEqual(['entwicklerlauf_beenden', { code }]);
  },
);
it('meldet beim Abbruch eines Dateiauftrags den erreichten Stand als nicht abgeschlossen', async () => {
  f.dateilauf.mockImplementationOnce(async (_a, _u, melde: (b: object) => void) => {
    melde({ gespeichert: 1, gespeicherteGesetze: ['A'], teilerfolge: [], fehlgeschlagen: [] });
    throw new Error('Lesefehler');
  });
  await starteEntwicklerlauf(dateiauftrag);
  expect(antwort()).toMatchObject({
    abgeschlossen: false,
    bericht: { gespeicherteGesetze: ['A'] },
  });
  expect(f.invoke.mock.calls.at(-1)).toEqual(['entwicklerlauf_beenden', { code: 1 }]);
});
it('beendet mit Code 1, wenn die Antwort nicht geschrieben werden kann', async () => {
  f.dateilauf.mockResolvedValueOnce({
    gespeichert: 2,
    gespeicherteGesetze: ['A', 'B'],
    teilerfolge: [],
    fehlgeschlagen: [],
  });
  f.invoke.mockImplementation(async (c: string) => {
    if (c === 'entwicklerlauf_antwort_schreiben') throw new Error('voll');
  });
  await starteEntwicklerlauf(dateiauftrag);
  expect(f.invoke.mock.calls.at(-1)).toEqual(['entwicklerlauf_beenden', { code: 1 }]);
});
