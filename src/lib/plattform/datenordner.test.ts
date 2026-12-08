// Prüft Bezug, Cache und Öffnen des Datenordners gegen die gemockten nativen Befehle.
import { beforeEach, describe, expect, it, vi } from 'vitest';

const nativ = vi.hoisted(() => ({
  invoke: vi.fn(async (_name: string, _argumente?: unknown): Promise<unknown> => undefined),
}));
vi.mock('@tauri-apps/api/core', () => nativ);

import { oeffneDatenordner } from './datenordner';

beforeEach(() => nativ.invoke.mockReset());

it('öffnet ohne Datei den Datenordner', async () => {
  await oeffneDatenordner();
  expect(nativ.invoke).toHaveBeenCalledWith('datenordner_oeffnen', {});
});

it('öffnet mit einer Sicherungsdatei deren Ordner im Datenordner', async () => {
  await oeffneDatenordner('markierungen/BGB.beschaedigt-1.xml');
  expect(nativ.invoke).toHaveBeenCalledWith('datenordner_oeffnen', {
    relativerOrdner: 'markierungen',
  });
});

it('öffnet bei einer Datei direkt im Datenordner den Datenordner', async () => {
  await oeffneDatenordner('einstellungen.beschaedigt.xml');
  expect(nativ.invoke).toHaveBeenCalledWith('datenordner_oeffnen', {});
});

it('reicht die Ablehnung des nativen Befehls weiter', async () => {
  nativ.invoke.mockRejectedValueOnce('Ordner liegt nicht im Datenordner');
  await expect(oeffneDatenordner('../fremd/x.xml')).rejects.toBe(
    'Ordner liegt nicht im Datenordner',
  );
});

describe('Datenordnerpfad', () => {
  async function frischesModul() {
    vi.resetModules();
    return import('./datenordner');
  }

  it('bezieht den absoluten Pfad ausschließlich über den nativen Befehl', async () => {
    nativ.invoke.mockResolvedValue('/nativ/LexLata');
    const { appDatenBasisPfad } = await frischesModul();
    await expect(appDatenBasisPfad()).resolves.toBe('/nativ/LexLata');
    expect(nativ.invoke).toHaveBeenCalledWith('datenordner_pfad');
  });

  it('fragt auch bei parallelen und späteren Aufrufen nur einmal nativ an', async () => {
    nativ.invoke.mockResolvedValue('/nativ/LexLata');
    const { appDatenBasisPfad } = await frischesModul();
    await Promise.all([appDatenBasisPfad(), appDatenBasisPfad(), appDatenBasisPfad()]);
    await appDatenBasisPfad();
    expect(nativ.invoke).toHaveBeenCalledTimes(1);
  });

  it('cacht einen Fehler nicht und fragt beim nächsten Aufruf erneut an', async () => {
    nativ.invoke.mockRejectedValueOnce('nicht ermittelbar');
    nativ.invoke.mockResolvedValueOnce('/nativ/LexLata');
    const { appDatenBasisPfad } = await frischesModul();
    await expect(appDatenBasisPfad()).rejects.toBe('nicht ermittelbar');
    await expect(appDatenBasisPfad()).resolves.toBe('/nativ/LexLata');
    expect(nativ.invoke).toHaveBeenCalledTimes(2);
  });

  it('lehnt einen leeren Pfad ab und cacht ihn nicht', async () => {
    nativ.invoke.mockResolvedValueOnce('');
    nativ.invoke.mockResolvedValueOnce('/nativ/LexLata');
    const { appDatenBasisPfad } = await frischesModul();
    await expect(appDatenBasisPfad()).rejects.toThrow('Datenordner');
    await expect(appDatenBasisPfad()).resolves.toBe('/nativ/LexLata');
  });
});
