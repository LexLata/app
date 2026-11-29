// Bindet die Einstellung für das Ausblenden zusätzlicher Bedienelemente an die Oberfläche.
import { einstellungen } from '@/lib/einstellungen/einstellungen.index';
import { useEinstellung } from '@/hooks/einstellungen/useEinstellung';

export function useMinimalistischerModus() {
  const [minimalistischerModus, setMinimalistischerModus] = useEinstellung(
    einstellungen.minimalistischerModus,
  );

  return { minimalistischerModus, setMinimalistischerModus };
}
