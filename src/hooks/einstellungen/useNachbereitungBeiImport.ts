// Bindet den Modus der Nachbereitung importierter Gesetzes-XML-Dateien an die Oberfläche.
import { einstellungen } from '@/lib/einstellungen/einstellungen.index';
import { useEinstellung } from '@/hooks/einstellungen/useEinstellung';

export function useNachbereitungBeiImport() {
  const [nachbereitungBeiImport, setNachbereitungBeiImport] = useEinstellung(
    einstellungen.nachbereitungBeiImport,
  );
  return { nachbereitungBeiImport, setNachbereitungBeiImport };
}
