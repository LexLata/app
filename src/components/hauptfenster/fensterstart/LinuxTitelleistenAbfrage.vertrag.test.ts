// LinuxTitelleistenAbfrage.vertrag.test.ts
// Prüft den Komponentenvertrag am öffentlichen Einstieg.
import type { ComponentProps } from 'react';
import { expectTypeOf, it } from 'vitest';
import type { LinuxTitelleistenAbfrageProps } from './LinuxTitelleistenAbfrage';
import type { LinuxTitelleistenAbfrage } from './fensterstart.index';

it('erhält die Props am öffentlichen Einstieg', () => {
  expectTypeOf<
    ComponentProps<typeof LinuxTitelleistenAbfrage>
  >().toEqualTypeOf<LinuxTitelleistenAbfrageProps>();
});
