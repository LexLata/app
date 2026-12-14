// Sichtbarer Cursor des einzeiligen LexLata-Suchfelds.
import { useLayoutEffect, useRef, useState, type CSSProperties, type RefObject } from 'react';

/** Mindestabstand des Cursors zum Rand des sichtbaren Textbereichs beim
 *  Mitscrollen (Messgeometrie in CSS-px, kein Gestaltungsmaß). */
const CURSOR_SICHTBARKEITSRAND = 4;

export function MobilerSuchcursor({
  inputRef,
  suchtext,
  cursorPosition,
  eingabeStil,
  platzFuerLoeschen = 0,
}: {
  inputRef: RefObject<HTMLInputElement | null>;
  suchtext: string;
  cursorPosition: number;
  eingabeStil: CSSProperties;
  platzFuerLoeschen?: number;
}) {
  // Selbst gezeichneter blinkender Cursor: der native Caret ist bei
  // readOnly-Inputs (LexLata-Tastatur-Modus) auf vielen mobilen Browsern
  // unsichtbar. Ein unsichtbarer Mirror-Span mit derselben Schrift wie das
  // Eingabefeld misst die Textbreite bis zur Cursor-Position; Innenabstand und
  // Rahmen werden aus der tatsächlich dargestellten Geometrie des Feldes
  // gelesen (getComputedStyle), nicht aus festen Werten – dadurch stimmt die
  // Position auch nach einem Wechsel der UI-Größe.
  //
  // Zusätzlich: automatisches Mitscrollen, wenn der Text länger ist als der
  // sichtbare Textbereich (Innenbreite ohne Innenabstände, rechts also ohne
  // Löschen-Knopf) – die Cursor-Position soll immer sichtbar bleiben.
  // `el.scrollLeft` wird direkt gesetzt (Inputs unterstützen das auch bei
  // readOnly); der Cursor-Balken zieht den Scroll-Offset von seiner Position ab.
  const mirrorSpanRef = useRef<HTMLSpanElement>(null);
  const [cursorLeftPx, setCursorLeftPx] = useState(0);
  useLayoutEffect(() => {
    const el = inputRef.current;
    const mirror = mirrorSpanRef.current;
    if (!el || !mirror) return;
    const geometrie = window.getComputedStyle(el);
    const innenLinks = parseFloat(geometrie.paddingLeft) || 0;
    const innenRechts = parseFloat(geometrie.paddingRight) || 0;
    const rahmenLinks = parseFloat(geometrie.borderLeftWidth) || 0;
    const textBreiteBisCursor = mirror.offsetWidth;
    const sichtbareTextBreite = el.clientWidth - innenLinks - innenRechts;
    const position = textBreiteBisCursor - el.scrollLeft;
    if (position > sichtbareTextBreite - CURSOR_SICHTBARKEITSRAND) {
      el.scrollLeft = textBreiteBisCursor - sichtbareTextBreite + CURSOR_SICHTBARKEITSRAND;
    } else if (position < CURSOR_SICHTBARKEITSRAND) {
      el.scrollLeft = Math.max(0, textBreiteBisCursor - CURSOR_SICHTBARKEITSRAND);
    }
    setCursorLeftPx(rahmenLinks + innenLinks + textBreiteBisCursor - el.scrollLeft);
  }, [
    suchtext,
    inputRef,
    cursorPosition,
    eingabeStil.fontSize,
    eingabeStil.padding,
    platzFuerLoeschen,
    eingabeStil.fontWeight,
  ]);

  return (
    <>
      <span
        ref={mirrorSpanRef}
        aria-hidden
        style={{
          position: 'absolute',
          top: 0,
          left: 0,
          visibility: 'hidden',
          whiteSpace: 'pre',
          fontSize: eingabeStil.fontSize,
          fontWeight: eingabeStil.fontWeight,
          fontFamily: 'var(--schrift)',
        }}
      >
        {/* eslint-disable-next-line lexlata/textanzeige-verbindlich -- Keine Textanzeige: unsichtbarer aria-hidden-Messspan enthält den originalen Suchslice für offsetWidth; MobileNormmodusErgebnisse.test.tsx prüft Unsichtbarkeit, Originalslice und Cursorposition. */}
        {suchtext.slice(0, cursorPosition)}
      </span>
      <span
        className="custom-cursor"
        aria-hidden
        style={{
          position: 'absolute',
          top: '20%',
          bottom: '20%',
          left: cursorLeftPx,
          // eslint-disable-next-line lexlata/keine-unskalierten-px -- Feste Strichstärke der selbst gezeichneten Einfügemarke wie beim nativen Caret; Skalierung würde die Linie unterschiedlich dick zeichnen.
          width: 1.5,
          background: 'var(--text-primaer)',
          pointerEvents: 'none',
        }}
      />
    </>
  );
}
