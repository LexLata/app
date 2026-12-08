// MobileSeitenleiste.tsx
// Mobile Schnellaktionen in fünf Bedieninseln mit eigenem Scrollviewport.
import { ArrowLeft, ArrowRight, Book, List } from '@phosphor-icons/react';
import {
  AufklappenIcon,
  LesezeichenIcon,
  SternIcon,
  OeffnenIcon,
  ZuklappenIcon,
} from '@/components/bedienbausteine/Schnellaktionssymbole';
import type { GesetzestextansichtProps } from '@/components/gesetzestextansicht/gesetzestextansicht.index';
import { useLayoutEffect, useRef, useState } from 'react';
import { Bedienknopf } from '@/components/bedienbausteine/bedienknopf/bedienknopf.index';
import { ScrollFades } from '@/components/bedienbausteine/ScrollFades';
import { useButtonRollen } from '@/hooks/stil/useButtonRollen';
import { useRadiusRollen } from '@/hooks/stil/useRadiusRollen';
import { useScrollFades } from '@/hooks/utils/useScrollFades';
import type { SeitenleistenGroesse } from '@/lib/einstellungen/einstellungen.index';
import { berechneSeitenleistenLayout, SEITENLEISTEN_AUSSENABSTAND } from './seitenleistenLayout';

const ICON_ANTEIL = 0.5;
const nichtsTun = () => {};

interface MobileSeitenleisteProps {
  onOeffnenOverlayOeffnen: () => void;
  onMenueOeffnen: () => void;
  onFavoritenOeffnen: () => void;
  istFavorit: boolean;
  klappstufen?: Parameters<NonNullable<GesetzestextansichtProps['onKlappstufenStatusAendern']>>[0];
  onLesezeichenOeffnen: () => void;
  /** Die speicherbare Norm ist als Lesezeichen gespeichert (gefülltes Icon). */
  istLesezeichen: boolean;
  onAusgewaehlteGesetzeOeffnen: () => void;
  /** Das angezeigte Gesetz ist ein Ausgewähltes Gesetz (gefülltes Icon). */
  istAusgewaehltesGesetz: boolean;
  groesse: SeitenleistenGroesse;
  verlaufPfeile: { kannZurueck: boolean; kannVorwaerts: boolean };
  navigiereImVerlauf: (richtung: 'zurueck' | 'vorwaerts') => void;
}

