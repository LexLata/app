// Desktop-Öffnen-Overlay mit echter Öffnungssteuerung: Importangebote laufen wie in der App
// über Bestandsprüfung und Quellenimport; die Anzeige meldet das geladene Gesetz zurück.
import { useState, type ComponentProps } from 'react';
import { useSuchverzeichnis } from '@/hooks/useSuchverzeichnis';
import type { GesetzDarstellung } from '@/lib/domain/gesetz/gesetzTypes';
import { OeffnenOverlay } from '@/desktop/components/hauptfenster/oeffnen-overlay/oeffnen-overlay.index';
import { useOeffnungssteuerung } from '@/hooks/oeffnungssteuerung/oeffnungssteuerung.index';
import { ladeGesetzFuerTest, vergissReferenzimporte } from '@/test/import/referenzimportAttrappe';

type OverlayProps = ComponentProps<typeof OeffnenOverlay>;
type Anzeige = (gesetz: GesetzDarstellung, xmlId?: string) => void;

export type OeffnenOverlayProbeProps = Omit<
  OverlayProps,
  'onImportangebotOeffnen' | 'onInstalliertOeffnen' | 'suchverzeichnis'
> & {
  suchverzeichnis?: OverlayProps['suchverzeichnis'];
  onInstalliertOeffnen?: OverlayProps['onInstalliertOeffnen'];
  /** Angezeigtes Gesetz nach Öffnung eines Importangebots im aktiven Tab. */
  onGesetzOeffnen?: Anzeige;
  onNeuenTabOeffnen?: Anzeige;
};

export function OeffnenOverlayProbe({
  onInstalliertOeffnen = () => {},
  onGesetzOeffnen,
  onNeuenTabOeffnen,
  suchverzeichnis,
  ...props
}: OeffnenOverlayProbeProps) {
  // Jede eingehängte Probe beginnt ohne Übernahmen früherer Tests.
  useState(vergissReferenzimporte);
  const eigenesVerzeichnis = useSuchverzeichnis(!suchverzeichnis);
  const steuerung = useOeffnungssteuerung(ladeGesetzFuerTest);
  return (
    <OeffnenOverlay
      {...props}
      suchverzeichnis={suchverzeichnis ?? eigenesVerzeichnis}
      onInstalliertOeffnen={onInstalliertOeffnen}
      onImportangebotOeffnen={(gesetzesreferenz, suchimport, neuerTab) =>
        steuerung.starten({
          ...suchimport,
          ziel: { gesetzesreferenz },
          anzeigen: (wechsle) => {
            wechsle((gesetz, xmlId) => {
              (neuerTab ? onNeuenTabOeffnen : onGesetzOeffnen)?.(gesetz, xmlId ?? undefined);
              return true;
            });
          },
        }).abbrechen
      }
    />
  );
}
