// Nachrangige Bereitstellung eines fehlenden oder unbrauchbaren Datenbankindex beim App-Start.
import { liesGespeichertenDatenbankindex, rufeDatenbankindexAb } from './datenbankindexZugriff';

/** Ruft den Datenbankindex nur ab, wenn die Datenbank freigegeben ist und der gespeicherte Index
 * fehlt, ungültig ist oder eine nicht nutzbare Schemaversion hat. Ein gültiger Index bleibt
 * unabhängig vom Alter unverändert; ein Lesefehler belegt kein Fehlen. Nutzt die native
 * Abrufkoordination (gleichzeitige Abrufe teilen ein Ergebnis) und die atomare Speicherung.
 * Keine Gesetze, Importindizes oder Betriebszeitpunkte. Fehlschläge des Abrufs bleiben still; ein unerwarteter Fehler wird protokolliert; wirft nicht. */
export async function stelleFehlendenDatenbankindexBereit(): Promise<void> {
  try {
    const stand = await liesGespeichertenDatenbankindex();
    if (stand.art !== 'fehlend' && stand.art !== 'ungueltig' && stand.art !== 'version') return;
    // Ergebnis bewusst ungenutzt: Fehlschläge des fakultativen Abrufs bleiben still.
    await rufeDatenbankindexAb();
  } catch (fehler) {
    // Nicht erwartet (beide Zugriffe werfen nicht): nur protokollieren, kein Banner, kein Wurf.
    console.error('Datenbankindex konnte beim Start nicht bereitgestellt werden:', fehler);
  }
}
