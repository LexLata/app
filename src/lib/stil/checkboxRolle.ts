// checkboxRolle.ts
// Einheitliche Checkbox unabhängig von der nativen Fensteraktivierung.
import type { Properties } from 'csstype';
import { pxSkaliert } from '@/lib/stil/paddingRollen';
import { erzeugeRadiusRollen } from '@/lib/stil/radiusRollen';
import type { Plattformart } from '@/lib/plattform/plattformart';

// Kantenlänge des sichtbaren Kästchens (CSS-px bei UI-Größe Normal). Die
// tatsächlich bedienbare Fläche ist davon unabhängig (siehe Checkbox.tsx und
// bedienflaeche.ts).
const KAESTCHEN_ROH: Record<Plattformart, number> = { desktop: 14, mobile: 18 };

// Gleicher Typ wie React-`CSSProperties`; Werte bleiben direkt an `style` übergebbar.
type CSSProperties = Properties<string | number>;

export function erzeugeCheckboxRolle(
  faktor: number,
  checked: boolean,
  disabled: boolean,
  plattformart: Plattformart,
): CSSProperties {
  const kante = pxSkaliert(KAESTCHEN_ROH[plattformart], faktor);
  return {
    appearance: 'none',
    width: kante,
    height: kante,
    margin: 0,
    borderRadius: erzeugeRadiusRollen(faktor).klein,
    // Feste 1-CSS-Pixel-Haarlinie begrenzt das Kästchen; Skalierung würde die Dicke ändern.
    // Stilrollen sind zentral vom Rohpixel-Lint ausgenommen; keine lokale Unterdrückung nötig.
    border: checked ? '1px solid var(--akzent-einheitlich)' : '1px solid var(--rahmen)',
    background: checked ? 'var(--akzent-einheitlich)' : 'var(--bg-eingabe)',
    cursor: disabled ? 'not-allowed' : 'pointer',
    opacity: disabled ? 0.4 : 1,
  };
}
