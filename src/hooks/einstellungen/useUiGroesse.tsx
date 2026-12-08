// Bindet die Einstellung für die Größe der Bedienelemente an den Fensterbaum.
import { einstellungen } from '@/lib/einstellungen/einstellungen.index';
import { useEinstellung } from '@/hooks/einstellungen/useEinstellung';
import { createContext, useContext } from 'react';
import type { UiGroesse } from '@/lib/einstellungen/einstellungen.index';
import type { Plattformart } from '@/lib/plattform/plattformart';
export type { UiGroesse } from '@/lib/einstellungen/einstellungen.index';

export const UI_SKALIERUNG_WERTE: Record<UiGroesse, number> = {
  klein: 0.9,
  normal: 1,
  gross: 1.15,
};

/** Reihenfolge und Bezeichnungen der Einstellung „Größe der Bedienelemente“,
 *  gemeinsam für Desktop-Einstellungen und mobile Einstellungen. */
export const UI_GROESSEN: readonly UiGroesse[] = ['klein', 'normal', 'gross'];
export const UI_GROESSE_BEZEICHNUNG: Record<UiGroesse, string> = {
  klein: 'Klein',
  normal: 'Normal',
  gross: 'Groß',
};

export function useUiGroesse() {
  const [uiGroesse] = useEinstellung(einstellungen.uiGroesse);
  return uiGroesse;
}

// Der Provider stellt Größe, Skalierung und die Plattformart der
// Stilrohwerte für einen Fensterbaum gemeinsam bereit. Ohne Provider
// (Tests, Browser-Fallback einzelner Bausteine) gelten Faktor 1 und Desktop.
interface UiGroesseKontextWert {
  faktor: number;
  plattformart: Plattformart;
}
export const UiGroesseContext = createContext<UiGroesseKontextWert>({
  faktor: 1,
  plattformart: 'desktop',
});

// Plattformart, deren Rohgrößen die Stilrollen dieses Fensterbaums verwenden.
export function useStilPlattformart(): Plattformart {
  return useContext(UiGroesseContext).plattformart;
}

export function useUiSkalierungsFaktor(): number {
  return useContext(UiGroesseContext).faktor;
}
