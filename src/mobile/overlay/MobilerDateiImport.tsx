// Mobiler Vollbildrahmen für den gemeinsamen Datei-Import.
import { useRef, type ReactElement } from 'react';
import { DateiImportOverlay } from '@/components/dateiaustausch-bedienung/dateiaustausch-bedienung.index';
import { ScrollFades } from '@/components/bedienbausteine/ScrollFades';
import { useUiSkalierungsFaktor } from '@/hooks/einstellungen/useUiGroesse';
import { useScrollFades } from '@/hooks/utils/useScrollFades';
import { overlayAussenPadding } from '@/lib/stil/paddingRollen';
import { MobileOverlayRahmen } from './MobileOverlayRahmen';
import { useOverlayEbene } from './stapel/overlayEbene';

export function MobilerDateiImport() {
  const { ebene } = useOverlayEbene();
  const scrollRef = useRef<HTMLDivElement>(null);
  const fades = useScrollFades(scrollRef, 'vertikal');
  const aussenPadding = overlayAussenPadding(useUiSkalierungsFaktor(), 'mobile');

  return (
    <DateiImportOverlay
      meldeSchliesssperre={(gesperrt) => {
        if (ebene) ebene.steuerung.meldeVertrag(ebene.id, { gesperrt });
      }}
      // Der mobile Fensterbestand erhält dieselbe Bestandsmeldung und lädt das aktive Gesetz.
      onNeuLaden={() => Promise.resolve()}
      mobilerRahmen={(inhalt: ReactElement, gesperrt) => (
        <MobileOverlayRahmen titel="Dateien importieren" inhaltScrollt={false} gesperrt={gesperrt}>
          <div className="mobile-suchtreffer">
            <div ref={scrollRef} className="mobile-suchtreffer-scroll">
              <div
                className="mobile-informationsinhalt"
                style={{
                  padding: aussenPadding,
                  paddingBottom: `calc(${aussenPadding}px + env(safe-area-inset-bottom, 0px))`,
                }}
              >
                {inhalt}
              </div>
            </div>
            <ScrollFades achse="vertikal" vorAnfang={fades.vorAnfang} nachEnde={fades.nachEnde} />
          </div>
        </MobileOverlayRahmen>
      )}
    />
  );
}
