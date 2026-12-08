// EinstellungenZeile.tsx
// Gemeinsame Zeile "Label links, Control rechts" für Einstellungen-
// Abschnitte (Dropdown, FarbAuswahlDropdown, o.ä.) – siehe Absprache
// Zeilenabstand-Vereinheitlichung. Ersetzt den zuvor 14× wortgleich
// kopierten Wrapper-Div (display: flex, justifyContent: space-between,
// alignItems: center) in AllgemeinAbschnitt.tsx, GesetzestextAbschnitt.tsx,
// WerkzeugeAbschnitt.tsx, ErweitertAbschnitt.tsx, SeitenleistenAbschnitt.tsx,
// MarkierungsfarbeAbschnitt.tsx.
//
// label ist bewusst ReactElement statt reinem String: deckt damit auch den
// Sonderfall "Lesbare Zeilenlänge" in GesetzestextAbschnitt.tsx ab
// (Checkbox+Text als linker Teil, Select als rechter Teil), ohne dass diese
// eine Zeile als Ausnahme aus dem gemeinsamen Muster herausfallen müsste
// (siehe Absprache).
//
// marginTop als expliziter Zahlen-Prop (nicht als bloßes ersteZeile-
// Boolean): manche Zeilen brauchen einen abweichenden Wert (z. B. 0 direkt
// nach einer Abschnitts-Überschrift oder als erste Zeile im Abschnitt) –
// explizit statt eines zweiten, verdeckten Sonderfalls.
//
// Reine Layout-Zeile: die Select-/FarbAuswahlDropdown-Gestaltung selbst
// (dropdownPadding(), Rahmen, Hintergrund) bleibt bewusst an der jeweiligen
// Verwendungsstelle – diese Komponente kennt nur die äußere Anordnung.
//
// marginTop ist ein unskalierter Rohwert (Standard 10, explizite 0 bzw.
// Abweichungen ebenso). Desktop übernimmt ihn wie bisher unverändert; auf
// Mobile wird er einmal mit dem UI-Faktor skaliert. Ebenfalls nur auf Mobile
// bricht das Control bei schmaler Breite unter die Beschriftung um, statt
// abgeschnitten zu werden.
import type { ReactElement } from 'react';
import { useStilPlattformart, useUiSkalierungsFaktor } from '@/hooks/einstellungen/useUiGroesse';
import { useAbstandRollen } from '@/hooks/stil/useAbstandRollen';
import { pxSkaliert } from '@/lib/stil/paddingRollen';

interface EinstellungenZeileProps {
  label: ReactElement;
  children: ReactElement;
  marginTop?: number;
}

export function EinstellungenZeile({ label, children, marginTop = 10 }: EinstellungenZeileProps) {
  const uiFaktor = useUiSkalierungsFaktor();
  const mobil = useStilPlattformart() === 'mobile';
  const abstandRollen = useAbstandRollen();
  return (
    <div
      style={{
        display: 'flex',
        justifyContent: 'space-between',
        alignItems: 'center',
        marginTop: mobil ? pxSkaliert(marginTop, uiFaktor) : marginTop,
        ...(mobil ? { flexWrap: 'wrap', gap: abstandRollen.standard } : {}),
      }}
    >
      {label}
      {children}
    </div>
  );
}
