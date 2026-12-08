// Sammlungszeile.tsx
//
// Gemeinsamer mobiler Zeilenbaustein der Sammlungen (Favoriten, Lesezeichen,
// Ausgewählte Gesetze) auf der
// gemeinsamen Listenzeile: Text, Abstände, Zeilenhöhe, Fokus/Drückzustand,
// aktive Hervorhebung ausschließlich über aktiverListeneintrag (Akzentfarbe)
// und zugänglich über aria-current, dazu die Wischaktion „Entfernen“.
//
// Wischen (ganze Zeile): Ein kurzer Linkswisch legt die Entfernen-Aktion frei,
// ein weiter eindeutiger Linkswisch entfernt beim Loslassen direkt; eine
// abgebrochene oder zu kurze Geste entfernt nichts. Vertikale Bewegungen
// bleiben dem Scrollen (touch-action: pan-y) und dem Schließen des Overlays
// überlassen; erst eine eindeutig waagerechte Bewegung wird als Wischen
// erkannt und nicht weitergereicht.
//
// Ohne Wischen: Die Entfernen-Aktion liegt als eigener Button verdeckt hinter
// der Zeile; Fokusnavigation und Bedienungshilfen erreichen ihn, beim Fokus
// wird er freigelegt (kein dauerhaft sichtbarer Zusatzbutton).
//
// Zweispaltig (Lesezeichen): links ein Gruppentitel (nur in der ersten Zeile
// einer Gruppe, sonst leer), rechts der Text; einheitliche anteilige
// Spaltenbreite, lange Titel brechen um (kein horizontaler Überlauf). Die
// aktive Hervorhebung gilt nur dem Text, nicht dem Gruppentitel. Eine dezente
// Trennlinie steht über dem Anfang jeder Gruppe außer der ersten.
//
// Optionale rechte Aktion (Ausgewählte Gesetze: Stern zu den Favoriten): ein
// eigener Button neben der Zeilenfläche; sein Antippen löst nicht zusätzlich
// die Zeilenauswahl aus, die Zeile bleibt als Ganzes wischbar.
//
// Freigelegt-/Ziehzustand ist flüchtiger Anzeigezustand dieser Zeile.

import { useRef, useState, type PointerEvent as ReactPointerEvent, type ReactElement } from 'react';
import { TextAnzeige } from '@/components/textanzeige/textanzeige.index';
import { Bedienknopf } from '@/components/bedienbausteine/bedienknopf/bedienknopf.index';
import { Listenzeile } from '@/components/bedienbausteine/listenzeile/listenzeile.index';
import { useUiSkalierungsFaktor } from '@/hooks/einstellungen/useUiGroesse';
import { useButtonRollen } from '@/hooks/stil/useButtonRollen';
import { useTextRollen } from '@/hooks/stil/useTextRollen';
import { pxSkaliert } from '@/lib/stil/paddingRollen';

/** Breite der freigelegten Aktion bei UI-Größe Normal (CSS-px). */
const AKTION_BREITE_ROH = 96;
/** Bewegung, ab der eine Richtung feststeht (Gestenerkennung, unskaliert). */
const RICHTUNG_SCHWELLE = 10;
/** Anteil der Zeilenbreite, ab dem ein Linkswisch direkt entfernt. */
const WEIT_ANTEIL = 0.6;
/** Anteil der linken Spalte (Gruppentitel) an der Zeilenbreite. */
const TITELSPALTE_ANTEIL = '35%';

interface SammlungszeileProps {
  text: string;
  aktiv: boolean;
  onAuswahl: () => void;
  /** Entfernt den Eintrag; false, wenn er (z. B. nach Fehler) bestehen bleibt. */
  onEntfernen: () => Promise<boolean>;
  /** Zugänglicher Name der Entfernen-Aktion, z. B. „§ 433 entfernen“. */
  entfernenBeschriftung: string;
  /** Zweispaltig: Gruppentitel der linken Spalte, null = leer (Folgezeile);
   *  ohne Angabe einspaltig. */
  gruppentitel?: string | null;
  /** Trennlinie über der Zeile (Anfang einer weiteren Gruppe). */
  trennlinie?: boolean;
  /** Eigene Aktion rechts neben der Zeilenfläche (z. B. Stern). */
  rechteAktion?: ReactElement;
}

interface Geste {
  pointerId: number;
  startX: number;
  startY: number;
  startVersatz: number;
  breite: number;
  richtung: 'waagerecht' | 'senkrecht' | null;
}

