// FensterEingabeFeld.tsx
//
// Gemeinsames Freitext-Eingabefeld für Kommentar-/Verweismarkierung-Fenster:
// Textarea mit automatischem Wachsen nach unten (kein Scrollen innerhalb
// des Felds selbst) – vorher in KommentarFormular.tsx und
// VerweismarkierungFormular.tsx praktisch wortgleich dupliziert (siehe
// Absprache Formular-Vereinheitlichung). `rows`/`minHeight` bleiben bewusst
// Props: Kommentar (mehrzeiliger, rows=2/minHeight=50) und Verweismarkierung
// (einzeiliger, rows=1/minHeight=30) unterscheiden sich hier tatsächlich,
// keine zufällige Abweichung.

import { TextAnzeige, TextAttributElement } from '@/components/textanzeige/textanzeige.index';
import { isTauri } from '@tauri-apps/api/core';
import { useEffect, useId, useLayoutEffect, type ComponentProps, type RefObject } from 'react';
import { useTextRollen } from '@/hooks/stil/useTextRollen';
import { useUiSkalierungsFaktor } from '@/hooks/einstellungen/useUiGroesse';
import { pxSkaliert } from '@/lib/stil/paddingRollen';
import { useAbstandRollen } from '@/hooks/stil/useAbstandRollen';
import { useEingabefeldStile } from '@/hooks/stil/useEingabefeldStile';
import { rufeBefehl } from '@/lib/plattform/tauri-befehle/tauri-befehle.index';
import { plattformFallsBekannt } from '@/lib/plattform/tauriHelpers';

export type FensterEingabeBedienung = Pick<
  ComponentProps<'textarea'>,
  'inputMode' | 'onFocus' | 'onClick' | 'onBlur' | 'onCompositionStart' | 'onCompositionEnd'
>;

interface FensterEingabeFeldProps {
  value: string;
  cursorAmEnde: boolean;
  disabled: boolean;
  nurLesen?: boolean;
  /** Browser-Default-Zeilenzahl vor der ersten automatischen Höhenanpassung
   *  (siehe Kommentar oben: unterscheidet sich zwischen den beiden
   *  Verwendungsstellen). */
  rows: number;
  /** Mindesthöhe bei normaler UI-Größe; skaliert wie Schrift und Innenabstand. */
  minHeight: number;
  platzhalter?: string;
  /** Optionaler Hinweistext oberhalb des Felds (z.B. "Groß-/Kleinschreibung
   *  ist relevant" bei VerweismarkierungFenster). */
  hinweisText?: string;
  textareaRef: RefObject<HTMLTextAreaElement | null>;
  onChange: (wert: string) => void;
  /** Enter (ohne ⇧) löst die Hauptaktion des Fensters aus, siehe
   *  Verwendungsstellen. */
  onEnter?: () => void;
  automatischFokussieren?: boolean;
  schreibunterstuetzung?: boolean;
  mobileEingabe?: 'kommentar' | 'verweis';
  eingabeBedienung?: FensterEingabeBedienung;
}

function hoeheAnpassen(feld: HTMLTextAreaElement) {
  // Während der Messung hält die Hülle die bisherige Höhe. Sonst schrumpft der
  // Formularbereich kurz, seine Scrollleiste verschwindet, und gemessen wird
  // mit größerer Breite – lange Texte bekämen zu wenige Zeilen.
  const huelle = feld.parentElement;
  if (huelle) huelle.style.minHeight = `${huelle.offsetHeight}px`;
  feld.style.height = 'auto';
  // scrollHeight enthält den Innenabstand, aber bei border-box nicht den
  // Rahmen. Ohne ihn fehlen unten Pixel, sobald die Mindesthöhe nicht greift.
  feld.style.height = `${feld.scrollHeight + feld.offsetHeight - feld.clientHeight}px`;
  if (huelle) huelle.style.minHeight = '';
}

function fokussiereFeld(feld: HTMLTextAreaElement | null, cursorAmEnde: boolean) {
  if (!feld) return;
  feld.focus();
  if (cursorAmEnde) feld.setSelectionRange(feld.value.length, feld.value.length);
}

function fokussiereIosMarkierungsfeld(
  feld: HTMLTextAreaElement,
  kennung: string,
  cursorAmEnde: boolean,
) {
  const ereignis = 'lexlata-ios-markierungsfokus';
  let fokusAusstehend = true;
  const beenden = () => {
    fokusAusstehend = false;
    window.removeEventListener(ereignis, beiNativemFokus);
  };
  const fokussieren = () => {
    if (!fokusAusstehend) return;
    beenden();
    const dialog = feld.closest('[role="dialog"]');
    const fokus = document.activeElement;
    if (!feld.isConnected || feld.disabled || feld.readOnly || feld.closest('[inert]')) return;
    if (fokus !== dialog && dialog?.contains(fokus)) return;
    fokussiereFeld(feld, cursorAmEnde);
  };
  function beiNativemFokus(event: Event) {
    if (event instanceof CustomEvent && event.detail === kennung) fokussieren();
  }
  // WKWebView kann bei einem direkt von der App ausgewerteten Skript eine
  // Eingabesitzung eröffnen. Der Listener muss darin synchron fokussieren.
  window.addEventListener(ereignis, beiNativemFokus);
  void rufeBefehl('ios_markierungsfeld_fokussieren', { kennung }).catch(fokussieren);
  return beenden;
}

