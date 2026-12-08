// useMarkierungshistorie.ts
// Rückgängig/Wiederholen beider Apps mit gemeinsamer Erfolgsrückmeldung über dem
// Aktionskern. Je Hauptfenster genau eine Instanz: Desktop in useMarkierungen,
// Mobile in MobileApp. Menüanbindung und Verfügbarkeitsanzeige bleiben beim Aufrufer.

import { useRef } from 'react';
import {
  useMarkierungsaktionen,
  type Markierungsverfuegbarkeit,
} from '@/hooks/markierungen/aktionskern/aktionskern.index';
import { zeigeBanner } from '@/lib/banner/banner.index';
import { istGleichesGesetz } from '@/lib/domain/gesetz/gesetzesreferenz';
import type { Gesetzesreferenz } from '@/lib/domain/gesetz/gesetzTypes';

interface MarkierungshistorieOptionen {
  /** Wird wie beim Aktionskern beim ersten Aufruf festgelegt. */
  onVerfuegbarkeitAendern?: (verfuegbarkeit: Markierungsverfuegbarkeit) => void;
  /** Gesetz der aktuellen Ansicht; anderes oder kein Gesetz → Kurztitel in der Rückmeldung. */
  liesAktivesGesetz: () => Gesetzesreferenz | null | undefined;
}

export function useMarkierungshistorie({
  onVerfuegbarkeitAendern,
  liesAktivesGesetz,
}: MarkierungshistorieOptionen) {
  const aktionen = useMarkierungsaktionen({ onVerfuegbarkeitAendern });
  const liesAktivesGesetzRef = useRef(liesAktivesGesetz);
  liesAktivesGesetzRef.current = liesAktivesGesetz;

  /** Führt die Historienaktion aus; bei Erfolg erst `vorRueckmeldung`, dann das Erfolgsbanner. */
  async function fuehreAus(
    richtung: 'rueckgaengig' | 'wiederholen',
    vorRueckmeldung?: () => Promise<unknown>,
  ): Promise<boolean> {
    const gesetz = await aktionen[richtung]();
    if (!gesetz) return false;
    await vorRueckmeldung?.();
    const aktivesGesetz = liesAktivesGesetzRef.current();
    const text =
      richtung === 'rueckgaengig'
        ? 'Markierungsänderung rückgängig gemacht'
        : 'Markierungsänderung wiederholt';
    zeigeBanner({
      art: 'erfolg',
      text:
        aktivesGesetz && istGleichesGesetz(aktivesGesetz, gesetz)
          ? text
          : `${text} (${gesetz.kurztitel})`,
    });
    return true;
  }

  return { aktionen, fuehreAus };
}
