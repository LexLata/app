// UiGroesseProvider.tsx
// Stellt UI-Größe, Skalierung und Plattformart der Stilrohwerte gemeinsam für
// einen Fensterbaum bereit. Desktop-Hauptfenster und Hilfsfenster verwenden den
// Standard 'desktop', die Mobile-Wurzel übergibt ausdrücklich 'mobile'. Die
// UI-Größe stammt auf beiden Plattformen aus derselben Einstellung.

import type { ReactElement } from 'react';
import {
  UiGroesseContext,
  UI_SKALIERUNG_WERTE,
  useStilPlattformart,
  useUiGroesse,
  type UiGroesse,
} from './useUiGroesse';
import type { Plattformart } from '@/lib/plattform/plattformart';

export function UiGroesseProvider({
  children,
  plattformart = 'desktop',
}: {
  children: ReactElement | ReactElement[];
  plattformart?: Plattformart;
}) {
  const faktor = UI_SKALIERUNG_WERTE[useUiGroesse()];
  return (
    <UiGroesseContext.Provider value={{ faktor, plattformart }}>
      {children}
    </UiGroesseContext.Provider>
  );
}

/** Wendet in einem Teilbaum eine noch nicht bestätigte UI-Größe mit derselben
 *  Ableitung an (mobile Einstellungsbearbeitung vor dem Schließen); Plattformart vom umgebenden Baum. */
export function LokaleUiGroesse({
  children,
  uiGroesse,
}: {
  children: ReactElement;
  uiGroesse: UiGroesse;
}) {
  const plattformart = useStilPlattformart();
  const faktor = UI_SKALIERUNG_WERTE[uiGroesse];
  return (
    <UiGroesseContext.Provider value={{ faktor, plattformart }}>
      {children}
    </UiGroesseContext.Provider>
  );
}
