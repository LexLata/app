// SuchleisteKopf.tsx
// Gesteuertes Suchfeld mit Lösch-Knopf und fester Trennlinie zur Trefferliste.

import { X } from '@phosphor-icons/react';
import { Bedienknopf } from '@/components/bedienbausteine/bedienknopf/bedienknopf.index';
import { useButtonRollen } from '@/hooks/stil/useButtonRollen';
import { useIconGroessen } from '@/hooks/stil/useTextRollen';
import { TextAttributElement } from '@/components/textanzeige/textanzeige.index';
import type { ComponentProps, ReactElement, RefObject } from 'react';
import { useStilPlattformart, useUiSkalierungsFaktor } from '@/hooks/einstellungen/useUiGroesse';
import {
  overlayKopfPadding,
  overlayKopfPaddingMitLeiste,
  pxSkaliert,
} from '@/lib/stil/paddingRollen';
import { useEingabefeldStile } from '@/hooks/stil/useEingabefeldStile';
import { useAbstandRollen } from '@/hooks/stil/useAbstandRollen';

interface SuchleisteKopfProps {
  value: string;
  onChange: (wert: string) => void;
  platzhalter: string;
  disabled?: boolean;
  beschriftung?: string;
  inputRef?: RefObject<HTMLInputElement | null>;
  /** Ergänzt bei mobiler LexLata-Tastatur die Bedienung und den sichtbaren Cursor. */
  eingabeBedienung?: {
    props: Pick<
      ComponentProps<'input'>,
      | 'inputMode'
      | 'readOnly'
      | 'onFocus'
      | 'onClick'
      | 'onSelect'
      | 'onPointerDown'
      | 'onPointerMove'
      | 'onPointerUp'
      | 'onKeyDown'
    >;
  };
  cursor?: ReactElement;
  /** Bedienelement links vor dem Suchfeld (mobil z. B. Zurück). */
  vorn?: ReactElement;
  /** Bedienelemente rechts nach dem Suchfeld (mobil z. B. Menü). */
  aktionen?: ReactElement;
  mitModusleiste?: boolean;
  /** DOM-Marker für die Einführungstour (siehe EinfuehrungsOverlay.teilaktionen.ts)
   *  – nur bei Suchoverlay gesetzt. */
  dataEinfuehrungZiel?: string;
}

export function SuchleisteKopf({
  value,
  onChange,
  platzhalter,
  disabled = false,
  beschriftung,
  inputRef,
  dataEinfuehrungZiel,
  eingabeBedienung,
  cursor,
  vorn,
  aktionen,
  mitModusleiste = false,
}: SuchleisteKopfProps) {
  const plattformart = useStilPlattformart();
  const mobil = plattformart === 'mobile';
  const buttonRollen = useButtonRollen();
  const iconGroessen = useIconGroessen();
  const uiFaktor = useUiSkalierungsFaktor();
  const abstandRollen = useAbstandRollen();
  const eingabefeldStile = useEingabefeldStile();
  function loeschen() {
    onChange('');
    inputRef?.current?.focus({ preventScroll: mobil });
  }
  const eingabe = (
    <TextAttributElement
      element="input"
      ref={inputRef}
      data-einfuehrung-ziel={dataEinfuehrungZiel}
      value={value}
      onChange={(e) => onChange(e.target.value)}
      placeholder={platzhalter}
      aria-label={beschriftung}
      autoCorrect="off"
      autoCapitalize="none"
      spellCheck={false}
      disabled={disabled}
      inputMode={eingabeBedienung?.props.inputMode}
      readOnly={eingabeBedienung?.props.readOnly}
      onFocus={eingabeBedienung?.props.onFocus}
      onClick={eingabeBedienung?.props.onClick}
      onSelect={eingabeBedienung?.props.onSelect}
      onPointerDown={eingabeBedienung?.props.onPointerDown}
      onPointerMove={eingabeBedienung?.props.onPointerMove}
      onPointerUp={eingabeBedienung?.props.onPointerUp}
      onKeyDown={eingabeBedienung?.props.onKeyDown}
      style={{
        ...(mobil ? eingabefeldStile.suchfeld() : eingabefeldStile.rahmenlos()),
        flex: 1,
        ...(mobil ? { minWidth: 0 } : { fontSize: pxSkaliert(17, uiFaktor) }),
        color: 'var(--text-primaer)',
        fontFamily: 'var(--schrift)',
        caretColor: eingabeBedienung?.props.readOnly ? 'transparent' : undefined,
      }}
    />
  );
  return (
    <div
      style={{
        display: 'flex',
        alignItems: 'center',
        gap: abstandRollen.gross,
        // Nur Kurzform: ein später entferntes paddingBottom löscht sonst den unteren Abstand.
        padding: mitModusleiste
          ? overlayKopfPaddingMitLeiste(uiFaktor, plattformart, abstandRollen.kompakt)
          : overlayKopfPadding(uiFaktor, plattformart),
        flexShrink: 0,
        // Ohne Modusleiste trennt der Suchkopf die Eingabe direkt von den Treffern.
        borderBottom: mitModusleiste ? undefined : '1px solid var(--rahmen)',
      }}
    >
      {vorn}
      {eingabeBedienung ? (
        <div style={{ position: 'relative', display: 'flex', flex: 1, minWidth: 0 }}>
          {eingabe}
          {cursor}
        </div>
      ) : (
        eingabe
      )}

      {mobil === true && value.length > 0 && !disabled && (
        <Bedienknopf
          onClick={loeschen}
          beschriftung="Eingabe löschen"
          stil={buttonRollen.iconButton()}
        >
          <X size={iconGroessen.iconButton} />
        </Bedienknopf>
      )}
      {!!value && !disabled && !mobil && (
        <TextAttributElement
          element="button"
          onClick={loeschen}
          title="Eingabe löschen"
          style={{
            background: 'none',
            border: 'none',
            cursor: 'pointer',
            color: 'var(--symbol-gedaempft)',
            fontSize: pxSkaliert(16, uiFaktor),
            padding: 0,
            lineHeight: 1,
            display: 'flex',
          }}
          onMouseEnter={(e) => (e.currentTarget.style.color = 'var(--text-primaer)')}
          onMouseLeave={(e) => (e.currentTarget.style.color = 'var(--symbol-gedaempft)')}
        >
          <svg
            width={pxSkaliert(16, uiFaktor)}
            height={pxSkaliert(16, uiFaktor)}
            viewBox="0 0 16 16"
            fill="none"
          >
            <circle cx="8" cy="8" r="7" fill="currentColor" opacity="0.35" />
            <line
              x1="5.5"
              y1="5.5"
              x2="10.5"
              y2="10.5"
              stroke="currentColor"
              strokeWidth="1.5"
              strokeLinecap="round"
            />
            <line
              x1="10.5"
              y1="5.5"
              x2="5.5"
              y2="10.5"
              stroke="currentColor"
              strokeWidth="1.5"
              strokeLinecap="round"
            />
          </svg>
        </TextAttributElement>
      )}
      {aktionen}
    </div>
  );
}
