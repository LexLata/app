// Listenzeile.tsx
// Gemeinsame Grundlage interaktiver Listenzeilen (Treffer-, später
// Sammlungszeilen): Innenabstand aus zeilePadding(), waagerechte Ausrichtung,
// Markierungsfläche, tatsächliche Bedienfläche und dezente Drück-Rückmeldung
// bei Touch/Stift. Inhaltslayout, Auswahl-, Hover-, Tastatur- und
// Aktivierungslogik bestimmt der Aufrufer; die Zeile setzt keine Hover-Fläche
// und ist nur auf Wunsch (fokussierbar) selbst fokussierbar (Tastaturauswahl
// bleibt z. B. im Suchfeld).
//
// Plattformart 'mobile': Mindesthöhe = gemeinsame Mindestbedienfläche;
// zweizeilige Inhalte lassen die Zeile wachsen (keine feste Höhe). Getrennte
// Zusatzaktionen (z. B. Stern, Drei-Punkte) gehören später als eigene Buttons
// NEBEN den aktivierbaren Bereich, nicht als verschachtelte Buttons hinein.
import {
  useState,
  type KeyboardEventHandler,
  type MouseEventHandler,
  type ReactElement,
} from 'react';
import { useStilPlattformart, useUiSkalierungsFaktor } from '@/hooks/einstellungen/useUiGroesse';
import { useAbstandRollen } from '@/hooks/stil/useAbstandRollen';
import { zeilePadding } from '@/lib/stil/paddingRollen';
import { mindestBedienflaeche } from '@/lib/stil/bedienflaeche';

interface ListenzeileProps {
  /** Aktuell (per Tastatur oder Maus) ausgewählte Zeile. */
  markiert: boolean;
  onClick: MouseEventHandler<HTMLDivElement>;
  onMouseMove?: MouseEventHandler<HTMLDivElement>;
  /** Position in der Liste, z. B. für scrollIntoView des Aufrufers. */
  'data-idx'?: number;
  /** Stabile Kennung des Auslösers bei Wiederherstellung eines Overlays. */
  'data-fokusursprung'?: string;
  /** Selbst fokussierbare Zeile (z. B. Sammlungszeilen): Buttonsemantik mit
   *  Tastaturbedienung durch den Aufrufer (onKeyDown). Ohne Angabe bleibt die
   *  Zeile unfokussierbar (Tastaturauswahl z. B. im Suchfeld). */
  fokussierbar?: boolean;
  /** Unverfügbare Aktion mit Buttonsemantik, ohne Fokus- oder Zeigeraktivierung. */
  deaktiviert?: boolean;
  onKeyDown?: KeyboardEventHandler<HTMLDivElement>;
  /** Zugänglicher aktiver Zustand (aria-current), unabhängig von der Farbe. */
  aktuell?: boolean;
  /** Klappzustand einer Gruppenzeile. */
  aufgeklappt?: boolean;
  children: ReactElement | ReactElement[];
}

export function Listenzeile({
  markiert,
  onClick,
  onMouseMove,
  'data-idx': dataIdx,
  'data-fokusursprung': fokusursprung,
  fokussierbar = false,
  deaktiviert = false,
  onKeyDown,
  aktuell = false,
  aufgeklappt,
  children,
}: ListenzeileProps) {
  const uiFaktor = useUiSkalierungsFaktor();
  const plattformart = useStilPlattformart();
  const abstandRollen = useAbstandRollen();
  const [gedrueckt, setzeGedrueckt] = useState(false);
  const loslassen = () => setzeGedrueckt(false);
  const flaeche = markiert
    ? 'color-mix(in srgb, var(--akzent) 14%, transparent)'
    : gedrueckt
      ? 'var(--hover)'
      : 'transparent';
  return (
    <div
      data-idx={dataIdx}
      data-fokusursprung={fokusursprung}
      role={fokussierbar || deaktiviert ? 'button' : undefined}
      tabIndex={fokussierbar && !deaktiviert ? 0 : undefined}
      aria-disabled={deaktiviert || undefined}
      aria-expanded={aufgeklappt}
      aria-current={aktuell ? 'true' : undefined}
      onKeyDown={deaktiviert ? undefined : onKeyDown}
      onClick={deaktiviert ? undefined : onClick}
      onMouseMove={deaktiviert ? undefined : onMouseMove}
      onPointerDown={(event) => {
        if (!deaktiviert && event.pointerType !== 'mouse') setzeGedrueckt(true);
      }}
      onPointerUp={loslassen}
      onPointerLeave={loslassen}
      onPointerCancel={loslassen}
      style={{
        display: 'flex',
        alignItems: 'center',
        gap: abstandRollen.gross,
        padding: zeilePadding(uiFaktor, plattformart),
        boxSizing: 'border-box',
        ...(plattformart === 'mobile' ? { minHeight: mindestBedienflaeche(uiFaktor) } : {}),
        background: flaeche,
        cursor: deaktiviert ? 'default' : 'pointer',
        transition: 'background 0.08s',
      }}
    >
      {children}
    </div>
  );
}
