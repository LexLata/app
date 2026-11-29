// Bindet die Präferenz für die EU-Fassung an die Oberfläche.
import { einstellungen } from '@/lib/einstellungen/einstellungen.index';
import { useEinstellung } from '@/hooks/einstellungen/useEinstellung';

export function useEuFassung() {
  const [euFassung, setEuFassung] = useEinstellung(einstellungen.euFassung);
  return { euFassung, setEuFassung };
}
