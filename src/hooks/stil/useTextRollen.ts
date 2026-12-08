// useTextRollen.ts
// React-Anbindung für Text- und Icon-Größen; rechnet direkt aus den Rohwerten
// der Plattformart des umgebenden UiGroesseProvider.
import { useMemo } from 'react';
import { useStilPlattformart, useUiSkalierungsFaktor } from '@/hooks/einstellungen/useUiGroesse';
import { erzeugeTextRollen, erzeugeIconGroessen } from '@/lib/stil/textRollen';

export function useTextRollen() {
  const faktor = useUiSkalierungsFaktor();
  const plattformart = useStilPlattformart();
  return useMemo(() => erzeugeTextRollen(faktor, plattformart), [faktor, plattformart]);
}

export function useIconGroessen() {
  const faktor = useUiSkalierungsFaktor();
  const plattformart = useStilPlattformart();
  return useMemo(() => erzeugeIconGroessen(faktor, plattformart), [faktor, plattformart]);
}
