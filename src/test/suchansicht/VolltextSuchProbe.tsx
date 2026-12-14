// Desktop-Suchansicht im Volltextmodus wie im Suchoverlay, aber mit frei wählbarem Suchbereich und
// eigener Sucheingabe, um den Volltext-Ergebnisinhalt unabhängig von der Suchsitzung zu bedienen.
import { useRef, useState, type ComponentProps } from 'react';
import {
  OverlayRahmen,
  OVERLAY_BREITE_GROSS,
} from '@/components/overlay-rahmen/overlay-rahmen.index';
import { Suchansicht } from '@/components/suchansicht/suchansicht.index';
import { VolltextErgebnisse } from '@/desktop/components/hauptfenster/volltextsuche/volltextsuche.index';
import type { VolltextSuchbereich } from '@/hooks/volltextsuch-steuerung/volltextsuch-steuerung.index';

type ErgebnisProps = ComponentProps<typeof VolltextErgebnisse>;

export type VolltextSuchProbeProps = VolltextSuchbereich & {
  onSchliessen: () => void;
  onNormNavigieren: ErgebnisProps['onNormNavigieren'];
  onZumOeffnen?: () => void;
  suchverzeichniseintraege?: ErgebnisProps['suchverzeichniseintraege'];
  minimalistischerModus?: boolean;
  sucheingabe?: ErgebnisProps['sucheingabe'];
  suchbereichAktion?: { kurztitel: string; wechseln: () => void };
};

export function VolltextSuchProbe({
  onSchliessen,
  minimalistischerModus = false,
  sucheingabe,
  suchbereichAktion,
  onZumOeffnen,
  ...ergebnis
}: VolltextSuchProbeProps) {
  const inputRef = useRef<HTMLInputElement>(null);
  const [lokalerSuchtext, setLokalenSuchtext] = useState('');
  const eingabe = sucheingabe ?? { suchtext: lokalerSuchtext, setSuchtext: setLokalenSuchtext };
  const zumOeffnen = minimalistischerModus ? undefined : onZumOeffnen;
  const alleGesetze = !ergebnis.gesetz;
  return (
    <OverlayRahmen onSchliessen={onSchliessen} breite={OVERLAY_BREITE_GROSS} variante="suche">
      <Suchansicht
        inputRef={inputRef}
        suchtext={eingabe.suchtext}
        onSuchtextAendern={eingabe.setSuchtext}
        suchziel={{
          modus: 'volltextmodus',
          bereich: alleGesetze ? 'alleGesetze' : 'aktivesGesetz',
        }}
        moduswahl={
          zumOeffnen && {
            kurztitel: suchbereichAktion?.kurztitel,
            wechseln: (ziel) =>
              ziel.modus === 'normmodus' ? zumOeffnen() : suchbereichAktion?.wechseln(),
          }
        }
        normmodusInhalt={() => <></>}
        volltextInhalt={({ zumNormmodus }) => (
          <VolltextErgebnisse
            {...ergebnis}
            inputRef={inputRef}
            sucheingabe={eingabe}
            onZumOeffnen={zumNormmodus}
          />
        )}
      />
    </OverlayRahmen>
  );
}
