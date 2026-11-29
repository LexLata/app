// Start- und Folgeprüfung nach Aktualisierung der Quellen.
import { messeMitHauptfaden } from '@/lib/utils/perfMessung';
import { pruefeMarkierungenBeimStart } from './markierungskonflikteSpeicher';
import { pruefeErforderlicheVollpruefung } from './markierungskonflikteSpeicher.pruefsteuerung';

/** Führt die gemessene Startprüfung aus und klärt danach offenen Vollprüfbedarf. */
export async function pruefeMarkierungenNachQuellenaktualisierung(): Promise<void> {
  await messeMitHauptfaden('Markierungsprüfung', pruefeMarkierungenBeimStart);
  // Ein Nachfolgefenster hat keine frühe Startvorbereitung und prüft den Bedarf frisch.
  await pruefeErforderlicheVollpruefung();
}
