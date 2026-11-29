// @vitest-environment jsdom
// praefixstrukturLadegrenze.test.ts
// Die Fassade lädt keine Entwicklerlaufsteuerung, solange kein Laufauftrag vorliegt.
import { expect, it, vi } from 'vitest';

vi.mock('./entwicklerlaufStart', () => {
  throw new Error('Entwicklerlaufsteuerung geladen');
});

it('lädt die Entwicklerlaufsteuerung erst über den Laufauftrag', async () => {
  const fassade = await import('@/lib/import/entwicklerlauf/entwicklerlauf.index');
  await expect(
    fassade.starteEntwicklerlauf({ modus: 'praefix', normgeber: 'de-bund', anzahl: 1 }),
  ).rejects.toMatchObject({ cause: { message: 'Entwicklerlaufsteuerung geladen' } });
});
