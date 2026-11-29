// Bindet die Einstellung für die automatische Suche nach App-Updates an das Einstellungsfenster.
import { einstellungen } from '@/lib/einstellungen/einstellungen.index';
import { useEinstellung } from '@/hooks/einstellungen/useEinstellung';

export function useAppUpdatesAutomatischSuchen() {
  const [appUpdatesAutomatischSuchen, setAppUpdatesAutomatischSuchen] = useEinstellung(
    einstellungen.appUpdatesAutomatischSuchen,
  );
  return { appUpdatesAutomatischSuchen, setAppUpdatesAutomatischSuchen };
}

/** Liest die Einstellung vor der automatischen Updateprüfung. */
export const leseAppUpdatesAutomatischSuchen = einstellungen.appUpdatesAutomatischSuchen.lese;
