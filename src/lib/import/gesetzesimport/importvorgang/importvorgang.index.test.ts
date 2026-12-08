import { afterEach, assert, beforeEach, expect, it, vi } from 'vitest';

const nativ = { vorhanden: true };
type Argumente = { vorgangskennung: string; vorgang?: { art: string } };
const invoke = vi.fn<(command: string, args: Argumente) => Promise<unknown>>();
vi.mock('@tauri-apps/api/core', () => ({
  isTauri: () => nativ.vorhanden,
  invoke: (command: string, args: Argumente) => invoke(command, args),
}));

import {
  mitAutomatischemImportVorgang,
  mitManuellemImportVorgang,
  mitManuellerAktualisierung,
} from './importvorgang.index';

const start = 'import_aktualisierung_starten';
const automatisch = 'import_aktualisierung_automatisch_starten';
const beenden = 'import_aktualisierung_beenden';
const arbeit = vi.fn(async () => 'fertig');
const erfolg = { gestartet: true, ergebnis: 'fertig' };
const beschaeftigt = { gestartet: false, grund: 'beschaeftigt' };
const nichtBestaetigt = { gestartet: false, grund: 'nichtBestaetigt' };

beforeEach(() => {
  nativ.vorhanden = true;
  arbeit.mockClear();
  invoke
    .mockReset()
    .mockImplementation(async (befehl, args) =>
      befehl === beenden ? undefined : args.vorgangskennung,
    );
});

afterEach(() => vi.useRealTimers());

it('gibt die individuelle manuelle Kennung auch nach einem Fehler frei', async () => {
  await expect(
    mitManuellemImportVorgang(async () => {
      throw new Error('kaputt');
    }),
  ).rejects.toThrow('kaputt');
  const args = invoke.mock.calls[0]?.[1];
  expect(args).toEqual({
    vorgangskennung: expect.any(String),
    vorgang: { art: 'importOderReparatur' },
  });
  expect(invoke).toHaveBeenLastCalledWith(beenden, args);
});

it('führt eine zurückgestellte automatische Arbeit nicht aus', async () => {
  invoke.mockResolvedValue(null);
  await expect(mitAutomatischemImportVorgang(arbeit)).resolves.toEqual(beschaeftigt);
  expect(arbeit).not.toHaveBeenCalled();
  expect(invoke.mock.calls).toEqual([[automatisch, { vorgangskennung: expect.any(String) }]]);
});

it('registriert Einzel- und Sammelaktualisierungen mit eindeutiger Art und Kennung', async () => {
  const gesetz = { normgeber: 'de-bw', kurztitel: 'BGB' };
  await expect(mitManuellerAktualisierung(arbeit, gesetz)).resolves.toEqual(erfolg);
  await expect(mitManuellerAktualisierung(arbeit)).resolves.toEqual(erfolg);
  const einzel = invoke.mock.calls[0]?.[1];
  const sammel = invoke.mock.calls[2]?.[1];
  expect(einzel).toEqual({
    vorgangskennung: expect.any(String),
    vorgang: { art: 'einzelaktualisierung', gesetzesreferenzSchluessel: '["de-bw","bgb"]' },
  });
  expect(sammel).toEqual({
    vorgangskennung: expect.any(String),
    vorgang: { art: 'sammelaktualisierung' },
  });
  expect(einzel?.vorgangskennung).not.toBe(sammel?.vorgangskennung);
  expect(invoke.mock.calls).toEqual([
    [start, einzel],
    [beenden, einzel],
    [start, sammel],
    [beenden, sammel],
  ]);
});

it('wiederholt einen Start mit verlorener Antwort und führt die Arbeit genau einmal aus', async () => {
  vi.useFakeTimers();
  let ersteAntwort!: (antwort: string) => void;
  invoke.mockImplementationOnce(
    () =>
      new Promise((resolve) => {
        ersteAntwort = resolve;
      }),
  );
  const vorgang = mitManuellerAktualisierung(arbeit);
  expect(arbeit).not.toHaveBeenCalled();
  await vi.advanceTimersByTimeAsync(5000);
  await expect(vorgang).resolves.toEqual(erfolg);
  const args = invoke.mock.calls[0]?.[1];
  assert(args);
  expect(invoke.mock.calls).toEqual([
    [start, args],
    [start, args],
    [beenden, args],
  ]);
  ersteAntwort(args.vorgangskennung);
  expect(arbeit).toHaveBeenCalledTimes(1);
});

it('nimmt einen unbestätigten Start gezielt zurück und beginnt keinerlei Arbeit', async () => {
  vi.useFakeTimers();
  invoke
    .mockImplementationOnce(() => new Promise(() => {}))
    .mockRejectedValueOnce(new Error('IPC nicht verfügbar'));
  const vorgang = mitAutomatischemImportVorgang(arbeit);
  await vi.advanceTimersByTimeAsync(5000);
  await expect(vorgang).resolves.toEqual(nichtBestaetigt);
  const args = invoke.mock.calls[0]?.[1];
  expect(args).toEqual({ vorgangskennung: expect.any(String) });
  expect(invoke.mock.calls).toEqual([
    [automatisch, args],
    [automatisch, args],
    [beenden, { ...args, vorgang: { art: 'automatisch' } }],
  ]);
  expect(arbeit).not.toHaveBeenCalled();
});

it('behandelt nur die Web-Vorschau ohne IPC-Antwort separat', async () => {
  nativ.vorhanden = false;
  invoke.mockRejectedValueOnce(new Error('kein IPC')).mockResolvedValueOnce(null);
  await expect(mitManuellerAktualisierung(arbeit)).resolves.toEqual(erfolg);
  await expect(mitManuellerAktualisierung(arbeit)).resolves.toEqual(beschaeftigt);
  expect(arbeit).toHaveBeenCalledTimes(1);
});

it('wiederholt eine unbestätigte Freigabe mit derselben Kennung', async () => {
  invoke
    .mockImplementationOnce(async (_befehl, args) => args.vorgangskennung)
    .mockRejectedValueOnce(new Error('Antwort verloren'));
  await expect(mitManuellerAktualisierung(arbeit)).resolves.toEqual(erfolg);
  const args = invoke.mock.calls[0]?.[1];
  expect(invoke.mock.calls).toEqual([
    [start, args],
    [beenden, args],
    [beenden, args],
  ]);
});
