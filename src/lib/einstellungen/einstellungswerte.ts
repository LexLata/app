// Deutet Werte, deren zulässiger Bereich für Laufzeit, Export und XML übereinstimmt.
import type { Plattformart } from '@/lib/plattform/plattformart';
import {
  RANDBREITE_OPTIONEN,
  SCHRIFTGROESSE_WERTE,
  type Randbreite,
} from '@/lib/stil/gesetzTextDarstellung';

export const SEITENLEISTEN_GROESSEN = [36, 44, 56] as const;
export type SeitenleistenGroesse = (typeof SEITENLEISTEN_GROESSEN)[number];

export const MOBILE_TASTATUR_MODI = ['system', 'normeingaben', 'lexlata'] as const;
export type MobileTastaturModus = (typeof MOBILE_TASTATUR_MODI)[number];

/** Intervalle der automatischen Datenbankaktualisierung in Anzeigereihenfolge. */
const DATENBANK_AKTUALISIERUNGSINTERVALLE = [
  'nie',
  'stuendlich',
  'sechsstuendlich',
  'taeglich',
  'woechentlich',
] as const;
export type DatenbankAktualisierungsintervall =
  (typeof DATENBANK_AKTUALISIERUNGSINTERVALLE)[number];

export const einstellungswerte = {
  datenbankVerwenden(this: void, roh: string): boolean | undefined {
    if (roh === 'true') return true;
    if (roh === 'false') return false;
    return undefined;
  },
  datenbankAktualisierungsintervall(
    this: void,
    roh: string,
  ): DatenbankAktualisierungsintervall | undefined {
    return DATENBANK_AKTUALISIERUNGSINTERVALLE.find((wert) => wert === roh);
  },
  schriftgroesse(roh: string, plattform: Plattformart): number | undefined {
    const text = roh.replace(/^[ \t\r\n]+|[ \t\r\n]+$/g, '');
    const wert = Number(text);
    const { min, max } = SCHRIFTGROESSE_WERTE[plattform];
    return /^[+-]?[0-9]+$/.test(text) && wert >= min && wert <= max ? wert : undefined;
  },
  randbreite(this: void, roh: string): Randbreite | undefined {
    return RANDBREITE_OPTIONEN.find(({ wert }) => wert === roh)?.wert;
  },
  seitenleistenGroesse(this: void, roh: string): SeitenleistenGroesse | undefined {
    return SEITENLEISTEN_GROESSEN.find((wert) => String(wert) === roh);
  },
  seitenleisteLinks(this: void, roh: string): boolean | undefined {
    if (roh === 'true') return true;
    if (roh === 'false') return false;
    return undefined;
  },
  tastaturModus(this: void, roh: string): MobileTastaturModus | undefined {
    return MOBILE_TASTATUR_MODI.find((wert) => wert === roh);
  },
};

const wertpruefungen: Readonly<
  Partial<Record<string, (roh: string, plattform: Plattformart) => unknown>>
> = einstellungswerte;

export function istEinstellungswertGueltig(
  tag: string,
  roh: string,
  plattform: Plattformart,
): boolean {
  if (!Object.hasOwn(einstellungswerte, tag)) return true;
  return wertpruefungen[tag]?.(roh, plattform) !== undefined;
}
