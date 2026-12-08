/**
 * Bausteine der Auswahlleiste: mobiler Scrollrahmen, Kopierrückmeldung,
 * Symbole und SVG-Icons.
 */
import React, { useEffect, useRef, useState } from 'react';
import { useUiSkalierungsFaktor } from '@/hooks/einstellungen/useUiGroesse';
import { pxSkaliert } from '@/lib/stil/paddingRollen';
import { useRadiusRollen } from '@/hooks/stil/useRadiusRollen';
import { useButtonRollen } from '@/hooks/stil/useButtonRollen';
import { useTextRollen } from '@/hooks/stil/useTextRollen';
import { useScrollFades } from '@/hooks/utils/useScrollFades';
import { ScrollFades } from '@/components/bedienbausteine/ScrollFades';
import { TextAnzeige, TextAttributElement } from '@/components/textanzeige/textanzeige.index';
import { SYMBOL_SEITE_ROH, type Symbolmasse } from './auswahlleisteMasse';

/** Mobil: nur diese Fläche fängt Eingaben ab; Überlauf scrollt horizontal,
 *  angezeigt durch Kantenverläufe statt Scrollbalken. */
export function MobilerScrollrahmen({
  innenabstand,
  children,
}: {
  innenabstand: number;
  children: React.ReactElement;
}) {
  const scrollRef = useRef<HTMLDivElement>(null);
  const kanten = useScrollFades(scrollRef, 'horizontal');
  return (
    <>
      <div
        ref={scrollRef}
        className="auswahlleiste-scroll"
        style={{
          display: 'flex',
          alignItems: 'center',
          padding: innenabstand,
          overflowX: 'auto',
          overflowY: 'hidden',
        }}
      >
        {children}
      </div>
      <ScrollFades
        achse="horizontal"
        vorAnfang={kanten.vorAnfang}
        nachEnde={kanten.nachEnde}
        hintergrund="var(--bg-panel)"
      />
    </>
  );
}

/** "Zitat kopiert": Desktop nur während der Anzeige, absolut über den
 *  Symbolen; mobil stets gemessen in derselben Rasterzelle wie die Symbole
 *  (unsichtbar, solange inaktiv), damit die Leiste ihre Größe nie ändert. */
export function KopiertRueckmeldung({
  mobil,
  sichtbar,
  innenabstand,
}: {
  mobil: boolean;
  sichtbar: boolean;
  innenabstand: number;
}) {
  const textRollen = useTextRollen();
  const gemeinsam: React.CSSProperties = {
    ...textRollen.standardtext,
    whiteSpace: 'nowrap',
    pointerEvents: 'none',
  };
  if (mobil)
    return (
      <TextAnzeige
        text="Zitat kopiert"
        aria-hidden={!sichtbar || undefined}
        style={{
          ...gemeinsam,
          gridArea: '1 / 1',
          paddingInline: innenabstand,
          visibility: sichtbar ? 'visible' : 'hidden',
        }}
      />
    );
  if (!sichtbar) return null;
  return (
    <TextAnzeige
      text="Zitat kopiert"
      style={{
        ...gemeinsam,
        position: 'absolute',
        inset: 0,
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
      }}
    />
  );
}

/** Die Markierungssymbole in fester Reihenfolge; fehlender Handler = Aktion
 *  nicht angebunden, Symbol fehlt. Entfernen ist unabhängig von `aktiv`
 *  (löst gerade eine Blockierung auf). */
