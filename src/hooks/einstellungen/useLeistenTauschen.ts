// Bindet die Einstellung zur Anordnung der Favoritenleiste und Lesezeichenleiste an die Oberfläche.
import { einstellungen } from '@/lib/einstellungen/einstellungen.index';
import { useEinstellung } from '@/hooks/einstellungen/useEinstellung';

export function useLeistenTauschen() {
  const [leistenTauschen, setLeistenTauschen] = useEinstellung(einstellungen.leistenTauschen);
  return { leistenTauschen, setLeistenTauschen };
}
