// IPC-Vertrag für Besitznachweis, Freigabe und Warten auf die Gesetzesvorgangssperre.
import { beforeEach, expect, it, vi } from 'vitest';

const invoke = vi.fn<(command: string, args?: unknown) => Promise<unknown>>();
vi.mock('@tauri-apps/api/core', () => ({
  invoke: (command: string, args?: unknown) => invoke(command, args),
}));

import {
  versucheGesetzSperreZuErhalten,
  warteAufGesetzVorgang,
} from './gesetz-vorgangssperre.index';

beforeEach(() => vi.resetAllMocks());

it('sperrt und entsperrt die normalisierte vollständige Referenz', async () => {
  invoke.mockResolvedValue(true);
  const freigeben = await versucheGesetzSperreZuErhalten({
    kurztitel: 'BGB',
    normgeber: 'de-bund',
  });
  await freigeben?.();
  expect(invoke.mock.calls[0]?.[1]).toEqual(invoke.mock.calls[1]?.[1]);
  expect(invoke).toHaveBeenCalledWith('gesetz_vorgangs_sperre_versuchen_zu_erhalten', {
    besitznachweis: expect.any(String),
    gesetzesreferenzSchluessel: '["de-bund","bgb"]',
  });
  expect(invoke).toHaveBeenCalledWith('gesetz_vorgangs_sperre_freigeben', {
    besitznachweis: expect.any(String),
    gesetzesreferenzSchluessel: '["de-bund","bgb"]',
  });
  await versucheGesetzSperreZuErhalten({ kurztitel: 'BGB', normgeber: 'de-bw' });
  expect(invoke).toHaveBeenLastCalledWith('gesetz_vorgangs_sperre_versuchen_zu_erhalten', {
    besitznachweis: expect.any(String),
    gesetzesreferenzSchluessel: '["de-bw","bgb"]',
  });
});

it('wartet auf die fremde Sperre und gibt nur die danach erworbene Sperre frei', async () => {
  vi.useFakeTimers();
  try {
    invoke
      .mockResolvedValueOnce(false)
      .mockResolvedValueOnce(false)
      .mockResolvedValueOnce(true)
      .mockResolvedValueOnce(undefined);
    let fertig = false;
    const warten = warteAufGesetzVorgang({ kurztitel: 'BGB', normgeber: 'de-bund' }, 1_000).then(
      () => {
        fertig = true;
      },
    );
    await vi.advanceTimersByTimeAsync(100);
    expect(fertig).toBe(false);
    expect(
      invoke.mock.calls.every(([command]) => command !== 'gesetz_vorgangs_sperre_freigeben'),
    ).toBe(true);
    await vi.advanceTimersByTimeAsync(100);
    await warten;
    expect(fertig).toBe(true);
    expect(invoke).toHaveBeenLastCalledWith('gesetz_vorgangs_sperre_freigeben', {
      besitznachweis: expect.any(String),
      gesetzesreferenzSchluessel: '["de-bund","bgb"]',
    });
  } finally {
    vi.useRealTimers();
  }
});
it('beendet das Warten nach der Höchstdauer ohne Freigabe der fremden Sperre', async () => {
  vi.useFakeTimers();
  try {
    invoke.mockResolvedValue(false);
    let ergebnis: boolean | undefined;
    const warten = warteAufGesetzVorgang({ kurztitel: 'BGB', normgeber: 'de-bund' }, 1_000).then(
      (frei) => {
        ergebnis = frei;
      },
    );
    await vi.advanceTimersByTimeAsync(900);
    expect(ergebnis).toBeUndefined();
    await vi.advanceTimersByTimeAsync(200);
    await warten;
    expect(ergebnis).toBe(false);
    expect(
      invoke.mock.calls.every(([command]) => command !== 'gesetz_vorgangs_sperre_freigeben'),
    ).toBe(true);
  } finally {
    vi.useRealTimers();
  }
});
it('wertet wiederholte IPC-Fehler nicht als freien Importabschluss', async () => {
  invoke.mockRejectedValueOnce(new Error('IPC')).mockRejectedValueOnce(new Error('IPC'));
  await expect(
    warteAufGesetzVorgang({ kurztitel: 'BGB', normgeber: 'de-bund' }, 1_000),
  ).rejects.toThrow('IPC');
  expect(invoke).toHaveBeenCalledTimes(3);
  expect(invoke.mock.calls[2]?.[0]).toBe('gesetz_vorgangs_sperre_freigeben');
});

