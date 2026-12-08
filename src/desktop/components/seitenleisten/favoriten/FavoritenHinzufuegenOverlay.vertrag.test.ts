// FavoritenHinzufuegenOverlay.vertrag.test.ts
// Prüft den Komponentenvertrag am öffentlichen Einstieg.
import type { ComponentProps } from 'react';
import { expectTypeOf, it } from 'vitest';
import type { FavoritenHinzufuegenOverlayProps } from './FavoritenHinzufuegenOverlay';
import type { FavoritenHinzufuegenOverlay } from '@/desktop/components/seitenleisten/seitenleisten.index';

it('erhält die Props am öffentlichen Einstieg', () => {
  expectTypeOf<
    ComponentProps<typeof FavoritenHinzufuegenOverlay>
  >().toEqualTypeOf<FavoritenHinzufuegenOverlayProps>();
});
