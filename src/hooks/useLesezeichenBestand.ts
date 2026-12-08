// useLesezeichenBestand.ts
//
// Gemeinsamer geladener Lesezeichenbestand für Desktop
// (useLesezeichenUndFavoriten.ts) und Mobile (MobileApp.tsx) über die
// gemeinsame Persistenz (lesezeichenSpeicher.ts), aktualisiert über
// `lesezeichen-geaendert` (useNutzerdatenBestand.ts).

import type { Lesezeichen } from '@/lib/persistenz/nutzerdaten/lesezeichenSpeicher';
import { useNutzerdatenBestand } from './useNutzerdatenBestand';

const KEINE_LESEZEICHEN: Lesezeichen[] = [];

async function ladeLesezeichenBeiBedarf(): Promise<Lesezeichen[]> {
  const { ladeLesezeichen } = await import('@/lib/persistenz/nutzerdaten/lesezeichenSpeicher');
  return ladeLesezeichen();
}

export function useLesezeichenBestand(): { lesezeichen: Lesezeichen[]; geladen: boolean } {
  const { eintraege, geladen } = useNutzerdatenBestand(
    'lesezeichen-geaendert',
    ladeLesezeichenBeiBedarf,
    KEINE_LESEZEICHEN,
  );
  return { lesezeichen: eintraege, geladen };
}
