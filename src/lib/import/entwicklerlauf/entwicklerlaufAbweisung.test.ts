// entwicklerlaufAbweisung.test.ts
// Ein Präfixstrukturauftrag für EU endet sichtbar vor jedem Gesetzes- oder Listenzugriff.
import { beforeEach, expect, it, vi } from 'vitest';
const nativ = vi.hoisted(() => ({ invoke: vi.fn() }));
vi.mock('@tauri-apps/api/core', () => ({ invoke: nativ.invoke }));
import { starteEntwicklerlauf } from './entwicklerlauf.index';

beforeEach(() => {
  nativ.invoke.mockReset();
  nativ.invoke.mockResolvedValue(undefined);
});
it('weist EU in der Aktion praefixstrukturen mit verständlicher Meldung ab', async () => {
  await Reflect.apply(starteEntwicklerlauf, undefined, [
    {
      modus: 'praefixstrukturen',
      normgeber: 'eu',
      kennung: 'test',
      gesetze: [{ kurztitel: 'DSGVO', langtitel: 'Datenschutz', abrufkennung: '32016R0679' }],
    },
  ]);
  expect(nativ.invoke).toHaveBeenCalledWith('entwicklerlauf_ausgabe', {
    art: 'ergebnis',
    zeile: expect.stringContaining('EU hat keine Präfixstrukturen'),
  });
  expect(nativ.invoke.mock.calls.at(-1)).toEqual(['entwicklerlauf_beenden', { code: 1 }]);
  expect(
    nativ.invoke.mock.calls
      .map(([befehl]) => befehl)
      .filter(
        (befehl) =>
          ![
            'entwicklerlauf_ausgabe',
            'entwicklerlauf_bericht_schreiben',
            'entwicklerlauf_antwort_schreiben',
            'entwicklerlauf_beenden',
          ].includes(befehl),
      ),
  ).toEqual([]);
});
