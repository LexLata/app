// entwicklerlaufAbweisung.test.ts
// Noch nicht verfügbare Laufmodi enden sichtbar vor jedem Importzugriff.
import { beforeEach, expect, it, vi } from 'vitest';
const nativ = vi.hoisted(() => ({ invoke: vi.fn() }));
vi.mock('@tauri-apps/api/core', () => ({ invoke: nativ.invoke }));
import { fuehreEntwicklerlaufAuftragAus } from './entwicklerlaufStart';

beforeEach(() => {
  nativ.invoke.mockReset();
  nativ.invoke.mockResolvedValue(undefined);
});
it.each(['praefix'] as const)(
  'weist EU im Modus %s mit verständlicher Meldung ab',
  async (modus) => {
    await Reflect.apply(fuehreEntwicklerlaufAuftragAus, undefined, [
      { modus, normgeber: 'eu', anzahl: 1 },
    ]);
    expect(nativ.invoke).toHaveBeenCalledWith('entwicklerlauf_ausgabe', {
      art: 'ergebnis',
      zeile: expect.stringContaining('EU wird in diesem Entwicklerlauf noch nicht unterstützt'),
    });
    expect(nativ.invoke).toHaveBeenCalledWith('entwicklerlauf_beenden', { code: 1 });
    expect(nativ.invoke.mock.calls.map(([befehl]) => befehl)).toEqual([
      'entwicklerlauf_ausgabe',
      'entwicklerlauf_ausgabe',
      'entwicklerlauf_ausgabe',
      'entwicklerlauf_bericht_schreiben',
      'entwicklerlauf_ausgabe',
      'entwicklerlauf_ausgabe',
      'entwicklerlauf_beenden',
    ]);
  },
);
