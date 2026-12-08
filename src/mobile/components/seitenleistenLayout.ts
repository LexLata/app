// seitenleistenLayout.ts
// Geometrie der fünf Bedieninseln im gemessenen inneren Leistenviewport.
const BUTTON_ANZAHL = 9;
const ABSTANDS_ANZAHL = 4;
const KLEINSTE_BUTTONSEITE = 36;
const KLEINSTER_INSELABSTAND = 6;
const GROESSTER_INSELABSTAND = 20;

export const SEITENLEISTEN_AUSSENABSTAND = 4;

export function berechneSeitenleistenLayout(innenhoehe: number, wunschgroesse: number) {
  const platzFuerButtons = innenhoehe - ABSTANDS_ANZAHL * KLEINSTER_INSELABSTAND;
  const buttonseite = Math.max(
    KLEINSTE_BUTTONSEITE,
    Math.min(wunschgroesse, Math.floor(platzFuerButtons / BUTTON_ANZAHL)),
  );
  const inselabstand = Math.max(
    KLEINSTER_INSELABSTAND,
    Math.min(GROESSTER_INSELABSTAND, (innenhoehe - BUTTON_ANZAHL * buttonseite) / ABSTANDS_ANZAHL),
  );
  return {
    buttonseite,
    inselabstand,
    ueberlauf: platzFuerButtons < BUTTON_ANZAHL * buttonseite,
  };
}