export function MarkierungsSymbole({
  aktiv,
  masse,
  ausloesen,
  onUnterstreichen,
  onHervorheben,
  onVerweismarkierungAnfrage,
  onVerweisBearbeiten,
  onKommentarAnfrage,
  onEntfernen,
}: {
  aktiv: boolean;
  masse: Symbolmasse;
  ausloesen: (aktion: () => void) => void;
  onUnterstreichen?: () => void;
  onHervorheben?: () => void;
  onVerweismarkierungAnfrage?: () => void;
  /** Gesetzt = genau ein vorhandener Verweis überlappt; ersetzt die Anlage. */
  onVerweisBearbeiten?: () => void;
  onKommentarAnfrage?: () => void;
  onEntfernen?: () => void;
}) {
  return (
    <>
      {!!onUnterstreichen && (
        <Symbol
          titel="Unterstreichen"
          aktiv={aktiv}
          masse={masse}
          onKlick={() => ausloesen(onUnterstreichen)}
        >
          <TextAnzeige text="U" style={{ textDecoration: 'underline', fontWeight: 600 }} />
        </Symbol>
      )}

      {!!onHervorheben && (
        <Symbol
          titel="Hervorheben"
          aktiv={aktiv}
          masse={masse}
          onKlick={() => ausloesen(onHervorheben)}
        >
          <TextAnzeige
            text="H"
            style={{
              display: 'inline-flex',
              alignItems: 'center',
              justifyContent: 'center',
              width: masse.kaestchen,
              height: masse.kaestchen,
              background: 'var(--hervorheben-kaestchen-bg)',
              borderRadius: masse.kaestchenRadius,
              fontWeight: 600,
              fontSize: masse.kaestchenSchrift,
              color: 'var(--text-primaer)',
            }}
          />
        </Symbol>
      )}

      {onVerweisBearbeiten ? (
        // Bearbeitung ist nicht blockiert – sie betrifft gerade den Verweis,
        // der eine Neuanlage blockieren würde.
        <Symbol
          titel="Normverweis bearbeiten"
          aktiv
          masse={masse}
          onKlick={() => ausloesen(onVerweisBearbeiten)}
        >
          <span style={{ position: 'relative', display: 'inline-flex' }}>
            <TextAnzeige text="§" style={{ fontWeight: 600 }} />
            <StiftIcon groesse={Math.round(masse.icon * 0.6)} />
          </span>
        </Symbol>
      ) : (
        !!onVerweismarkierungAnfrage && (
          <Symbol
            titel="Verweis hinzufügen"
            aktiv={aktiv}
            masse={masse}
            onKlick={() => ausloesen(onVerweismarkierungAnfrage)}
          >
            <TextAnzeige text="§" style={{ fontWeight: 600 }} />
          </Symbol>
        )
      )}

      {!!onKommentarAnfrage && (
        <Symbol
          titel="Kommentar hinzufügen"
          aktiv={aktiv}
          masse={masse}
          onKlick={() => ausloesen(onKommentarAnfrage)}
        >
          <SprechblaseIcon groesse={masse.icon} />
        </Symbol>
      )}

      {!!onEntfernen && (
        <Symbol
          titel="Markierung löschen"
          aktiv
          masse={masse}
          onKlick={() => ausloesen(onEntfernen)}
        >
          <EntfernenIcon groesse={masse.icon} />
        </Symbol>
      )}
    </>
  );
}

export function Symbol({
  titel,
  aktiv,
  onKlick,
  klickAnimation,
  masse,
  children,
}: {
  titel: string;
  aktiv: boolean;
  onKlick: () => void;
  masse: Symbolmasse;
  /** Simple Klick-Animation (kurzes Skalieren) – bewusst opt-in statt für
   *  alle Symbole, aktuell nur für "Zitat kopieren" gedacht, da dort das
   *  einzige unmittelbare Feedback der Klick selbst ist (kein Fenster, kein
   *  Overlay öffnet sich). */
  klickAnimation?: boolean;
  children: React.ReactElement;
}) {
  const uiFaktor = useUiSkalierungsFaktor();
  const radiusRollen = useRadiusRollen();
  const buttonRollen = useButtonRollen();
  const [gedrueckt, setGedrueckt] = useState(false);
  const animationTimer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  useEffect(() => () => clearTimeout(animationTimer.current), []);

  function handleClick() {
    if (klickAnimation) {
      setGedrueckt(true);
      clearTimeout(animationTimer.current);
      animationTimer.current = setTimeout(() => setGedrueckt(false), 150);
    }
    onKlick();
  }

  return (
    <TextAttributElement
      element="button"
      type="button"
      title={titel}
      aria-label={titel}
      onMouseDown={(e) => e.preventDefault()}
      onClick={handleClick}
      // Mobil: fokussierte Aktion in den sichtbaren Bereich der Leiste holen.
      onFocus={
        masse.seite === undefined
          ? undefined
          : (e) => e.currentTarget.scrollIntoView?.({ block: 'nearest', inline: 'nearest' })
      }
      style={
        masse.seite === undefined
          ? {
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              width: pxSkaliert(SYMBOL_SEITE_ROH, uiFaktor),
              height: pxSkaliert(SYMBOL_SEITE_ROH, uiFaktor),
              border: 'none',
              borderRadius: radiusRollen.standard,
              background: 'transparent',
              color: 'var(--text-primaer)',
              opacity: aktiv ? 1 : 0.35,
              cursor: 'pointer',
              fontSize: masse.schrift,
              transform: gedrueckt ? 'scale(0.82)' : 'scale(1)',
              transition: 'transform 100ms ease',
            }
          : {
              ...buttonRollen.iconButton(false, masse.seite),
              // Ausgegraut, aber erklärend auslösbar wie am Desktop.
              opacity: aktiv ? 1 : 0.35,
              fontSize: masse.schrift,
              transform: gedrueckt ? 'scale(0.82)' : 'scale(1)',
              transition: 'transform 100ms ease',
            }
      }
      onMouseEnter={(e) => {
        e.currentTarget.style.background = 'var(--hover)';
      }}
      onMouseLeave={(e) => {
        e.currentTarget.style.background = 'transparent';
      }}
    >
      {children}
    </TextAttributElement>
  );
}

