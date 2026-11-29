// Das schreibende Fenster wendet die ausgewählte Einstellung unmittelbar an.
import { einstellungen } from '@/lib/einstellungen/einstellungen.index';
import { useEinstellung } from '@/hooks/einstellungen/useEinstellung';
import { farbschemaAnwenden } from './farbschemaAnwendung';
import type { Farbschema } from '@/lib/einstellungen/einstellungen.index';
export type { Farbschema } from '@/lib/einstellungen/einstellungen.index';

export function useFarbschema() {
  const [farbschema, setGespeichertesFarbschema] = useEinstellung(einstellungen.farbschema);

  function setFarbschema(neu: Farbschema) {
    setGespeichertesFarbschema(neu);
    void farbschemaAnwenden(neu);
  }

  return { farbschema, setFarbschema };
}
