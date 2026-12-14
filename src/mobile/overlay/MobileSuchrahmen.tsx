// MobileSuchrahmen.tsx
//
// Mobiler Adapter um die gemeinsame Suchansicht: ein stabiler Suchkopf mit einem Eingabefeld
// für beide Suchmodi (LexLata- oder Systemtastatur je Einstellung und Modus, eigener Cursor,
// Löschknopf, Menüknopf, Zurück nur im Suchoverlay). Hauptansicht und Vollbildoverlay nutzen
// denselben Adapter; die Ergebnisinhalte (Norm öffnen, Volltextsuche) erhalten Eingabefeld,
// Ebenenaktivität und Tastatursteuerung über `Suchrahmen`.
import { useRef, type ReactElement, type RefObject } from 'react';
import { Suchansicht, type SuchansichtProps } from '@/components/suchansicht/suchansicht.index';
import { TextAttributElement } from '@/components/textanzeige/textanzeige.index';
import { useEingabefeldStile } from '@/hooks/stil/useEingabefeldStile';
import { MobileMenueKnopf } from '@/mobile/components/MobileMenueKnopf';
import { LexLataTastatur } from '@/mobile/components/tastatur/LexLataTastatur';
import { MobilerSuchcursor } from '@/mobile/screens/MobilerSuchcursor';
import { useLexLataTastatur } from '@/mobile/useLexLataTastatur';
import { useTastaturZurueckMelden } from '@/mobile/useSystemZurueck';
import { MobileOverlayRahmen } from './MobileOverlayRahmen';
import { useOverlayEbene } from './stapel/overlayEbene';

/** Was ein Ergebnisinhalt vom Suchrahmen erhält. */
export interface Suchrahmen {
  inputRef: RefObject<HTMLInputElement | null>;
  /** Ob die Ebene des Rahmens die aktive (oberste) ist. */
  aktiv: boolean;
  tastaturSichtbar: boolean;
  /** Blendet die Bildschirmtastatur aus (z. B. beim Listenscrollen oder nach einer Wahl). */
  tastaturAusblenden: () => void;
  /** Aktion der Fertig-Taste der LexLata-Tastatur; der Ergebnisinhalt setzt sie bei jedem Rendern. */
  fertig: { current: (() => void) | undefined };
}

type Uebernommen = Pick<
  SuchansichtProps,
  'suchtext' | 'beschriftung' | 'suchziel' | 'moduswahl' | 'onWechselsperre'
>;
type Ergebnisinhalte = Pick<SuchansichtProps, 'normmodusInhalt' | 'volltextInhalt'>;

export function MobileSuchrahmen({
  alsOverlay,
  titel,
  onSuchtextAendern,
  lexlataTastatur,
  oeffneMenue,
  inhalt,
  suchtext,
  beschriftung,
  suchziel,
  moduswahl,
  onWechselsperre,
}: Uebernommen & {
  /** Im Suchoverlay mit Overlayrahmen (Zurück), sonst als Hauptansicht. */
  alsOverlay: boolean;
  /** Zugänglicher Name der Ansicht. */
  titel: string;
  onSuchtextAendern: (text: string) => void;
  /** LexLata-Tastatur statt Systemtastatur (Einstellung für den aktiven Suchmodus). */
  lexlataTastatur: boolean;
  oeffneMenue?: () => void;
  /** Ergebnisinhalte je Suchmodus; die Suchansicht wählt den des aktiven Suchmodus. */
  inhalt: (rahmen: Suchrahmen) => Ergebnisinhalte;
}) {
  const { aktiv } = useOverlayEbene();
  const inputRef = useRef<HTMLInputElement>(null);
  const fertig = useRef<(() => void) | undefined>(undefined);
  const tastatur = useLexLataTastatur({
    aktiv: aktiv && lexlataTastatur,
    wert: suchtext,
    onWertAendern: (wert) => {
      if (wert !== suchtext) onSuchtextAendern(wert);
    },
    inputRef,
  });
  const tastaturSichtbar = aktiv && tastatur.tastaturSichtbar;
  // System-Zurück schließt zuerst die sichtbare LexLata-Tastatur der aktiven Ebene.
  useTastaturZurueckMelden(tastaturSichtbar, tastatur.schliessen);
  const eingabefeldStile = useEingabefeldStile();

  const rahmen: Suchrahmen = {
    inputRef,
    aktiv,
    tastaturSichtbar,
    tastaturAusblenden: () => {
      tastatur.schliessen();
      inputRef.current?.blur();
    },
    fertig,
  };
  const ergebnisinhalte = inhalt(rahmen);
  const ansicht = (zurueckKnopf?: ReactElement) => (
    <TextAttributElement
      element="div"
      role={alsOverlay ? undefined : 'region'}
      aria-label={alsOverlay ? undefined : titel}
      style={{
        display: 'flex',
        flexDirection: 'column',
        flex: 1,
        minHeight: 0,
        background: 'var(--bg-haupt)',
        overflow: 'hidden',
      }}
    >
      <Suchansicht
        suchtext={suchtext}
        beschriftung={beschriftung}
        suchziel={suchziel}
        moduswahl={moduswahl}
        onWechselsperre={onWechselsperre}
        inputRef={inputRef}
        onSuchtextAendern={(wert) => {
          if (wert !== suchtext) onSuchtextAendern(wert);
        }}
        aktiv={aktiv}
        kopf={{
          eingabeBedienung: {
            props: {
              ...tastatur.inputProps,
              onKeyDown: (e) => {
                if (aktiv && !e.defaultPrevented) tastatur.inputProps.onKeyDown?.(e);
              },
            },
          },
          cursor: tastaturSichtbar ? (
            <MobilerSuchcursor
              inputRef={inputRef}
              suchtext={suchtext}
              cursorPosition={tastatur.cursorPosition}
              eingabeStil={eingabefeldStile.suchfeld()}
            />
          ) : undefined,
          vorn: zurueckKnopf,
          aktionen: oeffneMenue && <MobileMenueKnopf onClick={oeffneMenue} />,
        }}
        normmodusInhalt={ergebnisinhalte.normmodusInhalt}
        volltextInhalt={ergebnisinhalte.volltextInhalt}
      />
      {tastaturSichtbar === true && (
        <LexLataTastatur
          onTaste={(zeichen) => aktiv && tastatur.tasteEingeben(zeichen)}
          onLoeschen={() => aktiv && tastatur.zeichenLoeschen()}
          onFertig={() => fertig.current?.()}
        />
      )}
    </TextAttributElement>
  );
  return alsOverlay ? <MobileOverlayRahmen titel={titel} suchansicht={ansicht} /> : ansicht();
}