export function FensterEingabeFeld({
  value,
  cursorAmEnde,
  disabled,
  nurLesen,
  rows,
  minHeight,
  platzhalter,
  hinweisText,
  textareaRef,
  onChange,
  onEnter,
  automatischFokussieren = true,
  schreibunterstuetzung = false,
  mobileEingabe,
  eingabeBedienung,
}: FensterEingabeFeldProps) {
  const textRollen = useTextRollen();
  const uiFaktor = useUiSkalierungsFaktor();
  const abstandRollen = useAbstandRollen();
  const eingabefeldStile = useEingabefeldStile();
  const kennung = useId();
  const mobileVerweiseingabe = mobileEingabe === 'verweis';
  const iosFokus = !!mobileEingabe && plattformFallsBekannt() === 'ios' && isTauri();

  useLayoutEffect(() => {
    const feld = textareaRef.current;
    if (!automatischFokussieren || !feld) return;
    if (iosFokus) return fokussiereIosMarkierungsfeld(feld, kennung, cursorAmEnde);
    if (mobileVerweiseingabe) fokussiereFeld(feld, cursorAmEnde);
  }, [automatischFokussieren, cursorAmEnde, iosFokus, kennung, mobileVerweiseingabe, textareaRef]);

  useEffect(() => {
    if (iosFokus || mobileVerweiseingabe || !automatischFokussieren) return;
    const t = setTimeout(() => fokussiereFeld(textareaRef.current, cursorAmEnde), 50);
    return () => clearTimeout(t);
  }, [automatischFokussieren, cursorAmEnde, iosFokus, mobileVerweiseingabe, textareaRef]);

  // Höhe beim Einblenden und nach einem Wechsel der UI-Größe wie im
  // onChange-Handler berechnen. Sonst bleibt die zuvor gesetzte Höhe trotz
  // geänderter Schrift- und Zeilenhöhe erhalten.
  useEffect(() => {
    const el = textareaRef.current;
    if (!el) return;
    hoeheAnpassen(el);
  }, [textareaRef, uiFaktor, value]);

  // Breitenänderung (z.B. ein- oder ausgeblendete Scrollleiste im
  // Formularbereich) ändert den Zeilenumbruch, also auch die nötige Höhe.
  // Nur auf die Breite reagieren: Die eigene Höhenänderung löst den
  // Beobachter ebenfalls aus.
  useEffect(() => {
    const el = textareaRef.current;
    if (!el) return;
    let breite = el.clientWidth;
    const beobachter = new ResizeObserver(() => {
      if (el.clientWidth === breite) return;
      breite = el.clientWidth;
      hoeheAnpassen(el);
    });
    beobachter.observe(el);
    return () => beobachter.disconnect();
  }, [textareaRef]);

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: abstandRollen.kompakt }}>
      {hinweisText ? (
        <TextAnzeige style={{ ...textRollen.hinweistext }} text={hinweisText} />
      ) : null}
      <TextAttributElement
        element="textarea"
        ref={textareaRef}
        value={value}
        disabled={disabled}
        readOnly={nurLesen}
        rows={rows}
        spellCheck={schreibunterstuetzung}
        autoCorrect={schreibunterstuetzung ? 'on' : 'off'}
        autoCapitalize={schreibunterstuetzung ? 'sentences' : 'off'}
        autoComplete="off"
        inputMode={eingabeBedienung?.inputMode}
        onFocus={eingabeBedienung?.onFocus}
        onClick={eingabeBedienung?.onClick}
        onBlur={eingabeBedienung?.onBlur}
        onCompositionStart={eingabeBedienung?.onCompositionStart}
        onCompositionEnd={eingabeBedienung?.onCompositionEnd}
        enterKeyHint={mobileVerweiseingabe ? 'done' : undefined}
        placeholder={platzhalter}
        onChange={(e) => onChange(e.target.value)}
        onKeyDown={(e) => {
          if (
            onEnter &&
            e.key === 'Enter' &&
            !e.shiftKey &&
            !e.nativeEvent.isComposing &&
            !e.metaKey &&
            !e.ctrlKey
          ) {
            // Enter löst die Hauptaktion aus (siehe Absprache) statt einen
            // Zeilenumbruch einzufügen – ⇧Enter bleibt als Fluchtweg für
            // einen tatsächlich gewünschten Umbruch (Standard-Konvention).
            e.preventDefault();
            e.stopPropagation();
            if (!mobileVerweiseingabe || !e.repeat) onEnter();
          }
        }}
        style={{
          ...textRollen.eingabetext,
          ...eingabefeldStile.mehrzeilig(minHeight),
          width: '100%',
          fontFamily: 'var(--schrift)',
          lineHeight: `${pxSkaliert(18, uiFaktor)}px`,
        }}
      />
    </div>
  );
}
