// Desktop-Suchansicht im Modus Norm öffnen mit echter Öffnungssteuerung: Importangebote laufen wie
// in der App über Bestandsprüfung und Quellenimport; die Anzeige meldet das geladene Gesetz zurück.
// Rahmen, Suchkopf und Modusleiste entsprechen dem Suchoverlay; die Sucheingabe ist frei wählbar.
import { useRef, useState, type ComponentProps } from 'react';
import {
  OverlayRahmen,
  OVERLAY_BREITE_GROSS,
} from '@/components/overlay-rahmen/overlay-rahmen.index';
import { Suchansicht } from '@/components/suchansicht/suchansicht.index';
import { useSuchverzeichnis } from '@/hooks/useSuchverzeichnis';
import type { GesetzDarstellung } from '@/lib/domain/gesetz/gesetzTypes';
import { NormmodusErgebnisse } from '@/desktop/components/hauptfenster/normmodus/normmodus.index';
import { useOeffnungssteuerung } from '@/hooks/oeffnungssteuerung/oeffnungssteuerung.index';
import { ladeGesetzFuerTest, vergissReferenzimporte } from '@/test/import/referenzimportAttrappe';
import type { GesetzLader } from '@/lib/gesetz-laden/gesetz-laden.index';

type ErgebnisProps = ComponentProps<typeof NormmodusErgebnisse>;
type Anzeige = (gesetz: GesetzDarstellung, xmlId?: string) => void;

export type NormmodusSuchProbeProps = Omit<
  ErgebnisProps,
  'onImportangebotOeffnen' | 'onInstalliertOeffnen' | 'suchverzeichnis' | 'inputRef' | 'suchtext'
> & {
  suchverzeichnis?: ErgebnisProps['suchverzeichnis'];
  sucheingabe?: { suchtext: string; setSuchtext: (text: string) => void };
  onInstalliertOeffnen?: ErgebnisProps['onInstalliertOeffnen'];
  /** Ersetzt die echte Öffnungssteuerung für Importangebote. */
  onImportangebotOeffnen?: ErgebnisProps['onImportangebotOeffnen'];
  /** Angezeigtes Gesetz nach Öffnung eines Importangebots im aktiven Tab. */
  onGesetzOeffnen?: Anzeige;
  onNeuenTabOeffnen?: Anzeige;
  /** Ersetzt den Ladezugang der Öffnungssteuerung, etwa durch einen echten Fensterbestand. */
  ladeGesetz?: GesetzLader;
};

export function NormmodusSuchProbe({
  onInstalliertOeffnen = () => {},
  onImportangebotOeffnen,
  onGesetzOeffnen,
  onNeuenTabOeffnen,
  suchverzeichnis,
  sucheingabe,
  ladeGesetz = ladeGesetzFuerTest,
  ...props
}: NormmodusSuchProbeProps) {
  // Jede eingehängte Probe beginnt ohne Übernahmen früherer Tests.
  useState(vergissReferenzimporte);
  const eigenesVerzeichnis = useSuchverzeichnis(!suchverzeichnis);
  const steuerung = useOeffnungssteuerung(ladeGesetz);
  const inputRef = useRef<HTMLInputElement>(null);
  const [lokalerSuchtext, setLokalenSuchtext] = useState(props.initialInput ?? '');
  const eingabe = sucheingabe ?? { suchtext: lokalerSuchtext, setSuchtext: setLokalenSuchtext };
  const { onSchliessen, onKeineVerbindung, onVolltextWechseln } = props;
  return (
    <OverlayRahmen
      onSchliessen={() => {
        onKeineVerbindung?.(false);
        onSchliessen();
      }}
      breite={OVERLAY_BREITE_GROSS}
      variante="suche"
      kannSchliessen={!props.einfuehrungGesperrt}
    >
      <Suchansicht
        inputRef={inputRef}
        suchtext={eingabe.suchtext}
        onSuchtextAendern={eingabe.setSuchtext}
        suchziel={{ modus: 'normmodus' }}
        dataEinfuehrungZiel="oeffnen-eingabe"
        moduswahl={onVolltextWechseln && { wechseln: () => onVolltextWechseln() }}
        wechselGesperrt={!!props.volltextWechselGesperrt || !!props.einfuehrungGesperrt}
        volltextInhalt={() => <></>}
        normmodusInhalt={({ onImportLaeuft }) => (
          <NormmodusErgebnisse
            {...props}
            inputRef={inputRef}
            suchtext={eingabe.suchtext}
            onImportLaeuft={(laeuft) => {
              onImportLaeuft(laeuft);
              props.onImportLaeuft?.(laeuft);
            }}
            suchverzeichnis={suchverzeichnis ?? eigenesVerzeichnis}
            onInstalliertOeffnen={onInstalliertOeffnen}
            onImportangebotOeffnen={
              onImportangebotOeffnen ??
              ((gesetzesreferenz, suchimport, neuerTab) =>
                steuerung.starten({
                  ...suchimport,
                  ziel: { gesetzesreferenz },
                  anzeigen: (wechsle) => {
                    wechsle((gesetz, xmlId) => {
                      (neuerTab ? onNeuenTabOeffnen : onGesetzOeffnen)?.(
                        gesetz,
                        xmlId ?? undefined,
                      );
                      return true;
                    });
                  },
                }).abbrechen)
            }
          />
        )}
      />
    </OverlayRahmen>
  );
}
