// useEingabefeldStile.ts
// React-Anbindung des gemeinsamen Eingabefeld-Grundstils an UI-Größe und Plattformart.
import { useMemo } from 'react';
import { useStilPlattformart, useUiSkalierungsFaktor } from '@/hooks/einstellungen/useUiGroesse';
import { useTextRollen } from './useTextRollen';
import { useRadiusRollen } from './useRadiusRollen';
import { erzeugeEingabefeldStile, type EingabefeldStile } from '@/lib/stil/eingabefeldStile';

export function useEingabefeldStile(): EingabefeldStile {
  const faktor = useUiSkalierungsFaktor();
  const plattformart = useStilPlattformart();
  const textRollen = useTextRollen();
  const radiusRollen = useRadiusRollen();
  return useMemo(
    () => erzeugeEingabefeldStile(faktor, plattformart, textRollen, radiusRollen),
    [faktor, plattformart, textRollen, radiusRollen],
  );
}
