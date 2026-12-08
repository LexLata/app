// favoritAktionen.ts
//
// Fachliche Favoritenaktionen beider Apps. Kein eigener Bestand: maßgeblich sind
// die gemeinsame Persistenz (favoritenSpeicher.ts), der Favoritenstatus im Stand
// der speicherbaren Norm und das aktive Element, das die App übergibt.
// Umschalten ist die bewusste Umschalthandlung (Tastenkürzel, Menü, Schnellaktion);
// gezieltes Hinzufügen und Entfernen sind eigene Operationen.

import {
  liesSpeicherbareNorm,
  type Speicherbarkeit,
} from '@/lib/domain/aktives-element/aktives-element.index';
import { istGleichesGesetz } from '@/lib/domain/gesetz/gesetzesreferenz';
import type { Gesetzesreferenz } from '@/lib/domain/gesetz/gesetzTypes';
import {
  meldeNutzerdatenSpeicherfehler,
  umschaltenFuerAktivesElement,
} from '@/hooks/aktiveNormSpeichern';

const speicher = () => import('@/lib/persistenz/nutzerdaten/favoritenSpeicher');

/** Favoritenstatus laut Stand der speicherbaren Norm; andere Normen gelten als nicht gespeichert. */
function istFavoritLautStand(gesetz: Gesetzesreferenz, bezeichnung: string): boolean {
  const norm = liesSpeicherbareNorm();
  return (
    !!norm &&
    norm.istFavorit &&
    norm.bezeichnung === bezeichnung &&
    istGleichesGesetz(norm.gesetz, gesetz)
  );
}

/** Schaltet den Favoriten des aktiven Elements um; Hinweise und Fehler als Banner. */
export function favoritUmschalten(aktiv: Speicherbarkeit | null): Promise<boolean> {
  return umschaltenFuerAktivesElement(
    'Favorit',
    aktiv,
    istFavoritLautStand,
    async (gesetz, bezeichnung) => (await speicher()).umschaltenFavorit(gesetz, bezeichnung),
  );
}

/** Fügt einen Favoriten gezielt hinzu (vorhandene bleiben); Fehler als Banner. */
export async function favoritHinzufuegen(
  gesetz: Gesetzesreferenz,
  bezeichnung: string,
): Promise<void> {
  try {
    await (await speicher()).hinzufuegenFavoriten(gesetz, [bezeichnung]);
  } catch (fehler) {
    meldeNutzerdatenSpeicherfehler(fehler, 'Favorit konnte nicht gespeichert werden.');
  }
}

/** Entfernt einen Favoriten gezielt und idempotent; false nach gemeldetem Fehler. */
export async function favoritEntfernen(
  gesetz: Gesetzesreferenz,
  bezeichnung: string,
): Promise<boolean> {
  try {
    await (await speicher()).entferneFavorit(gesetz, bezeichnung);
    return true;
  } catch (fehler) {
    meldeNutzerdatenSpeicherfehler(fehler, 'Favorit konnte nicht entfernt werden.');
    return false;
  }
}
