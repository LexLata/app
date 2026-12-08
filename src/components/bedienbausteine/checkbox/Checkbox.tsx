// Checkbox.tsx
// Echtes Eingabefeld mit CSS-Kästchen und dekorativem Haken.
//
// Desktop: das native Eingabefeld ist selbst das 14er Kästchen.
// Mobile: 18er Kästchen. Mit umgebender Beschriftung (<label>, z. B.
// EinstellungenCheckboxZeile) ist die ganze Zeile das Touch-Ziel; die
// Checkbox selbst bleibt so groß wie das Kästchen. Ohne Beschriftung
// (aria-label gesetzt, standalone) ist das unsichtbar gezeichnete
// Eingabefeld selbst die Mindestbedienfläche, das sichtbare Kästchen liegt
// zentriert darunter. So gibt es genau ein Eingabefeld und keinen doppelten
// Toggle.
import { TextAttributElement } from '@/components/textanzeige/textanzeige.index';
import { Check } from '@phosphor-icons/react';
import { useStilPlattformart, useUiSkalierungsFaktor } from '@/hooks/einstellungen/useUiGroesse';
import { erzeugeCheckboxRolle } from '@/lib/stil/checkboxRolle';
import { mindestBedienflaeche } from '@/lib/stil/bedienflaeche';

interface CheckboxProps {
  checked: boolean;
  onChange: (checked: boolean) => void;
  disabled?: boolean;
  'aria-label'?: string;
}

function Haken({ disabled }: { disabled: boolean }) {
  return (
    <Check
      weight="bold"
      aria-hidden="true"
      style={{
        position: 'absolute',
        inset: 0,
        width: '100%',
        height: '100%',
        transform: 'scale(0.8)',
        pointerEvents: 'none',
        color: '#fff',
        opacity: disabled ? 0.4 : 1,
      }}
    />
  );
}

export function Checkbox({
  checked,
  onChange,
  disabled = false,
  'aria-label': ariaLabel,
}: CheckboxProps) {
  const faktor = useUiSkalierungsFaktor();
  const plattformart = useStilPlattformart();
  const kaestchen = erzeugeCheckboxRolle(faktor, checked, disabled, plattformart);
  const eingabe = {
    type: 'checkbox',
    checked,
    onChange: (event: { target: { checked: boolean } }) => onChange(event.target.checked),
    disabled,
    'aria-label': ariaLabel,
  } as const;

  if (plattformart === 'mobile' && ariaLabel !== undefined) {
    const flaeche = mindestBedienflaeche(faktor);
    return (
      <span
        style={{
          display: 'inline-flex',
          position: 'relative',
          flexShrink: 0,
          alignItems: 'center',
          justifyContent: 'center',
          width: flaeche,
          height: flaeche,
        }}
      >
        <span
          aria-hidden="true"
          style={{ ...kaestchen, position: 'relative', boxSizing: 'border-box' }}
        >
          {checked && <Haken disabled={disabled} />}
        </span>
        <TextAttributElement
          element="input"
          {...eingabe}
          style={{
            appearance: 'none',
            position: 'absolute',
            inset: 0,
            width: '100%',
            height: '100%',
            margin: 0,
            border: 'none',
            background: 'transparent',
            cursor: kaestchen.cursor,
          }}
        />
      </span>
    );
  }

  return (
    <span style={{ display: 'inline-flex', position: 'relative', flexShrink: 0 }}>
      <TextAttributElement element="input" {...eingabe} style={kaestchen} />
      {checked && <Haken disabled={disabled} />}
    </span>
  );
}
