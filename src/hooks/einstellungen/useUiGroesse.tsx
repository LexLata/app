// Bindet die Einstellung für die Größe der Bedienelemente an den Fensterbaum.
import { einstellungen } from '@/lib/einstellungen/einstellungen.index';
import { useEinstellung } from '@/hooks/einstellungen/useEinstellung';
import { createContext, useContext } from 'react';
import type { UiGroesse } from '@/lib/einstellungen/einstellungen.index';
export type { UiGroesse } from '@/lib/einstellungen/einstellungen.index';

export const UI_SKALIERUNG_WERTE: Record<UiGroesse, number> = {
  klein: 0.9,
  normal: 1,
  gross: 1.15,
};

export function useUiGroesse() {
  const [uiGroesse, setUiGroesse] = useEinstellung(einstellungen.uiGroesse);

  return { uiGroesse, setUiGroesse };
}

// Der Provider stellt Größe und Skalierung für einen Fensterbaum gemeinsam bereit.
interface UiGroesseKontextWert {
  uiGroesse: UiGroesse;
  setUiGroesse: (wert: UiGroesse) => void;
  faktor: number;
}
export const UiGroesseContext = createContext<UiGroesseKontextWert>({
  uiGroesse: 'normal',
  setUiGroesse: () => {},
  faktor: 1,
});

export function useUiSkalierungsFaktor(): number {
  return useContext(UiGroesseContext).faktor;
}

// Die Anzeige und das Auswahlfeld beziehen ihren Wert aus demselben Provider.
export function useUiGroesseEinstellung() {
  const { uiGroesse, setUiGroesse } = useContext(UiGroesseContext);
  return { uiGroesse, setUiGroesse };
}
