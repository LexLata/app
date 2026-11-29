// ImportindexOverlay.vertrag.test.ts
// Prüft den Komponentenvertrag am öffentlichen Einstieg.
import type { ComponentProps } from 'react';
import { expectTypeOf, it } from 'vitest';
import type { ImportindexOverlayProps } from './ImportindexOverlay';
import type { ImportindexOverlay } from './importindex-overlay.index';

it('erhält die Props am öffentlichen Einstieg', () => {
  expectTypeOf<
    ComponentProps<typeof ImportindexOverlay>
  >().toEqualTypeOf<ImportindexOverlayProps>();
});
