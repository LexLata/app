// Bindet die drei Einstellungen zum Kopieren von Zitaten an die Oberfläche.
import { einstellungen } from '@/lib/einstellungen/einstellungen.index';
import { useEinstellung } from '@/hooks/einstellungen/useEinstellung';

export function useZitatAbkuerzungen() {
  const [abkuerzungenAktiv, setAbkuerzungenAktiv] = useEinstellung(einstellungen.abkuerzungenAktiv);
  const [ohnePunkt, setOhnePunkt] = useEinstellung(einstellungen.ohnePunkt);
  const [roemischeAbsaetze, setRoemischeAbsaetze] = useEinstellung(einstellungen.roemischeAbsaetze);

  return {
    abkuerzungenAktiv,
    setAbkuerzungenAktiv,
    ohnePunkt,
    setOhnePunkt,
    roemischeAbsaetze,
    setRoemischeAbsaetze,
  };
}