export function Sammlungszeile({
  text,
  aktiv,
  onAuswahl,
  onEntfernen,
  entfernenBeschriftung,
  gruppentitel,
  trennlinie = false,
  rechteAktion,
}: SammlungszeileProps) {
  const uiFaktor = useUiSkalierungsFaktor();
  const buttonRollen = useButtonRollen();
  const textRollen = useTextRollen();
  const aktionBreite = pxSkaliert(AKTION_BREITE_ROH, uiFaktor);
  // Versatz der Zeile nach links (≤ 0); -aktionBreite = Aktion freigelegt.
  const [versatz, setVersatz] = useState(0);
  const [ziehend, setZiehend] = useState(false);
  const geste = useRef<Geste | null>(null);
  // Nach einem Wisch folgt ein Klick, der nicht als Auswahl zählt.
  const klickUnterdruecken = useRef(false);
  const behaelterRef = useRef<HTMLDivElement>(null);

  async function entfernen(endVersatz: number) {
    setVersatz(endVersatz);
    if (!(await onEntfernen())) setVersatz(0);
  }

  function beginne(event: ReactPointerEvent<HTMLDivElement>) {
    if (!event.isPrimary) return;
    geste.current = {
      pointerId: event.pointerId,
      startX: event.clientX,
      startY: event.clientY,
      startVersatz: versatz,
      breite: behaelterRef.current?.getBoundingClientRect().width ?? 0,
      richtung: null,
    };
  }

  function bewege(event: ReactPointerEvent<HTMLDivElement>) {
    const g = geste.current;
    if (!g || g.pointerId !== event.pointerId) return;
    const dx = event.clientX - g.startX;
    const dy = event.clientY - g.startY;
    if (g.richtung === null) {
      if (Math.abs(dx) > RICHTUNG_SCHWELLE && Math.abs(dx) > Math.abs(dy)) {
        g.richtung = 'waagerecht';
        setZiehend(true);
      } else if (Math.abs(dy) > RICHTUNG_SCHWELLE) g.richtung = 'senkrecht';
    }
    if (g.richtung !== 'waagerecht') return;
    event.stopPropagation();
    setVersatz(Math.max(-g.breite, Math.min(0, g.startVersatz + dx)));
  }

  function beende(event: ReactPointerEvent<HTMLDivElement>, abgebrochen: boolean) {
    const g = geste.current;
    if (!g || g.pointerId !== event.pointerId) return;
    geste.current = null;
    if (g.richtung === null) return;
    // Nach jeder erkannten Bewegung zählt ein unmittelbar folgender Klick nicht.
    klickUnterdruecken.current = true;
    setTimeout(() => (klickUnterdruecken.current = false), 0);
    if (g.richtung !== 'waagerecht') return;
    event.stopPropagation();
    setZiehend(false);
    if (abgebrochen) return setVersatz(g.startVersatz);
    const endVersatz = Math.max(-g.breite, Math.min(0, g.startVersatz + event.clientX - g.startX));
    if (g.breite > 0 && -endVersatz >= g.breite * WEIT_ANTEIL) void entfernen(-g.breite);
    else setVersatz(-endVersatz >= aktionBreite / 2 ? -aktionBreite : 0);
  }

  function auswaehlen() {
    // Tippen auf eine geöffnete Zeile schließt nur die Aktion.
    if (versatz !== 0) return setVersatz(0);
    onAuswahl();
  }

  const zeilenflaeche = (
    <Listenzeile
      markiert={false}
      fokussierbar
      aktuell={aktiv}
      onClick={auswaehlen}
      onKeyDown={(event) => {
        if (event.key !== 'Enter' && event.key !== ' ') return;
        event.preventDefault();
        auswaehlen();
      }}
    >
      {gruppentitel === undefined ? (
        <></>
      ) : (
        <TextAnzeige
          element="span"
          text={gruppentitel ?? ''}
          style={{
            ...textRollen.standardtext,
            flex: `0 0 ${TITELSPALTE_ANTEIL}`,
            minWidth: 0,
            overflowWrap: 'anywhere',
          }}
        />
      )}
      <TextAnzeige
        element="span"
        text={text}
        style={{
          ...(aktiv ? textRollen.aktiverListeneintrag : textRollen.standardtext),
          ...(gruppentitel === undefined ? {} : { flex: 1, minWidth: 0, overflowWrap: 'anywhere' }),
        }}
      />
    </Listenzeile>
  );

  return (
    <div
      ref={behaelterRef}
      data-sammlungszeile="true"
      onPointerDown={beginne}
      onPointerMove={bewege}
      onPointerUp={(event) => beende(event, false)}
      onPointerCancel={(event) => beende(event, true)}
      onClickCapture={(event) => {
        // Klick am Ende eines Wischs erreicht weder Zeile noch Aktion.
        if (klickUnterdruecken.current) {
          klickUnterdruecken.current = false;
          event.stopPropagation();
        }
      }}
      onFocus={(event) => {
        // Nur der Fokus auf der verdeckten Entfernen-Aktion legt sie frei.
        if (event.target === event.currentTarget.querySelector('[data-sammlung-entfernen] button'))
          setVersatz(-aktionBreite);
      }}
      onBlur={(event) => {
        const ziel = event.relatedTarget;
        if (!(ziel instanceof Node && event.currentTarget.contains(ziel))) setVersatz(0);
      }}
      style={{
        position: 'relative',
        overflow: 'hidden',
        touchAction: 'pan-y',
        ...(trennlinie ? { borderTop: '1px solid var(--rahmen)' } : {}),
      }}
    >
      <div
        data-sammlung-entfernen="true"
        style={{
          position: 'absolute',
          top: 0,
          bottom: 0,
          right: 0,
          display: 'flex',
          alignItems: 'stretch',
        }}
      >
        <Bedienknopf
          onClick={() => void entfernen(versatz)}
          beschriftung={entfernenBeschriftung}
          stil={{ ...buttonRollen.destruktiv(), width: aktionBreite, borderRadius: 0 }}
        >
          <TextAnzeige element="span" text="Entfernen" />
        </Bedienknopf>
      </div>
      <div
        className="mobile-sammlungszeile"
        data-ziehend={ziehend ? 'true' : undefined}
        style={{
          position: 'relative',
          transform: `translateX(${versatz}px)`,
          background: 'var(--bg-panel)',
        }}
      >
        {rechteAktion ? (
          <div style={{ display: 'flex', alignItems: 'center' }}>
            <div style={{ flex: 1, minWidth: 0 }}>{zeilenflaeche}</div>
            {rechteAktion}
          </div>
        ) : (
          zeilenflaeche
        )}
      </div>
    </div>
  );
}
