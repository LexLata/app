// schliessvertrag.ts
//
// Schließvertrag einer Overlay-Ebene und seine Auswertung beim Schließen:
// erst alle Bedingungen prüfen (Bestätigung, fachliche Entscheidung), danach
// alle Abschlüsse ausführen. Den Ablauf über den Stapel steuert
// useOverlaySteuerung; hier liegt nur die Auswertung je Bedingungsliste.

import { nativeBestaetigung } from '@/lib/plattform/tauriHelpers';

/** Vom Inhalt der Ebene gemeldete Schließbedingungen. */
export interface Schliessvertrag {
  /** Schließen und Zurück sind vorübergehend nicht möglich. */
  gesperrt?: boolean;
  /** Text einer nativen Bestätigung vor dem Schließen (z. B. ungesicherte Eingaben). */
  bestaetigung?: string;
  /** Fachliche Entscheidung für diese Ebene, zusätzlich zu einfachen Bedingungen.
   *  Stabile Referenz je Vertragsstand. Die Funktion darf speichern, aber nicht
   *  selbst schließen. Bei entwertetem Signal keine neue Aktion beginnen. */
  entscheideSchliessen?: (signal: AbortSignal) => Promise<boolean>;
  /** Übernimmt die Änderungen der Ebene, nachdem alle betroffenen Ebenen das Schließen
   *  freigegeben haben und bevor ein Zielwechsel oder das Entfernen erfolgt. false
   *  verhindert das Schließen (z. B. Speicherfehler). Stabile Referenz je Vertragsstand;
   *  darf nicht selbst schließen. */
  abschliessen?: (signal: AbortSignal) => Promise<boolean>;
  /** Interne Zurück-Aktion des Inhalts; liefert false, wenn keine anstand. */
  zurueck?: () => boolean;
}

/** Beim Beginn eines Schließvorgangs festgehaltener Vertragsstand einer Ebene. */
export type Schliessbedingung = Pick<
  Schliessvertrag,
  'bestaetigung' | 'entscheideSchliessen' | 'abschliessen'
> & {
  id: number;
};

export function gleicherVertragsstand(bedingung: Schliessbedingung, vertrag?: Schliessvertrag) {
  return (
    vertrag?.bestaetigung === bedingung.bestaetigung &&
    vertrag?.entscheideSchliessen === bedingung.entscheideSchliessen &&
    vertrag?.abschliessen === bedingung.abschliessen
  );
}

async function pruefeSchliessbedingung(
  { bestaetigung, entscheideSchliessen }: Schliessbedingung,
  gueltig: () => boolean,
  signal: AbortSignal,
): Promise<boolean> {
  if (bestaetigung) {
    const zugestimmt = await nativeBestaetigung(bestaetigung).catch((fehler: unknown) => {
      console.error('Overlay-Bestätigung fehlgeschlagen:', fehler);
      return false;
    });
    if (!zugestimmt) return false;
  }
  if (!gueltig()) return false;
  if (!entscheideSchliessen) return true;
  try {
    return await entscheideSchliessen(signal);
  } catch (fehler) {
    console.error('Overlay-Schließentscheidung fehlgeschlagen:', fehler);
    return false;
  }
}

/** Prüft die Bedingungen nacheinander; false, sobald eine ablehnt oder der Vorgang
 *  ungültig wird. Ohne zu prüfende Bedingung synchron true, damit einfaches
 *  Schließen ohne Verzögerung erfolgt. */
export function pruefeSchliessbedingungen(
  bedingungen: readonly Schliessbedingung[],
  gueltig: () => boolean,
  signal: AbortSignal,
): true | Promise<boolean> {
  const zuPruefen = bedingungen.filter(
    ({ bestaetigung, entscheideSchliessen }) => bestaetigung || entscheideSchliessen,
  );
  if (zuPruefen.length === 0) return true;
  return (async () => {
    for (const bedingung of zuPruefen) {
      if (!(await pruefeSchliessbedingung(bedingung, gueltig, signal)) || !gueltig()) return false;
    }
    return true;
  })();
}

async function schliesseAb(
  { abschliessen }: Schliessbedingung,
  signal: AbortSignal,
): Promise<boolean> {
  if (!abschliessen) return true;
  try {
    return await abschliessen(signal);
  } catch (fehler) {
    console.error('Overlay-Abschluss fehlgeschlagen:', fehler);
    return false;
  }
}

/** Führt die Abschlüsse nacheinander aus. Bereits übernommene Ebenen bleiben
 *  übernommen, wenn eine spätere scheitert oder der Vorgang ungültig wird.
 *  Ohne Abschluss synchron true. */
export function schliesseAlleAb(
  bedingungen: readonly Schliessbedingung[],
  gueltig: () => boolean,
  signal: AbortSignal,
): true | Promise<boolean> {
  const mitAbschluss = bedingungen.filter(({ abschliessen }) => abschliessen);
  if (mitAbschluss.length === 0) return true;
  return (async () => {
    for (const bedingung of mitAbschluss) {
      if (!gueltig() || !(await schliesseAb(bedingung, signal))) return false;
    }
    return true;
  })();
}
