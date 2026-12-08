// MobileBannerHost.tsx
// Ein Host für die gemeinsame Bannerablage, oberhalb der aktiven Ansicht.
// Ein einziger Scrollbereich trägt die Banner unter dem optionalen Sammelkopf.

import { useRef, useSyncExternalStore, type ReactElement } from 'react';
import {
  abonniereBannerStand,
  alleBannerSchliessen,
  leseBannerStand,
} from '@/lib/banner/banner.index';
import { verlangeHauptfensterFuerBanner } from '@/lib/plattform/fensterart';
import { Bedienknopf } from '@/components/bedienbausteine/bedienknopf/bedienknopf.index';
import { ScrollFades } from '@/components/bedienbausteine/ScrollFades';
import { useStilPlattformart, useUiSkalierungsFaktor } from '@/hooks/einstellungen/useUiGroesse';
import { useAbstandRollen } from '@/hooks/stil/useAbstandRollen';
import { useButtonRollen } from '@/hooks/stil/useButtonRollen';
import { useRadiusRollen } from '@/hooks/stil/useRadiusRollen';
import { TextAnzeige, TextAttributElement } from '@/components/textanzeige/textanzeige.index';
import { useTextRollen } from '@/hooks/stil/useTextRollen';
import { useScrollFades } from '@/hooks/utils/useScrollFades';
import { overlayAussenPadding } from '@/lib/stil/paddingRollen';
import { MobileBannerEintrag } from './MobileBannerEintrag';
import { useBannerGeometrie } from './useBannerGeometrie';

/** Über Hauptansicht und Overlay-Stapel. */
const BANNER_Z = 2000;

interface BannerPosition {
  textspalte: HTMLDivElement | null;
  seitenleisteLinks: boolean;
}

export function MobileBannerHost({ textspalte, seitenleisteLinks }: BannerPosition) {
  verlangeHauptfensterFuerBanner();
  const banner = useSyncExternalStore(abonniereBannerStand, leseBannerStand);
  return banner.length ? (
    <BannerStapel textspalte={textspalte} seitenleisteLinks={seitenleisteLinks} banner={banner} />
  ) : null;
}

function BannerStapel({
  banner,
  textspalte,
  seitenleisteLinks,
}: BannerPosition & { banner: ReturnType<typeof leseBannerStand> }) {
  const rand = overlayAussenPadding(useUiSkalierungsFaktor(), useStilPlattformart());
  const abstandRollen = useAbstandRollen();
  const buttonRollen = useButtonRollen();
  const radiusRollen = useRadiusRollen();
  const textRollen = useTextRollen();
  const scrollRef = useRef<HTMLDivElement>(null);
  const { vorAnfang, nachEnde } = useScrollFades(scrollRef, 'vertikal');
  const geometrie = useBannerGeometrie(textspalte, seitenleisteLinks);
  const { scrollbar } = geometrie;
  const eintraege: ReactElement[] = banner.map((eintrag) => (
    <MobileBannerEintrag key={eintrag.id} banner={eintrag} scrollbar={scrollbar} />
  ));

  return (
    <div
      ref={geometrie.hostRef}
      className="mobile-bannerhost"
      data-mobile-bannerhost="true"
      style={{
        height: `calc((${geometrie.viewport.hoehe}px - env(safe-area-inset-top, 0px) - env(safe-area-inset-bottom, 0px)) * 0.5)`,
        top: `calc(${geometrie.viewport.oben}px + env(safe-area-inset-top, 0px))`,
        left: `calc(${geometrie.links} + ${rand}px)`,
        right: `calc(${geometrie.rechts} + ${rand}px)`,
        zIndex: BANNER_Z,
      }}
    >
      <div className="mobile-bannerstapel">
        {scrollbar && banner.length > 1 ? (
          <div
            className="mobile-banner-sammelkopf"
            style={{
              ...textRollen.standardtextBetont,
              paddingInlineStart: abstandRollen.standard,
              borderRadius: radiusRollen.banner,
            }}
          >
            <TextAnzeige text={`${banner.length} Meldungen`} />
            <Bedienknopf onClick={alleBannerSchliessen} stil={buttonRollen.textbutton()}>
              <TextAnzeige text="Alle löschen" />
            </Bedienknopf>
          </div>
        ) : null}
        <div className="mobile-banner-scrollrahmen">
          <TextAttributElement
            element="div"
            ref={scrollRef}
            className="mobile-banner-scrollbereich"
            role={scrollbar ? 'region' : undefined}
            aria-label={scrollbar ? 'Meldungen' : undefined}
            tabIndex={scrollbar ? 0 : undefined}
          >
            <div
              ref={geometrie.inhaltRef}
              className="mobile-bannerliste"
              style={{ gap: abstandRollen.kompakt }}
            >
              {eintraege}
            </div>
          </TextAttributElement>
          {scrollbar ? (
            <ScrollFades achse="vertikal" vorAnfang={vorAnfang} nachEnde={nachEnde} />
          ) : null}
        </div>
      </div>
    </div>
  );
}
