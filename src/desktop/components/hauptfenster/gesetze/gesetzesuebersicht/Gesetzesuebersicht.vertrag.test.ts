// Gesetzesuebersicht.vertrag.test.ts
// Prüft den Komponentenvertrag am öffentlichen Einstieg.
import type { ComponentProps } from 'react';
import { expectTypeOf, it } from 'vitest';
import type { GesetzesuebersichtProps } from './Gesetzesuebersicht';
import type { Gesetzesuebersicht } from './gesetzesuebersicht.index';

it('erhält die Props am öffentlichen Einstieg', () => {
  expectTypeOf<
    ComponentProps<typeof Gesetzesuebersicht>
  >().toEqualTypeOf<GesetzesuebersichtProps>();
});
