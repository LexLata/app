// Mobiler Aktualisierungskopf, ein Scrollbereich und das zugehörige Info-Teiloverlay.
import { useRef, useState } from 'react';
import { Suchfeld } from '@/components/bedienbausteine/suchfeld/suchfeld.index';
import {
  AKTUALISIERUNGSINDEXFEHLER,
  AKTUALISIERUNGSQUELLEN,
  KandidatenListe,
  LeerZustand,
  useAktualisierungsansicht,
} from '@/components/gesetze/aktualisieren/aktualisieren.index';
import { TextAnzeige } from '@/components/textanzeige/textanzeige.index';
import type { Aktualisierungssteuerung } from '@/hooks/aktualisierung/aktualisierung.index';
import { useUiSkalierungsFaktor } from '@/hooks/einstellungen/useUiGroesse';
import { useTextRollen } from '@/hooks/stil/useTextRollen';
import type { LesbarerSuchverzeichniseintrag } from '@/lib/domain/app/oeffnen/oeffnen.index';
import { overlayKopfPadding, zeilePadding } from '@/lib/stil/paddingRollen';
import { MobileSuchtrefferListe } from '@/mobile/components/MobileSuchtrefferListe';
import { MobileOverlayRahmen } from './MobileOverlayRahmen';
import { useOverlayEbene } from './stapel/overlayEbene';

export function MobileAktualisierungsansicht({
  gesetze,
  wirdVorbereitet,
  steuerung,
  onInfosOeffnen,
}: {
  gesetze: LesbarerSuchverzeichniseintrag[];
  wirdVorbereitet: boolean;
  steuerung: Aktualisierungssteuerung;
  onInfosOeffnen: (hinweis: string | undefined) => void;
}) {
  const { aktiv } = useOverlayEbene();
  const sucheRef = useRef<HTMLInputElement>(null);
  const viewportRef = useRef<HTMLDivElement>(null);
  const [suchtext, setSuchtext] = useState('');
  const faktor = useUiSkalierungsFaktor();
  const textRollen = useTextRollen();
  const ansicht = useAktualisierungsansicht(gesetze, wirdVorbereitet, steuerung, suchtext);
  const { zeilen, sammelauftrag, abschluss } = steuerung;
  const { listenstand, hinweis, treffer } = ansicht;
  const leertext = {
    vorbereitung: 'Gesetzesliste wird vorbereitet …',
    indexfehler: AKTUALISIERUNGSINDEXFEHLER,
    wartet: 'Gesetzesliste wird vorbereitet …',
  };

  return (
    <MobileOverlayRahmen titel="Aktualisieren" inhaltScrollt={false}>
      <div style={{ flexShrink: 0, padding: overlayKopfPadding(faktor, 'mobile') }}>
        <Suchfeld
          inputRef={sucheRef}
          value={suchtext}
          onChange={setSuchtext}
          beschriftung="Gesetze suchen"
          platzhalter="Suchen …"
        />
      </div>
      <MobileSuchtrefferListe
        viewportRef={viewportRef}
        aktiv={aktiv}
        beiNutzerscroll={() => sucheRef.current?.blur()}
        reichtBisUnterenRand
      >
        <KandidatenListe
          kandidaten={treffer}
          zustaende={zeilen}
          einzelaktionGesperrt={!aktiv || ansicht.aktionenGesperrt || !!sammelauftrag}
          sammelauftrag={sammelauftrag}
          sammelaktionGesperrt={!aktiv || ansicht.sammelaktionGesperrt}
          sammelbeschriftung={ansicht.beschriftung}
          zuletztGeprueft={ansicht.zuletztGeprueft}
          datenbankwahl={ansicht.datenbankwahl}
          direktwarnung={ansicht.direktwarnung}
          abschluss={abschluss}
          onEinzeln={steuerung.einzelnStarten}
          onAlle={ansicht.alleStarten}
          onInfosOeffnen={() => {
            if (aktiv) onInfosOeffnen(hinweis);
          }}
          leerzustand={
            listenstand !== 'liste' ? (
              <>
                {listenstand === 'leer' ? (
                  <LeerZustand />
                ) : (
                  <TextAnzeige
                    element="div"
                    style={{ ...textRollen.hinweistext, padding: zeilePadding(faktor, 'mobile') }}
                    text={leertext[listenstand]}
                  />
                )}
                {abschluss !== null && (
                  <TextAnzeige
                    element="div"
                    style={{ ...textRollen.hinweistext, padding: zeilePadding(faktor, 'mobile') }}
                    text={abschluss}
                  />
                )}
              </>
            ) : undefined
          }
        />
      </MobileSuchtrefferListe>
    </MobileOverlayRahmen>
  );
}

export function MobileAktualisierungsinfos({ hinweis }: { hinweis?: string }) {
  const faktor = useUiSkalierungsFaktor();
  const textRollen = useTextRollen();

  return (
    <MobileOverlayRahmen titel="Weitere Infos">
      <div style={{ padding: zeilePadding(faktor, 'mobile'), overflowWrap: 'anywhere' }}>
        {hinweis && <TextAnzeige element="p" text={hinweis} style={textRollen.hinweistext} />}
        <TextAnzeige element="p" text={AKTUALISIERUNGSQUELLEN} style={textRollen.hinweistext} />
      </div>
    </MobileOverlayRahmen>
  );
}
