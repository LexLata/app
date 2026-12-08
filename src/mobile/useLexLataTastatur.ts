// Einzeiliges Eingabemodell der mobilen Öffnen- und Volltextsuche.
// Native Tastatur unterdrücken: `readOnly` auf dem <input> ist – anders als
// `inputMode="none"` allein – sowohl auf iOS (WKWebView) als auch auf
// Android (WebView/Chrome) zuverlässig wirksam, siehe Recherche zum Plan.
// `inputMode="none"` wird zusätzlich gesetzt (schadet nicht, hilft auf
// manchen Plattformen zusätzlich). Der Input bleibt fokussierbar/tippbar,
// nur eben ohne native Tastatur.
//
// Cursor-Position: `readOnly`-Inputs erlauben weiterhin Tippen zum
// Positionieren des nativen Cursors (`selectionStart`/`selectionEnd`
// funktionieren normal). Wir lesen die Position bei Tap/Fokus aus dem Input
// aus (`cursorPosition`-State) und setzen sie nach jeder Eingabe über die
// LexLata-Tastatur programmatisch zurück auf den Input, damit der sichtbare
// native Cursor synchron zum Text bleibt.
//
// Cursor per Ziehen verschieben: die native "Lupe" zum Verschieben des
// Cursors in editierbarem Text ist Browser-/OS-Verhalten für editierbare
// Felder und bei readOnly-Inputs plattformübergreifend nicht zuverlässig
// (gleiches Problem wie beim blinkenden Caret). Wir bilden das daher
// pragmatisch selbst nach: bei Pointer-Down+Move auf dem Input wird die
// Cursor-Position laufend aus der x-Koordinate berechnet (Zeichenbreiten
// per Canvas gemessen, mit der Font des Inputs) und direkt gesetzt.

import { useCallback, useEffect, useLayoutEffect, useRef, useState, type RefObject } from 'react';
import { tastaturTextBearbeiten } from './tastaturTextBearbeiten';

interface UseLexLataTastaturParams {
  aktiv: boolean;
  wert: string;
  onWertAendern: (neuerWert: string) => void;
  /** Ref auf das <input>-Element, um den nativen Cursor zu lesen/zu setzen. */
  inputRef: RefObject<HTMLInputElement | null>;
}

