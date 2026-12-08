// Nutzt den editierbaren nativen Textbereich für Cursor, Auswahl, Hardware und IME.
import { useCallback, useRef, useState, type RefObject } from 'react';
import { tastaturTextBearbeiten } from './tastaturTextBearbeiten';
import { useTastaturZurueckMelden } from './useSystemZurueck';

export function useMehrzeiligeLexLataTastatur({
  aktiv,
  textareaRef,
  onWertAendern,
}: {
  aktiv: boolean;
  textareaRef: RefObject<HTMLTextAreaElement | null>;
  onWertAendern: (wert: string) => void;
}) {
  const [fokussiert, setFokussiert] = useState(false);
  const komponiert = useRef(false);
  const schliessen = useCallback(() => setFokussiert(false), []);
  const sichtbar = aktiv && fokussiert;
  useTastaturZurueckMelden(sichtbar, schliessen);

  function bearbeite(zeichen: string | null) {
    const feld = textareaRef.current;
    if (!sichtbar || komponiert.current || !feld || feld.disabled || feld.readOnly) return;
    if (feld !== document.activeElement) return;
    const schritt = tastaturTextBearbeiten(
      feld.value,
      feld.selectionStart,
      feld.selectionEnd,
      zeichen,
    );
    if (!schritt) return;
    feld.setRangeText(schritt.einfuegen, schritt.von, schritt.bis, 'end');
    onWertAendern(feld.value);
  }

  return {
    sichtbar,
    bearbeite,
    beiFertig(aktion: () => void) {
      if (sichtbar && !komponiert.current && textareaRef.current === document.activeElement)
        aktion();
    },
    eingabeProps: {
      inputMode: aktiv ? ('none' as const) : undefined,
      onFocus: () => setFokussiert(true),
      onClick: () => setFokussiert(true),
      onBlur: () => {
        komponiert.current = false;
        schliessen();
      },
      onCompositionStart: () => {
        komponiert.current = true;
      },
      onCompositionEnd: () => {
        komponiert.current = false;
      },
    },
  };
}
