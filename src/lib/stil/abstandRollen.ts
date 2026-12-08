// abstandRollen.ts
//
// Es gilt der verbindliche Rollen- und Skalierungsvertrag für Desktop und
// Mobile im Kopfkommentar von textRollen.ts.
//
// Skalierte Flex-Abstände (gap) für Overlays/Fenster/Leisten, analog zu
// paddingRollen.ts/radiusRollen.ts – in einer eigenen Datei, weil Flex-Gap
// eine eigene Achse ist (Kind-Abstand innerhalb eines Containers), nicht
// Container-/Element-Padding.
//
// Hintergrund: `gap: 8` kam vor dieser Datei an 30 Stellen als unskaliertes
// Roh-Literal vor, `gap: 6` an 10, außerdem `gap: 10/12/14/16` an
// zusammengenommen 18 weiteren Stellen ohne erkennbaren inhaltlichen
// Unterschied (organisch gewachsene Varianz, keine bewusste Abstufung –
// siehe Rückfrage im Chat). Bewusst nur wenige Rollen statt einer Rolle pro
// vorgefundenem Zahlenwert:
//   sehrKompakt (4): eng zusammengehörige Elemente (Metazeilen, Unterüberschrift
//                 direkt über ihrem Inhalt)
//   kompakt  (6): kompakte Hilfsfenster-/Formular-Layouts (Eingabefeld-Zeilen,
//                 Checkbox-Zeilen, Trefferzeilen)
//   standard (8): häufigster Fall, praktisch jedes Overlay-Layout
//   gross   (12): Top-Level-Container größerer Overlays – vereinheitlicht
//                 aus den vormals 10/12/14/16 (siehe Verwendungsstellen)
//   abschnitt (24): Abstand zwischen größeren Inhaltsgruppen
// Die Rollen gelten für Desktop und Mobile mit denselben Rohwerten. Nur
// gleichartige 4-/24-Stellen auf diese Rollen umstellen, nicht jede zufällige
// 4-/24-px-Stelle.
//
// WICHTIG: wie bei paddingRollen.ts erwarten alle Rollen den UNSKALIERTEN
// Rohwert intern – faktor kommt direkt aus useUiSkalierungsFaktor() der
// aufrufenden Komponente.
import { pxSkaliert } from '@/lib/stil/paddingRollen';

const SEHR_KOMPAKT_ROH = 4;
const KOMPAKT_ROH = 6;
const STANDARD_ROH = 8;
const GROSS_ROH = 12;
const ABSCHNITT_ROH = 24;

export function erzeugeAbstandRollen(faktor: number) {
  return {
    sehrKompakt: pxSkaliert(SEHR_KOMPAKT_ROH, faktor),
    kompakt: pxSkaliert(KOMPAKT_ROH, faktor),
    standard: pxSkaliert(STANDARD_ROH, faktor),
    gross: pxSkaliert(GROSS_ROH, faktor),
    abschnitt: pxSkaliert(ABSCHNITT_ROH, faktor),
  };
}

export type AbstandRollen = ReturnType<typeof erzeugeAbstandRollen>;
