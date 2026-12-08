// Gemeinsame Hinweise der Öffnen-Ansichten zu Vorbereitung und Importindex.
import { SuchleisteKeinErgebnis } from '@/components/suchanzeige/suchanzeige.index';
import type { OeffnenHinweise } from '@/hooks/oeffnen-treffer/oeffnen-treffer.index';

export function OeffnenSuchhinweise({ hinweise }: { hinweise: OeffnenHinweise }) {
  return (
    <>
      {hinweise.vorbereitung !== null && <SuchleisteKeinErgebnis text={hinweise.vorbereitung} />}
      {hinweise.importindexWirdGeladen && (
        <SuchleisteKeinErgebnis text="Importangebote werden geladen …" />
      )}
      {hinweise.importindexFehler && (
        <SuchleisteKeinErgebnis text="Importangebote konnten nicht geladen werden." />
      )}
    </>
  );
}
