// Bedienknopf.tsx
// Gemeinsame Interaktionslogik regulärer Buttons: native Buttonsemantik
// (Tastatur über Enter/Leertaste, Fokusring aus index.css), zugänglicher Name,
// deaktivierter Zustand und dezente Drück-Rückmeldung bei Touch/Stift.
// Das Aussehen kommt unverändert aus buttonRollen (Parameter `stil`); der
// Baustein kopiert keine Rolle und setzt keine Hover-Fläche, sodass nach
// Touch keine Hover-Markierung stehen bleibt. Desktop-Aufrufer mit eigenem
// Hover ergänzen ihn wie bisher über onMouseEnter/onMouseLeave. Mausbedienung
// erhält keine zusätzliche Drück-Rückmeldung (Desktop unverändert).
import { useState, type CSSProperties, type MouseEventHandler, type ReactElement } from 'react';
import { TextAttributElement } from '@/components/textanzeige/textanzeige.index';

// Deckkraft während des Drückens; nur bei bedienbarem Knopf.
const GEDRUECKT_DECKKRAFT = 0.7;

interface BedienknopfProps {
  /** Fertiger Stil aus buttonRollen (ggf. mit lokalen Layout-Ergänzungen). */
  stil: CSSProperties;
  onClick: MouseEventHandler<HTMLButtonElement>;
  disabled?: boolean;
  /** Zugänglicher Name (aria-label), Pflicht bei Icon-Buttons ohne sichtbaren
   *  Text. Eigener Propname, weil sichtbare Textattribute nur über
   *  TextAttributElement übergeben werden (Regel textanzeige-verbindlich). */
  beschriftung?: string;
  /** Tooltip (title), siehe beschriftung. */
  titel?: string;
  onMouseEnter?: MouseEventHandler<HTMLButtonElement>;
  onMouseLeave?: MouseEventHandler<HTMLButtonElement>;
  children: ReactElement | ReactElement[];
}

export function Bedienknopf({
  stil,
  onClick,
  disabled = false,
  beschriftung,
  titel,
  onMouseEnter,
  onMouseLeave,
  children,
}: BedienknopfProps) {
  const [gedrueckt, setzeGedrueckt] = useState(false);
  const loslassen = () => setzeGedrueckt(false);
  const sichtbarGedrueckt = gedrueckt && !disabled;
  return (
    <TextAttributElement
      element="button"
      type="button"
      onClick={onClick}
      disabled={disabled}
      aria-label={beschriftung}
      title={titel}
      onMouseEnter={onMouseEnter}
      onMouseLeave={onMouseLeave}
      data-gedrueckt={sichtbarGedrueckt ? 'true' : undefined}
      onPointerDown={(event) => {
        if (!disabled && event.pointerType !== 'mouse') setzeGedrueckt(true);
      }}
      onPointerUp={loslassen}
      onPointerLeave={loslassen}
      onPointerCancel={loslassen}
      style={sichtbarGedrueckt ? { ...stil, opacity: GEDRUECKT_DECKKRAFT } : stil}
    >
      {children}
    </TextAttributElement>
  );
}
