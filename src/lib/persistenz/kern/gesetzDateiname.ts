// Umkehrbare, plattformübergreifende Dateinamen für Gesetzesreferenzen.
import {
  kodierteDateiBasis,
  kurztitelDateiname,
} from '@/lib/domain/gesetz/gesetzDateinamenKodierung';
import { kurztitelVergleichsform } from '@/lib/domain/gesetz/kurztitelVergleich';
import { liesPflichtNormgeber } from '@/lib/domain/gesetz/gesetzesreferenz';
import type { Gesetzesreferenz } from '@/lib/domain/gesetz/gesetzTypes';

export const GESETZE_ORDNER = 'gesetze';
export const MARKIERUNGEN_ORDNER = 'markierungen';
export const FAVORITEN_ORDNER = 'favoriten';
export const NICHTAMTLICHE_TITEL_ORDNER = 'nichtamtliche-titel';

export const LESEZEICHEN_DATEINAME = 'lesezeichen.xml';
export const GESETZESKURZBEFEHLE_DATEINAME = 'gesetzeskurzbefehle.xml';
export const AUSGEWAEHLTE_GESETZE_ORDNER = 'ausgewaehlte-gesetze';
export const AUSGEWAEHLTE_GESETZE_DATEINAME = 'ausgewaehlte-gesetze.xml';

export const MARKIERUNGEN_SUFFIX = '-markierungen.xml';
export const FAVORITEN_SUFFIX = '-favoriten.xml';
export const NICHTAMTLICHE_TITEL_SUFFIX = '-nichtamtliche-titel.xml';

function pruefeReferenz(ref: Gesetzesreferenz): void {
  if (!ref.kurztitel) throw new Error('Der Kurztitel darf nicht leer sein.');
  liesPflichtNormgeber(ref.normgeber);
}

/** Dateibasis = Schreibweise der Gesetzesreferenz im Dateinamen, keine Identität. */
export function dateiBasis(ref: Gesetzesreferenz): string {
  pruefeReferenz(ref);
  return kodierteDateiBasis(ref);
}

/** Vergleichsform: Kurztitel kleinschreiben, Normgeber exakt erhalten. */
export function normalisierteDateiBasis(ref: Gesetzesreferenz): string {
  pruefeReferenz(ref);
  return kodierteDateiBasis({
    kurztitel: kurztitelVergleichsform(ref.kurztitel),
    normgeber: ref.normgeber,
  });
}

/** Liest ausschließlich gültige, umkehrbar kodierte Dateibasen. */
export function referenzAusDateiBasis(basis: string): Gesetzesreferenz | null {
  const trenner = basis.lastIndexOf('_');
  if (trenner <= 0) return null;
  const suffix = basis.slice(trenner + 1);
  try {
    const ref: Gesetzesreferenz = {
      kurztitel: decodeURIComponent(basis.slice(0, trenner)),
      normgeber: suffix,
    };
    // Hexziffern dürfen unabhängig von ihrer Schreibweise kodiert sein.
    const normalisiert = basis.replace(/%[\da-f]{2}/gi, (code) => code.toUpperCase());
    return dateiBasis(ref) === normalisiert ? ref : null;
  } catch {
    return null;
  }
}

/** Berechnet den Ressourcenpfad; die Verfügbarkeit prüft der Leser. */
export function nichtamtlicheTitelRessourcenPfad(ref: Gesetzesreferenz): string {
  pruefeReferenz(ref);
  const titel = kurztitelDateiname(ref.kurztitel);
  return `resources/${NICHTAMTLICHE_TITEL_ORDNER}/${ref.normgeber}/${titel}`;
}
