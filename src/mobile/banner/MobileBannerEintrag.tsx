// MobileBannerEintrag.tsx
// Mobiler Banner mit Schließknopf und Aufwärtsgeste. Die Bannerablage hält die Restzeit.

import { X } from '@phosphor-icons/react';
import { useLayoutEffect, useRef, useState, type PointerEvent } from 'react';
import { bannerSchliessen, type Banner } from '@/lib/banner/banner.index';
import {
  BannerInhaltAnzeige,
  useBannerZeitsteuerung,
} from '@/components/banner-bausteine/banner-bausteine.index';
import { TextAnzeige } from '@/components/textanzeige/textanzeige.index';
import { Bedienknopf } from '@/components/bedienbausteine/bedienknopf/bedienknopf.index';
import { useAbstandRollen } from '@/hooks/stil/useAbstandRollen';
import { useButtonRollen } from '@/hooks/stil/useButtonRollen';
import { useRadiusRollen } from '@/hooks/stil/useRadiusRollen';
import { useIconGroessen, useTextRollen } from '@/hooks/stil/useTextRollen';

const RICHTUNG_SCHWELLE = 10;
const SCHLIESS_SCHWELLE = 56;

interface BannerZug {
  id: number;
  x: number;
  y: number;
  erkannt: boolean;
}

export function MobileBannerEintrag({ banner, scrollbar }: { banner: Banner; scrollbar: boolean }) {
  const textRollen = useTextRollen();
  const buttonRollen = useButtonRollen();
  const iconGroessen = useIconGroessen();
  const abstandRollen = useAbstandRollen();
  const radiusRollen = useRadiusRollen();
  const zug = useRef<BannerZug | null>(null);
  const textzug = useRef(false);
  const [versatz, setVersatz] = useState<number | null>(null);
  useBannerZeitsteuerung(banner, versatz !== null && !scrollbar);

  useLayoutEffect(() => {
    if (!scrollbar) return;
    zug.current = null;
    setVersatz(null);
  }, [scrollbar]);

  function beginne(event: PointerEvent<HTMLDivElement>) {
    textzug.current = false;
    if (scrollbar || !event.isPrimary || event.pointerType !== 'touch') return;
    if (
      event.target instanceof Element &&
      event.target.closest('button') &&
      !event.target.closest('[data-banner-textaktion]')
    )
      return;
    zug.current = { id: event.pointerId, x: event.clientX, y: event.clientY, erkannt: false };
  }

  function bewege(event: PointerEvent<HTMLDivElement>) {
    const aktuell = zug.current;
    if (scrollbar || aktuell?.id !== event.pointerId) return;
    const nachOben = aktuell.y - event.clientY;
    const quer = Math.abs(event.clientX - aktuell.x);
    if (!aktuell.erkannt) {
      if (Math.max(quer, Math.abs(nachOben)) <= RICHTUNG_SCHWELLE) return;
      if (nachOben <= quer) {
        zug.current = null;
        return;
      }
      aktuell.erkannt = true;
      textzug.current = true;
      event.currentTarget.setPointerCapture?.(event.pointerId);
    }
    setVersatz(Math.max(0, nachOben));
  }

  function beende(event: PointerEvent<HTMLDivElement>) {
    const aktuell = zug.current;
    if (aktuell?.id !== event.pointerId) return;
    zug.current = null;
    setVersatz(null);
    if (scrollbar || !aktuell.erkannt || event.type !== 'pointerup') return;
    const nachOben = aktuell.y - event.clientY;
    if (nachOben >= SCHLIESS_SCHWELLE && nachOben > Math.abs(event.clientX - aktuell.x)) {
      bannerSchliessen(banner.id);
    }
  }

  const textaktion = banner.aktion?.textIstAktion ? banner.aktion : undefined;
  const kompakterKonflikthinweis = banner.art === 'markierungskonflikte' && !textaktion;
  return (
    <div className="mobile-banner-einblenden">
      <div
        role={banner.typ === 'info' ? 'status' : 'alert'}
        className="mobile-banner"
        data-ziehend={versatz !== null && !scrollbar ? '' : undefined}
        onPointerDown={beginne}
        onPointerMove={bewege}
        onPointerUp={beende}
        onPointerCancel={beende}
        onLostPointerCapture={beende}
        style={{
          ...textRollen.standardtext,
          gap: abstandRollen.kompakt,
          padding: abstandRollen.standard,
          borderLeftColor: banner.typ === 'info' ? 'var(--akzent)' : 'var(--akzent-warnung)',
          borderRadius: radiusRollen.banner,
          touchAction: scrollbar ? 'pan-y' : 'pan-x',
          transform: versatz !== null && !scrollbar ? `translateY(-${versatz}px)` : undefined,
        }}
      >
        <div
          className={kompakterKonflikthinweis ? 'mobile-banner-konflikthinweis' : undefined}
          style={{ flex: 1, minWidth: 0, overflowWrap: 'anywhere', gap: abstandRollen.kompakt }}
        >
          {textaktion ? (
            <div data-banner-textaktion>
              <Bedienknopf
                onClick={(event) => {
                  if (!textzug.current || event.detail === 0) textaktion.onClick();
                }}
                disabled={banner.laedt}
                stil={{
                  ...buttonRollen.textbutton(banner.laedt),
                  width: '100%',
                  textAlign: 'start',
                  whiteSpace: 'normal',
                  overflowWrap: 'anywhere',
                }}
              >
                <TextAnzeige text={banner.text} />
              </Bedienknopf>
            </div>
          ) : (
            <BannerInhaltAnzeige
              banner={banner}
              aktionsknopfStil={{ ...buttonRollen.textbutton(banner.laedt), whiteSpace: 'normal' }}
            />
          )}
        </div>
        <Bedienknopf
          onClick={() => bannerSchliessen(banner.id)}
          beschriftung="Banner schließen"
          stil={{ ...buttonRollen.iconButton(), flexShrink: 0 }}
        >
          <X size={iconGroessen.iconButton} weight="regular" aria-hidden="true" />
        </Bedienknopf>
      </div>
    </div>
  );
}