it('meldet den IPC-Fehler auch bei einer noch laufenden Rücknahme', async () => {
  vi.useFakeTimers();
  try {
    const fehler = new Error('IPC');
    invoke
      .mockRejectedValueOnce(fehler)
      .mockRejectedValueOnce(fehler)
      .mockReturnValueOnce(new Promise(() => {}))
      .mockResolvedValueOnce(undefined);
    const warten = warteAufGesetzVorgang({ kurztitel: 'BGB', normgeber: 'de-bund' }, 1_000);
    const ergebnis = warten.catch((ursache: unknown) => ursache);
    await vi.advanceTimersByTimeAsync(1_000);
    expect(await ergebnis).toBe(fehler);
    expect(invoke.mock.calls[2]?.[0]).toBe('gesetz_vorgangs_sperre_freigeben');

    await vi.advanceTimersByTimeAsync(4_000);
    expect(invoke.mock.calls[3]).toEqual(invoke.mock.calls[2]);
  } finally {
    vi.useRealTimers();
  }
});

it('wiederholt einen unbestätigten Erwerb mit demselben Besitznachweis', async () => {
  vi.useFakeTimers();
  try {
    invoke.mockReturnValueOnce(new Promise(() => {})).mockResolvedValueOnce(true);
    const erwerb = versucheGesetzSperreZuErhalten({ kurztitel: 'BGB', normgeber: 'de-bund' });
    await vi.advanceTimersByTimeAsync(4_999);
    expect(invoke).toHaveBeenCalledTimes(1);
    await vi.advanceTimersByTimeAsync(1);
    const freigeben = await erwerb;
    expect(freigeben).not.toBeNull();
    expect(invoke.mock.calls[1]).toEqual(invoke.mock.calls[0]);
    await freigeben?.();
    expect(invoke.mock.calls[2]).toEqual([
      'gesetz_vorgangs_sperre_freigeben',
      invoke.mock.calls[0]?.[1],
    ]);
  } finally {
    vi.useRealTimers();
  }
});

it('nimmt einen unbestätigten Erwerb zurück und wiederholt die unbestätigte Freigabe', async () => {
  vi.useFakeTimers();
  try {
    invoke
      .mockReturnValueOnce(new Promise(() => {}))
      .mockReturnValueOnce(new Promise(() => {}))
      .mockReturnValueOnce(new Promise(() => {}))
      .mockResolvedValueOnce(undefined);
    const erwerb = versucheGesetzSperreZuErhalten({ kurztitel: 'BGB', normgeber: 'de-bund' });
    const geprueft = expect(erwerb).rejects.toThrow('Gesetzesvorgangssperre');
    await vi.advanceTimersByTimeAsync(15_000);
    await geprueft;
    expect(invoke.mock.calls[1]).toEqual(invoke.mock.calls[0]);
    const ruecknahme = ['gesetz_vorgangs_sperre_freigeben', invoke.mock.calls[0]?.[1]];
    expect(invoke.mock.calls.slice(2)).toEqual([ruecknahme, ruecknahme]);
  } finally {
    vi.useRealTimers();
  }
});

it('nimmt die offene Sperrabfrage beim Ende der Wartezeit zurück', async () => {
  vi.useFakeTimers();
  try {
    const { ausstehendesPromise } = await import('@/test/plattform/ausstehendesPromise');
    const erwerb = ausstehendesPromise<boolean>();
    invoke.mockReturnValueOnce(erwerb.promise).mockResolvedValueOnce(undefined);
    const warten = warteAufGesetzVorgang({ kurztitel: 'BGB', normgeber: 'de-bund' }, 1_000);
    await vi.advanceTimersByTimeAsync(1_000);
    await expect(warten).resolves.toBe(false);
    expect(invoke.mock.calls[1]).toEqual([
      'gesetz_vorgangs_sperre_freigeben',
      invoke.mock.calls[0]?.[1],
    ]);
    erwerb.resolve(true);
    await vi.advanceTimersByTimeAsync(0);
    expect(invoke).toHaveBeenCalledTimes(2);
  } finally {
    vi.useRealTimers();
  }
});