export function MobileSeitenleiste({
  onOeffnenOverlayOeffnen,
  onMenueOeffnen,
  onFavoritenOeffnen,
  istFavorit,
  klappstufen,
  onLesezeichenOeffnen,
  istLesezeichen,
  onAusgewaehlteGesetzeOeffnen,
  istAusgewaehltesGesetz,
  groesse,
  verlaufPfeile,
  navigiereImVerlauf,
}: MobileSeitenleisteProps) {
  const viewportRef = useRef<HTMLDivElement>(null);
  const warScrollbar = useRef(false);
  const [innenhoehe, setInnenhoehe] = useState<number>();
  const { buttonseite, inselabstand, ueberlauf } = berechneSeitenleistenLayout(
    innenhoehe ?? Infinity,
    groesse,
  );
  const { vorAnfang, nachEnde, aktualisieren } = useScrollFades(viewportRef, 'vertikal');

  useLayoutEffect(() => {
    const viewport = viewportRef.current;
    if (!viewport || typeof ResizeObserver === 'undefined') return;
    let frame: number | undefined;
    const beobachter = new ResizeObserver(([eintrag]) => {
      if (!eintrag) return;
      if (frame !== undefined) cancelAnimationFrame(frame);
      // Eine neue Buttonseite verändert die Breite des beobachteten Viewports.
      // Die Änderung erst nach der laufenden ResizeObserver-Runde anwenden.
      frame = requestAnimationFrame(() => setInnenhoehe(eintrag.contentRect.height));
    });
    beobachter.observe(viewport);
    return () => {
      beobachter.disconnect();
      if (frame !== undefined) cancelAnimationFrame(frame);
    };
  }, []);

  useLayoutEffect(() => {
    const viewport = viewportRef.current;
    if (!viewport) return;
    const ende = Math.max(0, viewport.scrollHeight - viewport.clientHeight);
    if (ueberlauf && ende > 0 && !warScrollbar.current) {
      viewport.scrollTop = ende;
      warScrollbar.current = true;
    } else if (viewport.scrollTop > ende) {
      viewport.scrollTop = ende;
    }
    aktualisieren();
  }, [aktualisieren, innenhoehe, buttonseite, ueberlauf]);

  const buttonRollen = useButtonRollen();
  const radiusRollen = useRadiusRollen();
  const icon = buttonseite * ICON_ANTEIL;
  const buttonStil = buttonRollen.iconButton(false, buttonseite);
  const deaktiviert = buttonRollen.iconButton(true, buttonseite);
  const insel = {
    display: 'flex',
    flexDirection: 'column',
    flexShrink: 0,
    background: 'var(--bg-leiste)',
    borderRadius: radiusRollen.bedieninsel,
  } as const;

  return (
    <div
      className="mobile-seitenleiste"
      style={{ flexShrink: 0, padding: SEITENLEISTEN_AUSSENABSTAND }}
    >
      <div style={{ position: 'relative', height: '100%', width: buttonseite }}>
        <div ref={viewportRef} className="mobile-seitenleiste-scroll" data-fokus-ohne-scroll="">
          <div
            style={{
              display: 'flex',
              flexDirection: 'column',
              justifyContent: 'center',
              minHeight: '100%',
              gap: inselabstand,
            }}
          >
            <div style={insel}>
              <Bedienknopf onClick={onMenueOeffnen} beschriftung="Menü" stil={buttonStil}>
                <List aria-hidden="true" size={icon} />
              </Bedienknopf>
            </div>
            <div style={insel}>
              <Bedienknopf onClick={onFavoritenOeffnen} beschriftung="Favoriten" stil={buttonStil}>
                <SternIcon ausgefuellt={istFavorit} groesse={icon} />
              </Bedienknopf>
              <Bedienknopf
                onClick={onLesezeichenOeffnen}
                beschriftung="Lesezeichen"
                stil={buttonStil}
              >
                <LesezeichenIcon ausgefuellt={istLesezeichen} groesse={icon} />
              </Bedienknopf>
              <Bedienknopf
                onClick={onAusgewaehlteGesetzeOeffnen}
                beschriftung="Ausgewählte Gesetze"
                stil={buttonStil}
              >
                <Book
                  aria-hidden="true"
                  size={icon}
                  weight={istAusgewaehltesGesetz ? 'fill' : 'regular'}
                  data-gefuellt={istAusgewaehltesGesetz ? 'true' : undefined}
                />
              </Bedienknopf>
            </div>
            <div style={insel}>
              <Bedienknopf
                onClick={klappstufen?.aufklappen ?? nichtsTun}
                beschriftung="Ausklappen"
                stil={klappstufen?.kannAufklappen ? buttonStil : deaktiviert}
                disabled={!klappstufen?.kannAufklappen}
              >
                <AufklappenIcon groesse={icon} />
              </Bedienknopf>
              <Bedienknopf
                onClick={klappstufen?.zuklappen ?? nichtsTun}
                beschriftung="Einklappen"
                stil={klappstufen?.kannZuklappen ? buttonStil : deaktiviert}
                disabled={!klappstufen?.kannZuklappen}
              >
                <ZuklappenIcon groesse={icon} />
              </Bedienknopf>
            </div>
            <div style={insel}>
              <Bedienknopf
                onClick={onOeffnenOverlayOeffnen}
                beschriftung="Gesetz oder Norm öffnen"
                stil={buttonStil}
              >
                <OeffnenIcon groesse={icon} />
              </Bedienknopf>
            </div>
            <div style={insel}>
              <Bedienknopf
                onClick={() => navigiereImVerlauf('zurueck')}
                beschriftung="Zurück"
                stil={verlaufPfeile.kannZurueck ? buttonStil : deaktiviert}
                disabled={!verlaufPfeile.kannZurueck}
              >
                <ArrowLeft aria-hidden="true" size={icon} />
              </Bedienknopf>
              <Bedienknopf
                onClick={() => navigiereImVerlauf('vorwaerts')}
                beschriftung="Vorwärts"
                stil={verlaufPfeile.kannVorwaerts ? buttonStil : deaktiviert}
                disabled={!verlaufPfeile.kannVorwaerts}
              >
                <ArrowRight aria-hidden="true" size={icon} />
              </Bedienknopf>
            </div>
          </div>
        </div>
        <ScrollFades achse="vertikal" vorAnfang={vorAnfang} nachEnde={nachEnde} />
      </div>
    </div>
  );
}
