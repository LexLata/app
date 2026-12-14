// importindexSchreibkoordination.test.ts
// Kategorien unabhängig; gleiche Kategorie bis zum Abschluss gesperrt, Fehler geben frei.
// Die native Dateisperre ist als appweite Grenze nachgebildet; Fenster sind getrennte Modulinstanzen.
import { beforeEach, expect, it, vi } from 'vitest';

const nativ = vi.hoisted(() => {
  const belegt = new Map<string, Promise<void>>();
  const freigaben = new Map<string, () => void>();
  const erworben: string[] = [];
  let nummer = 0;
  return {
    erworben,
    invoke: vi.fn(async (befehl: string, argumente: Record<string, string>) => {
      if (befehl === 'datei_sperre_erwerben') {
        const pfad = String(argumente.relativerPfad);
        const vorher = belegt.get(pfad) ?? Promise.resolve();
        let freigeben!: () => void;
        belegt.set(
          pfad,
          vorher.then(() => new Promise<void>((r) => (freigeben = r))),
        );
        await vorher;
        const token = `${pfad}#${++nummer}`;
        freigaben.set(token, freigeben);
        erworben.push(pfad);
        return token;
      }
      if (befehl === 'datei_sperre_freigeben') {
        freigaben.get(String(argumente.token))?.();
        freigaben.delete(String(argumente.token));
        return;
      }
      throw new Error(`Unerwarteter Befehl ${befehl}`);
    }),
  };
});
vi.mock('@tauri-apps/api/core', () => ({ invoke: nativ.invoke }));

async function fenster() {
  vi.resetModules();
  return (await import('./importindexSchreibkoordination')).mitImportindexSchreibabschnitt;
}

beforeEach(() => {
  nativ.erworben.length = 0;
});

it('serialisiert gleiche Kategorie, andere Kategorie läuft unabhängig und Fehler geben frei', async () => {
  const mitImportindexSchreibabschnitt = await fenster();
  const ablauf: string[] = [];
  let weiter!: () => void;
  let gestartet!: () => void;
  const start = new Promise<void>((resolve) => {
    gestartet = resolve;
  });
  const tor = new Promise<void>((resolve) => {
    weiter = resolve;
  });
  const erster = mitImportindexSchreibabschnitt('de-bund', async () => {
    ablauf.push('bund1');
    gestartet();
    await tor;
    throw new Error('Schreibfehler');
  });
  const fehler = expect(erster).rejects.toThrow('Schreibfehler');
  await start;
  const zweiter = mitImportindexSchreibabschnitt('de-bund', async () => {
    ablauf.push('bund2');
  });
  await mitImportindexSchreibabschnitt('de-bw', async () => {
    ablauf.push('de-bw');
  });
  expect(ablauf).toEqual(['bund1', 'de-bw']);
  weiter();
  await fehler;
  await zweiter;
  expect(ablauf).toEqual(['bund1', 'de-bw', 'bund2']);
  await mitImportindexSchreibabschnitt('de-bund', async () => {
    ablauf.push('bund3');
  });
  expect(ablauf.at(-1)).toBe('bund3');
});

it('sperrt dieselbe Kategorie auch über Fenster hinweg und übergibt das Sperrtoken', async () => {
  const fensterA = await fenster();
  const fensterB = await fenster();
  const ablauf: string[] = [];
  let weiter!: () => void;
  const tor = new Promise<void>((resolve) => {
    weiter = resolve;
  });
  let gestartet!: () => void;
  const start = new Promise<void>((resolve) => {
    gestartet = resolve;
  });
  const a = fensterA('eu', async (token) => {
    ablauf.push(`a:${token}`);
    gestartet();
    await tor;
  });
  await start;
  const b = fensterB('eu', async () => {
    ablauf.push('b');
  });
  await fensterB('de-bw', async () => {
    ablauf.push('bw');
  });
  expect(ablauf).toEqual([expect.stringMatching(/^a:importindizes\/eu\.xml#\d+$/), 'bw']);
  weiter();
  await Promise.all([a, b]);
  expect(ablauf.slice(1)).toEqual(['bw', 'b']);
  expect(nativ.erworben).toEqual([
    'importindizes/eu.xml',
    'importindizes/de-bw.xml',
    'importindizes/eu.xml',
  ]);
});
