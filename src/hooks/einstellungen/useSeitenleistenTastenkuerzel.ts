// Verwaltet die positive Einstellung für Seitenleisten-Tastenkürzel; Standard: aus.
import { einstellungen } from '@/lib/einstellungen/einstellungen.index';
import { useEinstellung } from '@/hooks/einstellungen/useEinstellung';

export function useSeitenleistenTastenkuerzel() {
  const [seitenleistenTastenkuerzel, setSeitenleistenTastenkuerzel] = useEinstellung(
    einstellungen.seitenleistenTastenkuerzel,
  );

  return { seitenleistenTastenkuerzel, setSeitenleistenTastenkuerzel };
}
