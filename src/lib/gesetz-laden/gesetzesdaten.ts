// Gleicht gelesene Gesetzesdaten fachlich ab: unabhängig von den flüchtigen Parse-IDs und
// von den Zeitangaben und dem Importweg.
import type { GesetzDarstellung } from '@/lib/domain/gesetz/gesetzTypes';

/** XML-IDs, Texte und Verweise bleiben Teil des Vergleichs; Laufzeit-IDs und Importmetadaten entfallen. */
function fachlicheGesetzesdaten(gesetz: GesetzDarstellung): string {
  const {
    quellabrufzeit: _q,
    letzteNeuerung: _n,
    quellabrufzeitVorhanden: _qVorhanden,
    letzteNeuerungVorhanden: _nVorhanden,
    importweg: _weg,
    ...inhalt
  } = gesetz;
  return JSON.stringify(inhalt, (feld, wert: unknown) => (feld === 'id' ? undefined : wert));
}

/**
 * Fachlich gleiche Daten behalten das bisherige Objekt samt Laufzeit-IDs; geänderte
 * Importmetadaten werden übernommen. Sonst gelten die neuen Daten als fachliche Änderung.
 */
export function gleicheGesetzesdatenAb(
  bisher: GesetzDarstellung | undefined,
  neu: GesetzDarstellung,
): { gesetz: GesetzDarstellung; fachlichGeaendert: boolean } {
  if (!bisher || (bisher !== neu && fachlicheGesetzesdaten(bisher) !== fachlicheGesetzesdaten(neu)))
    return { gesetz: neu, fachlichGeaendert: true };
  return { gesetz: uebernehmeGesetzImportmetadaten(bisher, neu), fachlichGeaendert: false };
}

export function uebernehmeGesetzImportmetadaten(
  bisher: GesetzDarstellung,
  neu: GesetzDarstellung,
): GesetzDarstellung {
  const {
    quellabrufzeit,
    letzteNeuerung,
    quellabrufzeitVorhanden,
    letzteNeuerungVorhanden,
    importweg,
  } = neu;
  const gleicheMetadaten =
    bisher.quellabrufzeit?.getTime() === quellabrufzeit?.getTime() &&
    bisher.letzteNeuerung?.getTime() === letzteNeuerung?.getTime() &&
    bisher.quellabrufzeitVorhanden === quellabrufzeitVorhanden &&
    bisher.letzteNeuerungVorhanden === letzteNeuerungVorhanden &&
    bisher.importweg === importweg;
  return gleicheMetadaten
    ? bisher
    : {
        ...bisher,
        quellabrufzeit,
        letzteNeuerung,
        quellabrufzeitVorhanden,
        letzteNeuerungVorhanden,
        importweg,
      };
}
