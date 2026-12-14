// Kompakte Suchmoduswahl mit einer getrennten Aktion für den Volltextsuchbereich.
import { ArrowsLeftRight } from '@phosphor-icons/react';
import { useRef, type CSSProperties } from 'react';
import { ScrollFades } from '@/components/bedienbausteine/ScrollFades';
import { TextAnzeige, TextAttributElement } from '@/components/textanzeige/textanzeige.index';
import { useStilPlattformart, useUiSkalierungsFaktor } from '@/hooks/einstellungen/useUiGroesse';
import { useAbstandRollen } from '@/hooks/stil/useAbstandRollen';
import { useButtonRollen } from '@/hooks/stil/useButtonRollen';
import { useIconGroessen } from '@/hooks/stil/useTextRollen';
import { usePlattform } from '@/hooks/utils/usePlattform';
import { useScrollFades } from '@/hooks/utils/useScrollFades';
import { tastenkuerzelAnzeige } from '@/lib/plattform/tastenkuerzel/tastenkuerzel.index';
import { mindestBedienflaeche } from '@/lib/stil/bedienflaeche';
import { overlayAussenPadding } from '@/lib/stil/paddingRollen';
import './suchmodus-leiste.css';

const MODI = [
  { modus: 'normmodus', text: 'Norm öffnen', kuerzel: 'oeffnen' },
  { modus: 'volltextmodus', text: 'Volltextsuche', kuerzel: 'volltext-suche' },
] as const;

type Suchmodus = (typeof MODI)[number]['modus'];

interface SuchmodusLeisteProps {
  aktiv: Suchmodus;
  onModusWechseln: (modus: Suchmodus) => void;
  suchbereich?: { naechster: 'alle' | 'gesetz'; kurztitel: string; wechseln: () => void };
  /** Zeigt die Leiste unverändert an, sperrt aber jeden Wechsel (z. B. während der Einführung). */
  deaktiviert?: boolean;
}

export function SuchmodusLeiste({
  aktiv,
  onModusWechseln,
  suchbereich,
  deaktiviert = false,
}: SuchmodusLeisteProps) {
  const plattformart = useStilPlattformart();
  const mobil = plattformart === 'mobile';
  const { istMac } = usePlattform();
  const faktor = useUiSkalierungsFaktor();
  const abstand = useAbstandRollen();
  const rollen = useButtonRollen();
  const icon = useIconGroessen();
  const viewport = useRef<HTMLDivElement>(null);
  const { vorAnfang, nachEnde, aktualisieren } = useScrollFades(viewport, 'horizontal');
  const inhalt = {
    display: 'inline-flex',
    alignItems: 'center',
    justifyContent: 'center',
    gap: abstand.kompakt,
  };
  // Lokaler Override: halbes Button-Padding, damit die Modusleiste unter dem Suchfeld flach bleibt.
  const flachesPadding = rollen.paddingFaktor(1 / 2, 1 / 2);
  // Mobile: Der Knopf ist die unsichtbare Touchfläche (Mindestbedienfläche); die sichtbare,
  // flachere Knopffläche liegt mittig darin und lässt oben und unten Abstand.
  const knopfStil = (grundstil: CSSProperties): CSSProperties =>
    mobil
      ? {
          ...grundstil,
          ...inhalt,
          flexShrink: 0,
          minHeight: mindestBedienflaeche(faktor),
          padding: 0,
          background: 'transparent',
        }
      : { ...grundstil, ...inhalt, flexShrink: 0, padding: flachesPadding, background: undefined };
  // Mobile: sichtbare Knopffläche; am Desktop ohne eigene Box (der Knopf ist die Fläche).
  const flaechenStil = (grundstil: CSSProperties): CSSProperties =>
    mobil
      ? {
          ...inhalt,
          padding: flachesPadding,
          borderRadius: grundstil.borderRadius,
          border: grundstil.border,
        }
      : { display: 'contents' };

  return (
    // Die Leiste übernimmt die Trennlinie des Suchkopfs zur Trefferliste.
    <div
      style={{
        position: 'relative',
        flexShrink: 0,
        minWidth: 0,
        borderBottom: '1px solid var(--rahmen)',
      }}
    >
      <TextAttributElement
        element="div"
        ref={viewport}
        role="group"
        aria-label="Suchmodus"
        className="suchmodus-leiste"
        style={{
          display: 'flex',
          alignItems: 'stretch',
          gap: abstand.kompakt,
          // Mobile: die Mindestbedienfläche der Knöpfe ersetzt den vertikalen Leistenabstand,
          // statt ihn zu verdoppeln; der Suchkopf hält darüber seinen kompakten Abstand.
          padding: `${mobil ? 0 : abstand.kompakt}px ${overlayAussenPadding(faktor, plattformart)}px`,
          overflowX: 'auto',
        }}
        onFocus={(event) => {
          event.target.scrollIntoView?.({ block: 'nearest', inline: 'nearest' });
          aktualisieren();
        }}
      >
        {MODI.map(({ modus, text, kuerzel }) => {
          const grundstil = rollen.textbutton(deaktiviert);
          return (
            <TextAttributElement
              key={modus}
              element="button"
              type="button"
              className={mobil ? 'suchmodus-knopf' : 'suchmodus-knopf suchmodus-flaeche'}
              aria-pressed={aktiv === modus}
              disabled={deaktiviert}
              onClick={() => {
                if (aktiv !== modus) onModusWechseln(modus);
              }}
              style={knopfStil(grundstil)}
            >
              <TextAttributElement
                element="span"
                className={mobil ? 'suchmodus-flaeche' : undefined}
                style={flaechenStil(grundstil)}
              >
                <TextAnzeige text={text} />
                {!mobil && (
                  <TextAnzeige
                    element="span"
                    style={{ color: 'var(--text-sekundaer)' }}
                    text={tastenkuerzelAnzeige(kuerzel, istMac)}
                  />
                )}
              </TextAttributElement>
            </TextAttributElement>
          );
        })}
        {aktiv === 'volltextmodus' && !!suchbereich && (
          <TextAttributElement
            element="button"
            type="button"
            className={mobil ? 'suchmodus-knopf' : 'suchmodus-knopf suchmodus-flaeche'}
            disabled={deaktiviert}
            onClick={suchbereich.wechseln}
            style={
              mobil
                ? { ...knopfStil(rollen.sekundaerKompakt(deaktiviert)), border: 'none' }
                : knopfStil(rollen.sekundaerKompakt(deaktiviert))
            }
          >
            <TextAttributElement
              element="span"
              className={mobil ? 'suchmodus-flaeche' : undefined}
              style={flaechenStil(rollen.sekundaerKompakt(deaktiviert))}
            >
              <TextAnzeige
                text={
                  suchbereich.naechster === 'alle' ? 'Alle Gesetze' : `Nur ${suchbereich.kurztitel}`
                }
              />
              {!mobil && <ArrowsLeftRight size={icon.standard} aria-hidden="true" />}
            </TextAttributElement>
          </TextAttributElement>
        )}
      </TextAttributElement>
      <ScrollFades
        achse="horizontal"
        vorAnfang={vorAnfang}
        nachEnde={nachEnde}
        hintergrund={mobil ? 'var(--bg-haupt)' : 'var(--bg-panel)'}
      />
    </div>
  );
}