function SprechblaseIcon({ groesse }: { groesse: number }) {
  return (
    // translateY: rein optischer Ausgleich, KEIN Bounding-Box-Fix. Der
    // Sprechblasen-Schwanz unten sorgt dafür, dass die reine
    // Bounding-Box-Mitte (die der Button per align-items/justify-content
    // verwendet) höher liegt als die optische Mitte des "Bubble"-Körpers –
    // das Auge gewichtet den Schwanz kaum, den runden Körper stark. Feinschliff:
    // Wert einfach in 0.5px-Schritten erhöhen (tiefer) oder verringern (höher),
    // bis es passt – wirkt sich NUR auf dieses Icon aus, alle anderen Symbole
    // bleiben unangetastet.
    <svg
      width={groesse}
      height={groesse}
      viewBox="0 0 16 16"
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
      style={{ transform: 'translateY(1.5px)' }}
    >
      <path
        d="M2 3.5C2 2.67 2.67 2 3.5 2h9c.83 0 1.5.67 1.5 1.5v6c0 .83-.67 1.5-1.5 1.5H6.8l-2.6 2.2c-.3.25-.75.03-.75-.36V11h-.95C2.67 11 2 10.33 2 9.5v-6Z"
        stroke="currentColor"
        strokeWidth="1.1"
        strokeLinejoin="round"
      />
    </svg>
  );
}

/** Kleiner Stift unten rechts am §-Zeichen: kennzeichnet "bearbeiten". */
function StiftIcon({ groesse }: { groesse: number }) {
  return (
    <svg
      data-stift=""
      width={groesse}
      height={groesse}
      viewBox="0 0 16 16"
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
      style={{ position: 'absolute', right: -groesse / 2, bottom: -groesse / 4 }}
    >
      <path
        d="M10.8 2.6l2.6 2.6-7.6 7.6-3.3.7.7-3.3 7.6-7.6Z"
        stroke="var(--akzent)"
        strokeWidth="1.6"
        strokeLinejoin="round"
      />
    </svg>
  );
}

function EntfernenIcon({ groesse }: { groesse: number }) {
  return (
    <svg
      width={groesse}
      height={groesse}
      viewBox="0 0 16 16"
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
    >
      <circle cx="8" cy="8" r="6.3" stroke="var(--akzent-warnung)" strokeWidth="1.1" />
      <path
        d="M5.8 5.8l4.4 4.4M10.2 5.8l-4.4 4.4"
        stroke="var(--akzent-warnung)"
        strokeWidth="1.1"
        strokeLinecap="round"
      />
    </svg>
  );
}

export function KopierenIcon({ groesse }: { groesse: number }) {
  return (
    <svg
      width={groesse}
      height={groesse}
      viewBox="0 0 16 16"
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
    >
      <rect x="6" y="6" width="7.5" height="7.5" rx="1.3" stroke="currentColor" strokeWidth="1.1" />
      <path
        d="M4.5 10H3.5C2.67 10 2 9.33 2 8.5v-5C2 2.67 2.67 2 3.5 2h5c.83 0 1.5.67 1.5 1.5V4.5"
        stroke="currentColor"
        strokeWidth="1.1"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  );
}
