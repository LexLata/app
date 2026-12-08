// lesezeichenAktionen.ts
//
// Fachliche Lesezeichenaktionen beider Apps. Kein eigener Bestand: maßgeblich
// sind die gemeinsame Persistenz (lesezeichenSpeicher.ts), der geladene Bestand
// (useLesezeichenBestand.ts) und das aktive Element, das die App übergibt.
//
// - Gruppierung: aufeinanderfolgende Einträge desselben Gesetzes (Datei ist
//   nach Gesetz sortiert) bilden eine Gruppe; gleiche Kurztitel verschiedener
//   Normgeber werden mit dem Normgeber-Anzeigenamen unterschieden.
// - Umschalten nur als bewusste Umschalthandlung (Tastenkürzel, Menü,
//   Schnellaktion); gezieltes Hinzufügen und Entfernen sind eigene Operationen.
// - Sammellöschung erst nach nativer Bestätigung.

import type { Speicherbarkeit } from '@/lib/domain/aktives-element/aktives-element.index';
import { istGleichesGesetz } from '@/lib/domain/gesetz/gesetzesreferenz';
import type { Gesetzesreferenz } from '@/lib/domain/gesetz/gesetzTypes';
import { unterscheidbarerKurztitel } from '@/lib/domain/gesetz/unterscheidbarerKurztitel';
import type { Lesezeichen } from '@/lib/persistenz/nutzerdaten/lesezeichenSpeicher';
import { nativeBestaetigung } from '@/lib/plattform/tauriHelpers';
import {
  meldeNutzerdatenSpeicherfehler,
  umschaltenFuerAktivesElement,
} from '@/hooks/aktiveNormSpeichern';

const speicher = () => import('@/lib/persistenz/nutzerdaten/lesezeichenSpeicher');

export interface LesezeichenGruppe {
  gesetz: Gesetzesreferenz;
  /** Kurztitel, bei gleichem Kurztitel verschiedener Normgeber mit Normgeber. */
  titel: string;
  eintraege: Lesezeichen[];
}

/** Gruppiert die (nach Gesetz sortierten) Lesezeichen nach Gesetzesreferenz. */
export function gruppiereLesezeichen(lesezeichen: readonly Lesezeichen[]): LesezeichenGruppe[] {
  const gruppen: Omit<LesezeichenGruppe, 'titel'>[] = [];
  for (const eintrag of lesezeichen) {
    const letzte = gruppen.at(-1);
    if (letzte && istGleichesGesetz(letzte.gesetz, eintrag.gesetz)) letzte.eintraege.push(eintrag);
    else gruppen.push({ gesetz: eintrag.gesetz, eintraege: [eintrag] });
  }
  const gesetze = gruppen.map((gruppe) => gruppe.gesetz);
  return gruppen.map((gruppe) => ({
    ...gruppe,
    titel: unterscheidbarerKurztitel(gruppe.gesetz, gesetze),
  }));
}

/** Ist die Norm als Lesezeichen gespeichert? */
export function istLesezeichen(
  lesezeichen: readonly Lesezeichen[],
  norm: { gesetz: Gesetzesreferenz; bezeichnung: string } | null,
): boolean {
  return (
    norm !== null &&
    lesezeichen.some(
      (e) => e.bezeichnung === norm.bezeichnung && istGleichesGesetz(e.gesetz, norm.gesetz),
    )
  );
}

/** Schaltet das Lesezeichen des aktiven Elements um; Hinweise und Fehler als Banner. */
export function lesezeichenUmschalten(
  aktiv: Speicherbarkeit | null,
  lesezeichen: readonly Lesezeichen[],
): Promise<boolean> {
  return umschaltenFuerAktivesElement(
    'Lesezeichen',
    aktiv,
    (gesetz, bezeichnung) => istLesezeichen(lesezeichen, { gesetz, bezeichnung }),
    async (gesetz, bezeichnung) => (await speicher()).umschaltenLesezeichen(gesetz, bezeichnung),
  );
}

/** Fügt ein Lesezeichen gezielt hinzu (vorhandene bleiben); Fehler als Banner. */
export async function lesezeichenHinzufuegen(eintrag: Lesezeichen): Promise<void> {
  try {
    await (await speicher()).hinzufuegenLesezeichen([eintrag]);
  } catch (fehler) {
    meldeNutzerdatenSpeicherfehler(fehler, 'Lesezeichen konnte nicht gespeichert werden.');
  }
}

/** Entfernt ein Lesezeichen gezielt und idempotent; false nach gemeldetem Fehler. */
export async function lesezeichenEntfernen(eintrag: Lesezeichen): Promise<boolean> {
  try {
    await (await speicher()).entferneLesezeichen(eintrag.gesetz, eintrag.bezeichnung);
    return true;
  } catch (fehler) {
    meldeNutzerdatenSpeicherfehler(fehler, 'Lesezeichen konnte nicht entfernt werden.');
    return false;
  }
}

/** Löscht nach nativer Bestätigung alle Lesezeichen; vor der Bestätigung keine Änderung. */
export async function alleLesezeichenLoeschenNachBestaetigung(): Promise<void> {
  const bestaetigt = await nativeBestaetigung('Wirklich alle Lesezeichen unwiderruflich löschen?', {
    title: 'Lesezeichen löschen',
    kind: 'warning',
    okLabel: 'Löschen',
    cancelLabel: 'Abbrechen',
  });
  if (!bestaetigt) return;
  try {
    await (await speicher()).loescheAlleLesezeichen();
  } catch (fehler) {
    meldeNutzerdatenSpeicherfehler(fehler, 'Lesezeichen konnten nicht gelöscht werden.');
  }
}
