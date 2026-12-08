// VerlaufOverlay.vertrag.test.ts
// Prüft den Komponentenvertrag am öffentlichen Einstieg.
import type { ComponentProps } from 'react';
import { expectTypeOf, it } from 'vitest';
import type { VerlaufOverlayProps } from './VerlaufOverlay';
import type { VerlaufOverlay } from './verlauf-overlay.index';

it('erhält die Props am öffentlichen Einstieg', () => {
  expectTypeOf<ComponentProps<typeof VerlaufOverlay>>().toEqualTypeOf<VerlaufOverlayProps>();
});