export function useLexLataTastatur({
  aktiv,
  wert,
  onWertAendern,
  inputRef,
}: UseLexLataTastaturParams) {
  const [sichtbar, setSichtbar] = useState(false);
  const [cursorPosition, setCursorPosition] = useState(wert.length);

  // Merkt sich, ob die Cursor-Position gerade von uns selbst gesetzt wurde
  // (LexLata-Tastatur), um sie nach dem Value-Update erneut auf den Input
  // anzuwenden – bei readOnly-Inputs springt der native Cursor sonst nicht
  // automatisch mit, wenn sich `value` programmatisch ändert.
  const pendingCursorSync = useRef<number | null>(null);
  const eigeneSelektion = useRef<number | null>(null);

  useEffect(() => {
    if (pendingCursorSync.current === null) return;
    const position = pendingCursorSync.current;
    pendingCursorSync.current = null;
    const el = inputRef.current;
    if (el) {
      eigeneSelektion.current = position;
      el.setSelectionRange(position, position);
    }
  }, [wert, inputRef]);

  const cursorAusInputLesen = useCallback(() => {
    const el = inputRef.current;
    const position = el?.selectionStart;
    setCursorPosition(position != null ? position : wert.length);
  }, [wert, inputRef]);

  // Beim Umschalten übernimmt die LexLata-Tastatur die native Cursorposition
  // auch dann, wenn das editierbare Suchfeld durchgehend fokussiert blieb.
  useLayoutEffect(() => {
    const feld = inputRef.current;
    if (aktiv && feld?.selectionStart != null) setCursorPosition(feld.selectionStart);
  }, [aktiv, inputRef]);

  // Das select-Ereignis der eigenen Cursorsetzung trifft als Aufgabe verspätet
  // ein, bei schneller Hardwareeingabe erst nach der nächsten Taste; dieses Echo
  // darf die inzwischen weitergerückte Position nicht zurücksetzen.
  const selektionGeaendert = useCallback(() => {
    const echo = inputRef.current?.selectionStart === eigeneSelektion.current;
    eigeneSelektion.current = null;
    if (!echo) cursorAusInputLesen();
  }, [inputRef, cursorAusInputLesen]);

  // Canvas einmalig anlegen (nur zum Messen von Textbreiten, wird nie
  // gerendert) – vermeidet DOM-Layout-Messungen (fehleranfällig, siehe der
  // vorherige Bug mit dem gepolsterten Mirror-Span).
  const messCanvasRef = useRef<HTMLCanvasElement | null>(null);
  if (messCanvasRef.current == null) {
    messCanvasRef.current = document.createElement('canvas');
  }

  const positionAusXBerechnen = useCallback(
    (clientX: number): number => {
      const el = inputRef.current;
      if (!el) return cursorPosition;
      const ctx = messCanvasRef.current!.getContext('2d');
      if (!ctx) return cursorPosition;
      ctx.font = window.getComputedStyle(el).font;
      const rect = el.getBoundingClientRect();
      const paddingLeft = parseFloat(window.getComputedStyle(el).paddingLeft) || 0;
      // + el.scrollLeft: die x-Koordinate des Fingers ist relativ zum
      // sichtbaren Ausschnitt, die Textbreiten-Messung aber immer relativ zum
      // unverschobenen Textanfang (Position 0) – das muss zusammenpassen,
      // sobald der Text automatisch gescrollt wurde (siehe unten).
      const xImText = clientX - rect.left - paddingLeft + el.scrollLeft;

      let naehestePosition = 0;
      let kleinsteDistanz = Infinity;
      for (let i = 0; i <= wert.length; i++) {
        const breite = ctx.measureText(wert.slice(0, i)).width;
        const distanz = Math.abs(breite - xImText);
        if (distanz < kleinsteDistanz) {
          kleinsteDistanz = distanz;
          naehestePosition = i;
        }
      }
      return naehestePosition;
    },
    [wert, cursorPosition, inputRef],
  );

  // Randzone zum automatischen Weiterscrollen beim Ziehen (in Pixel) und
  // wie viel pro Zieh-Bewegung nachgeschoben wird.
  const SCROLL_RANDZONE_PX = 24;
  const SCROLL_SCHRITT_PX = 10;

  const scrollBeimZiehenPruefen = useCallback(
    (clientX: number) => {
      const el = inputRef.current;
      if (!el) return;
      const rect = el.getBoundingClientRect();
      if (clientX - rect.left < SCROLL_RANDZONE_PX) {
        el.scrollLeft = Math.max(0, el.scrollLeft - SCROLL_SCHRITT_PX);
      } else if (rect.right - clientX < SCROLL_RANDZONE_PX) {
        // Der Browser begrenzt scrollLeft automatisch auf scrollWidth-clientWidth.
        el.scrollLeft = el.scrollLeft + SCROLL_SCHRITT_PX;
      }
    },
    [inputRef],
  );

  const ziehtGeradeRef = useRef(false);
  const cursorPositionRef = useRef(cursorPosition);
  useEffect(() => {
    cursorPositionRef.current = cursorPosition;
  }, [cursorPosition]);

  const onPointerDownInput = useCallback(
    (e: React.PointerEvent<HTMLInputElement>) => {
      ziehtGeradeRef.current = true;
      setCursorPosition(positionAusXBerechnen(e.clientX));
    },
    [positionAusXBerechnen],
  );

  const onPointerMoveInput = useCallback(
    (e: React.PointerEvent<HTMLInputElement>) => {
      if (!ziehtGeradeRef.current) return;
      scrollBeimZiehenPruefen(e.clientX);
      setCursorPosition(positionAusXBerechnen(e.clientX));
    },
    [positionAusXBerechnen, scrollBeimZiehenPruefen],
  );

  const onPointerUpInput = useCallback(() => {
    if (!ziehtGeradeRef.current) return;
    ziehtGeradeRef.current = false;
    // Nicht den nativen Wert nachlesen (der die Bewegung beim Ziehen bei
    // readOnly-Inputs i. d. R. nicht mitverfolgt) – stattdessen die zuletzt
    // per Ziehen berechnete Position übernehmen und dem Input mitteilen,
    // damit ein anschließender einfacher Tap wieder vom richtigen Wert
    // ausgeht.
    const el = inputRef.current;
    if (el) el.setSelectionRange(cursorPositionRef.current, cursorPositionRef.current);
  }, [inputRef]);

  const eingabeAktivieren = () => {
    setSichtbar(true);
    cursorAusInputLesen();
  };
  const inputProps = {
    onFocus: eingabeAktivieren,
    onClick: eingabeAktivieren,
    ...(aktiv
      ? {
          readOnly: true as const,
          inputMode: 'none' as const,
          onSelect: selektionGeaendert,
          onPointerDown: onPointerDownInput,
          onPointerMove: onPointerMoveInput,
          onPointerUp: onPointerUpInput,
          onKeyDown: hardwareTaste,
        }
      : {}),
  };

  function bearbeite(zeichen: string | null) {
    const feld = inputRef.current;
    const position = Math.min(Math.max(cursorPosition, 0), wert.length);
    const start = feld?.selectionStart ?? position;
    const ende = feld?.selectionEnd ?? position;
    const schritt = tastaturTextBearbeiten(
      wert,
      start === ende ? position : start,
      start === ende ? position : ende,
      zeichen,
    );
    if (!schritt) return;
    const neuePosition = schritt.von + schritt.einfuegen.length;
    const neuerWert = wert.slice(0, schritt.von) + schritt.einfuegen + wert.slice(schritt.bis);
    onWertAendern(neuerWert);
    setCursorPosition(neuePosition);
    if (neuerWert === wert) feld?.setSelectionRange(neuePosition, neuePosition);
    else pendingCursorSync.current = neuePosition;
  }

  const tasteEingeben = (zeichen: string) => bearbeite(zeichen);
  const zeichenLoeschen = () => bearbeite(null);

  const schliessen = useCallback(() => setSichtbar(false), []);

  // Hardwaretastatur: readOnly verhindert native Zeicheneingabe, daher gehen
  // druckbare Zeichen und Rücktaste über dasselbe Eingabemodell wie die
  // LexLata-Tastatur (kein zweites Editiermodell). Kürzel mit Cmd/Strg, IME-
  // Komposition und übrige Tasten (Pfeile, Esc, Tab) bleiben unberührt.
  function hardwareTaste(e: React.KeyboardEvent<HTMLInputElement>) {
    if (e.defaultPrevented || e.nativeEvent.isComposing || e.metaKey || e.ctrlKey) return;
    if (e.key === 'Backspace') {
      e.preventDefault();
      zeichenLoeschen();
    } else if ([...e.key].length === 1) {
      e.preventDefault();
      tasteEingeben(e.key);
    }
  }

  return {
    /** Fokus, Cursor und Hardwarebedienung des einzeiligen Suchfelds. */
    inputProps,
    /** Ob die LexLataTastatur-Komponente gerade angezeigt werden soll. */
    tastaturSichtbar: aktiv && sichtbar,
    /** Aktuelle Cursor-Position im Text – für einen selbst gezeichneten
     *  blinkenden Cursor, da der native Caret bei readOnly-Inputs auf
     *  vielen mobilen Browsern nicht angezeigt wird. */
    cursorPosition,
    tasteEingeben,
    zeichenLoeschen,
    schliessen,
  };
}
