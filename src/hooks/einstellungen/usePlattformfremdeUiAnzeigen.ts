// Bindet die Einstellung für die Vorschau plattformfremder Bedienelemente an die Oberfläche.
import { einstellungen } from '@/lib/einstellungen/einstellungen.index';
import { useEinstellung } from '@/hooks/einstellungen/useEinstellung';

export function usePlattformfremdeUiAnzeigen() {
  const [plattformfremdeUiAnzeigen, setPlattformfremdeUiAnzeigen] = useEinstellung(
    einstellungen.plattformfremdeUiAnzeigen,
  );

  return { plattformfremdeUiAnzeigen, setPlattformfremdeUiAnzeigen };
}
