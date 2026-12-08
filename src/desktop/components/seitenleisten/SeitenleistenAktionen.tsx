// SeitenleistenAktionen.tsx
//
// Icon-Button-Primitive für die UI-Alternativen zu bisher nur
// per Kurzbefehl erreichbaren Aktionen (Favorit/Lesezeichen hinzufügen,
// Auf-/Zuklappen, Öffnen-Overlay). Ausgelagert, weil sowohl
// Lesezeichenleiste.tsx (Fußzeile: alle Buttons, oder alle außer Stern)
// als auch Favoritenleiste.tsx (Fußzeile: nur der Stern,
// siehe dortige Verdrahtung) dieselben Icons/denselben Button-Stil brauchen.
//
// "Minimalistischer Modus" (useMinimalistischerModus.ts) blendet diese
// Buttons komplett aus – das entscheiden die beiden aufrufenden Leisten
// selbst (jeweils per Bedingung um <SeitenleistenButtonZeile>), nicht diese
// Datei.

import type { ReactElement } from 'react';
import { useState } from 'react';
import { TextAttributElement } from '@/components/textanzeige/textanzeige.index';
import { leistenButtonStil } from '@/desktop/components/tableiste/tableisteStil';
import { BUTTON_PADDING_VERTIKAL_ROH } from '@/desktop/hooks/stil/useSeitenleistenButtonHoehe';
import { useUiSkalierungsFaktor } from '@/hooks/einstellungen/useUiGroesse';
import { pxSkaliert } from '@/lib/stil/paddingRollen';

// ---------------------------------------------------------------------------
// Icon-Button-Primitive
// ---------------------------------------------------------------------------

const BUTTON_PADDING_HORIZONTAL_ROH = 8;

interface SeitenleistenIconButtonProps {
  icon: ReactElement;
  titel: string;
  onClick: () => void;
  disabled?: boolean;
  /** Optische Hervorhebung (siehe Suche-Button: "am wichtigsten"). */
  betont?: boolean;
  /** Verankerungspunkt für EinfuehrungsOverlay.tsx (siehe dort:
   *  data-einfuehrung-ziel-Lookup). Setzt nur ein data-Attribut, hat sonst
   *  keine Wirkung – ohne aktive Einführung folgenlos. */
  einfuehrungsZiel?: string;
  /** Während der Einführung: ist dies gerade das im aktuellen Schritt
   *  erklärte Icon? Färbt es in der App-Akzentfarbe (var(--akzent), siehe
   *  useAppAkzentfarbe.ts) statt einer Umrandung – bewusst als React-Prop
   *  statt per direkter DOM-Manipulation, sonst würde jeder Re-Render
   *  (z. B. Hover-State) die Hervorhebung wieder überschreiben. */
  hervorgehoben?: boolean;
}

export function SeitenleistenIconButton({
  icon,
  titel,
  onClick,
  disabled,
  betont,
  einfuehrungsZiel,
  hervorgehoben,
}: SeitenleistenIconButtonProps) {
  const [hover, setHover] = useState(false);
  const uiFaktor = useUiSkalierungsFaktor();
  return (
    <TextAttributElement
      element="button"
      onPointerDown={(e) => e.stopPropagation()}
      onClick={onClick}
      disabled={disabled}
      title={titel}
      data-einfuehrung-ziel={einfuehrungsZiel}
      onMouseEnter={() => setHover(true)}
      onMouseLeave={() => setHover(false)}
      style={{
        ...leistenButtonStil(uiFaktor),
        padding: `${pxSkaliert(BUTTON_PADDING_VERTIKAL_ROH, uiFaktor)}px ${pxSkaliert(BUTTON_PADDING_HORIZONTAL_ROH, uiFaktor)}px`,
        width: '100%',
        outline: 'none',
        cursor: disabled ? 'default' : 'pointer',
        opacity: disabled ? 0.35 : 1,
        color: hervorgehoben
          ? 'var(--akzent)'
          : !disabled && hover
            ? 'var(--text-primaer)'
            : 'var(--text-sekundaer)',
        fontWeight: betont ? 700 : undefined,
      }}
    >
      {icon}
    </TextAttributElement>
  );
}
