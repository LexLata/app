// Bindet die Einstellung zur Einbeziehung von Durchführungsakten bei der EU-Suche an die Oberfläche.
import { einstellungen } from '@/lib/einstellungen/einstellungen.index';
import { useEinstellung } from '@/hooks/einstellungen/useEinstellung';

export function useEuDurchfuehrungsaktSuche() {
  const [euDurchfuehrungsaktSuche, setEuDurchfuehrungsaktSuche] = useEinstellung(
    einstellungen.euDurchfuehrungsaktSuche,
  );
  return { euDurchfuehrungsaktSuche, setEuDurchfuehrungsaktSuche };
}
