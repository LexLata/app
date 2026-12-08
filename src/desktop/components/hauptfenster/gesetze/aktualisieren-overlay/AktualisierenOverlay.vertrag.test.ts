// AktualisierenOverlay.vertrag.test.ts
// Prüft den Komponentenvertrag am öffentlichen Einstieg.
import type { ComponentProps } from 'react';
import { expectTypeOf, it } from 'vitest';
import type { AktualisierenOverlayProps } from './AktualisierenOverlay';
import type { AktualisierenOverlay } from './AktualisierenOverlay';

it('erhält die Props am öffentlichen Einstieg', () => {
  expectTypeOf<
    ComponentProps<typeof AktualisierenOverlay>
  >().toEqualTypeOf<AktualisierenOverlayProps>();
});
