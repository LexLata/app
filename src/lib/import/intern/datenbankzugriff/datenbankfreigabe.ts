// Zentrale Freigabe der LexLata-Datenbank für Indexabruf, Datenbankdateien,
// gespeicherten Index und Übernahmen; zu jedem Prüfzeitpunkt neu gelesen.
import { einstellungen } from '@/lib/einstellungen/einstellungen.index';

/** Ohne Freigabe kein Datenbanknetz, kein Lesen des gespeicherten Index und keine
 * Übernahme. Laufende Vorgänge prüfen vor jedem neuen Abruf und jeder Übernahme erneut. */
export function istDatenbankFreigegeben(): boolean {
  return einstellungen.datenbankVerwenden.lese();
}
