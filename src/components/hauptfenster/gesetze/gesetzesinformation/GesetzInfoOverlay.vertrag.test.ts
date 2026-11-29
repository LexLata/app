// GesetzInfoOverlay.vertrag.test.ts
// Prüft den Komponentenvertrag am öffentlichen Einstieg.
import type { ComponentProps } from 'react';
import { expectTypeOf, it } from 'vitest';
import type { GesetzInfoOverlayProps } from './GesetzInfoOverlay';
import type { GesetzInfoOverlay } from './gesetzesinformation.index';

it('erhält die Props am öffentlichen Einstieg', () => {
  expectTypeOf<ComponentProps<typeof GesetzInfoOverlay>>().toEqualTypeOf<GesetzInfoOverlayProps>();
});
