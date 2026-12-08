// Kompakte Suchmoduswahl mit einer getrennten Aktion für den Volltextsuchbereich.
import { ArrowsLeftRight } from '@phosphor-icons/react';
import { useRef } from 'react';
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
  { modus: 'oeffnen', text: 'Norm öffnen', kuerzel: 'oeffnen' },
  { modus: 'volltext', text: 'Volltextsuche', kuerzel: 'volltext-suche' },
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
  const layout = {
    flexShrink: 0,
    display: 'inline-flex',
    alignItems: 'center',
    justifyContent: 'center',
    gap: abstand.kompakt,
    minHeight: mobil ? mindestBedienflaeche(faktor) : undefined,
    // Lokaler Override: halbes Button-Padding, damit die Modusleiste unter dem Suchfeld flach bleibt.
    padding: rollen.paddingFaktor(1 / 2, 1 / 2),
  };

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
          padding: `${abstand.kompakt}px ${overlayAussenPadding(faktor, plattformart)}px`,
          overflowX: 'auto',
        }}
        onFocus={(event) => {
          event.target.scrollIntoView?.({ block: 'nearest', inline: 'nearest' });
          aktualisieren();
        }}
      >
        {MODI.map(({ modus, text, kuerzel }) => (
          <TextAttributElement
            key={modus}
            element="button"
            type="button"
            className="suchmodus-knopf"
            aria-pressed={aktiv === modus}
            disabled={deaktiviert}
            onClick={() => {
              if (aktiv !== modus) onModusWechseln(modus);
            }}
            style={{ ...rollen.textbutton(deaktiviert), ...layout, background: undefined }}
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
        ))}
        {aktiv === 'volltext' && !!suchbereich && (
          <TextAttributElement
            element="button"
            type="button"
            className="suchmodus-knopf"
            disabled={deaktiviert}
            onClick={suchbereich.wechseln}
            style={{ ...rollen.sekundaerKompakt(deaktiviert), ...layout, background: undefined }}
          >
            <TextAnzeige
              text={
                suchbereich.naechster === 'alle' ? 'Alle Gesetze' : `Nur ${suchbereich.kurztitel}`
              }
            />
            {!mobil && <ArrowsLeftRight size={icon.standard} aria-hidden="true" />}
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
