// Mobiles Vollbildoverlay mit festem Suchkopf und einzeln bedienbaren Gesetzeszeilen.
import { DotsThree } from '@phosphor-icons/react';
import { useRef, type ReactElement } from 'react';
import { Bedienknopf } from '@/components/bedienbausteine/bedienknopf/bedienknopf.index';
import { Listenzeile } from '@/components/bedienbausteine/listenzeile/listenzeile.index';
import { Suchfeld } from '@/components/bedienbausteine/suchfeld/suchfeld.index';
import { GesetzesuebersichtTitel } from '@/components/gesetzesuebersicht-bausteine/gesetzesuebersicht-bausteine.index';
import { TextAnzeige } from '@/components/textanzeige/textanzeige.index';
import type { LesbarerSuchverzeichniseintrag } from '@/lib/domain/app/oeffnen/oeffnen.index';
import { gesetzesreferenzSchluessel, referenzVon } from '@/lib/domain/gesetz/gesetzesreferenz';
import type { Gesetzesreferenz } from '@/lib/domain/gesetz/gesetzTypes';
import { useStilPlattformart, useUiSkalierungsFaktor } from '@/hooks/einstellungen/useUiGroesse';
import { useButtonRollen } from '@/hooks/stil/useButtonRollen';
import { useGesetzesuebersicht } from '@/hooks/useGesetzesuebersicht';
import { useIconGroessen, useTextRollen } from '@/hooks/stil/useTextRollen';
import { overlayKopfPadding } from '@/lib/stil/paddingRollen';
import { MobileSuchtrefferListe } from '@/mobile/components/MobileSuchtrefferListe';
import { useMobileTrefferlistenBedienung } from '@/mobile/components/useMobileTrefferlistenBedienung';
import { MobileOverlayRahmen } from '@/mobile/overlay/MobileOverlayRahmen';
import { useOverlayEbene } from '@/mobile/overlay/stapel/overlayEbene';
import { erkenneMobileGesetzesuebersichtBedienung } from '@/mobile/tastenkuerzel/mobileTastenkuerzel';

export function MobileGesetzesuebersicht({
  gesetze,
  wirdVorbereitet,
  onGesetzOeffnen,
  onAktionenOeffnen,
}: {
  gesetze: readonly LesbarerSuchverzeichniseintrag[];
  wirdVorbereitet: boolean;
  onGesetzOeffnen: (gesetz: Gesetzesreferenz) => void;
  onAktionenOeffnen: (gesetz: Gesetzesreferenz) => void;
}) {
  const { aktiv } = useOverlayEbene();
  const inputRef = useRef<HTMLInputElement>(null);
  const viewportRef = useRef<HTMLDivElement>(null);
  const {
    suchtext,
    setSuchtext,
    treffer,
    anzahltext,
    leerhinweis,
    auswahlSchluessel: auswahl,
    setAuswahlSchluessel: setAuswahl,
    unterscheidbarerTitel,
  } = useGesetzesuebersicht(gesetze, wirdVorbereitet);
  const uiFaktor = useUiSkalierungsFaktor();
  const plattformart = useStilPlattformart();
  const buttonRollen = useButtonRollen();
  const iconGroessen = useIconGroessen();
  const textRollen = useTextRollen();
  const markierterIndex = treffer.findIndex(
    (gesetz) => gesetzesreferenzSchluessel(gesetz) === auswahl,
  );

  function oeffneZeile(index: number) {
    const gesetz = treffer[index];
    if (aktiv && gesetz) onGesetzOeffnen(referenzVon(gesetz));
  }

  useMobileTrefferlistenBedienung({
    aktiv,
    inputRef,
    viewportRef,
    suchfeldHatVorrang: true,
    trefferzahl: treffer.length,
    markierterIndex,
    erkenneAktion: erkenneMobileGesetzesuebersichtBedienung,
    markiere: (index) => {
      const gesetz = treffer[index];
      if (gesetz) setAuswahl(gesetzesreferenzSchluessel(gesetz));
    },
    oeffne: oeffneZeile,
  });

  const zeilen: ReactElement[] = treffer.map((gesetz, index) => {
    const schluessel = gesetzesreferenzSchluessel(gesetz);
    const name = unterscheidbarerTitel(gesetz);
    const markiert = index === markierterIndex;
    return (
      <div
        key={schluessel}
        data-fokus-ohne-scroll
        style={{
          display: 'flex',
          alignItems: 'center',
          borderBottom: '1px solid var(--rahmen)',
        }}
      >
        <div style={{ flex: 1, minWidth: 0 }}>
          <Listenzeile
            data-idx={index}
            markiert={markiert}
            aktuell={markiert}
            fokussierbar
            onClick={() => oeffneZeile(index)}
            onKeyDown={(event) => {
              if (event.key !== ' ' || event.nativeEvent.isComposing) return;
              if (event.ctrlKey || event.altKey || event.metaKey || event.shiftKey) return;
              event.preventDefault();
              if (!event.repeat) oeffneZeile(index);
            }}
          >
            <GesetzesuebersichtTitel kurztitel={name} langtitel={gesetz.langtitel} />
          </Listenzeile>
        </div>
        <Bedienknopf
          beschriftung={`Aktionen für ${name}`}
          stil={buttonRollen.iconButton(false)}
          onClick={(event) => {
            if (!aktiv) return;
            event.currentTarget.focus({ preventScroll: true });
            onAktionenOeffnen(referenzVon(gesetz));
          }}
        >
          <DotsThree aria-hidden size={iconGroessen.iconButton} weight="bold" />
        </Bedienknopf>
      </div>
    );
  });

  return (
    <MobileOverlayRahmen titel="Gesetze verwalten" inhaltScrollt={false}>
      <div style={{ flexShrink: 0, padding: overlayKopfPadding(uiFaktor, plattformart) }}>
        <Suchfeld
          inputRef={inputRef}
          value={suchtext}
          onChange={(wert) => {
            setAuswahl(null);
            setSuchtext(wert);
          }}
          beschriftung="Gesetze suchen"
          platzhalter="Suchen …"
        />
        <TextAnzeige element="div" text={anzahltext} style={textRollen.hinweistext} />
      </div>
      <MobileSuchtrefferListe
        viewportRef={viewportRef}
        aktiv={aktiv}
        beiNutzerscroll={() => inputRef.current?.blur()}
        reichtBisUnterenRand
      >
        <>
          {treffer.length === 0 && (
            <TextAnzeige
              element="div"
              text={leerhinweis}
              style={{
                ...textRollen.leererZustandText,
                textAlign: 'center',
                padding: overlayKopfPadding(uiFaktor, plattformart),
              }}
            />
          )}
          {zeilen}
        </>
      </MobileSuchtrefferListe>
    </MobileOverlayRahmen>
  );
}
