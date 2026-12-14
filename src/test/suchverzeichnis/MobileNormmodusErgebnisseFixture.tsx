// Gemeinsame mobile Suchoberfläche für Import- und Invalidierungsprüfungen ohne installierte Gesetze.
import type { GesetzDarstellung } from '@/lib/domain/gesetz/gesetzTypes';
import { useState, type ComponentProps } from 'react';
import { MobileSuchrahmen } from '@/mobile/overlay/MobileSuchrahmen';
import { useSuchverzeichnis } from '@/hooks/useSuchverzeichnis';
import { MobileNormmodusErgebnisse } from '@/mobile/screens/MobileNormmodusErgebnisse';
import { useOeffnungssteuerung } from '@/hooks/oeffnungssteuerung/oeffnungssteuerung.index';
import { leseGesetz } from '@/lib/persistenz/gesetz/gesetz.index';
export function MobileNormmodusErgebnisseFixture({
  onGesetzGewaehlt,
}: {
  onGesetzGewaehlt: (gesetz: GesetzDarstellung, xmlId?: string) => void;
}) {
  const oeffnen = useOeffnungssteuerung((referenz) => leseGesetz(referenz));
  const anzeigen: Parameters<typeof oeffnen.starten>[0]['anzeigen'] = (bestaetigen) => {
    bestaetigen((gesetz, xmlId) => {
      onGesetzGewaehlt(gesetz, xmlId ?? undefined);
      return true;
    });
  };
  return (
    <MobileNormmodusErgebnisseMitSuchverzeichnis
      zuletztGezeigtesGesetz={null}
      onTrefferGewaehlt={(treffer) => {
        if (treffer.art !== 'installiert') return;
        oeffnen.starten({
          ziel: {
            gesetzesreferenz: treffer.gesetzesreferenz,
            xmlId: treffer.norm?.xmlId,
            nurInstalliert: true,
          },
          anzeigen,
        });
      }}
      onImportangebotOeffnen={(gesetzesreferenz, suchimport) =>
        oeffnen.starten({ ...suchimport, ziel: { gesetzesreferenz }, anzeigen })
      }
      lexlataTastaturAktiv={false}
    />
  );
}

/** Normöffnen-Ergebnisinhalt im mobilen Suchrahmen, wie ihn die Suchansicht einbettet. */
export function MobileNormmodusErgebnisseMitSuchverzeichnis({
  alsOverlay = false,
  vorbelegung = '',
  sucheingabe,
  lexlataTastaturAktiv,
  oeffneMenue,
  onImportLaeuft,
  ...props
}: Omit<
  ComponentProps<typeof MobileNormmodusErgebnisse>,
  'suchverzeichnis' | 'rahmen' | 'suchtext'
> & {
  alsOverlay?: boolean;
  vorbelegung?: string;
  sucheingabe?: { suchtext: string; setSuchtext: (text: string) => void };
  lexlataTastaturAktiv: boolean;
  oeffneMenue?: () => void;
}) {
  const suchverzeichnis = useSuchverzeichnis();
  const [lokalerSuchtext, setLokalenSuchtext] = useState(vorbelegung);
  const { suchtext, setSuchtext } = sucheingabe ?? {
    suchtext: lokalerSuchtext,
    setSuchtext: setLokalenSuchtext,
  };
  const { onVolltextWechseln } = props;

  return (
    <MobileSuchrahmen
      alsOverlay={alsOverlay}
      titel="Gesetz oder Norm öffnen"
      beschriftung="Gesetz oder Norm eingeben"
      suchziel={{ modus: 'normmodus' }}
      suchtext={suchtext}
      onSuchtextAendern={setSuchtext}
      lexlataTastatur={lexlataTastaturAktiv}
      oeffneMenue={oeffneMenue}
      moduswahl={onVolltextWechseln && { wechseln: () => onVolltextWechseln() }}
      onWechselsperre={onImportLaeuft}
      inhalt={(rahmen) => ({
        normmodusInhalt: (bedienung) => (
          <MobileNormmodusErgebnisse
            {...props}
            rahmen={rahmen}
            suchtext={suchtext}
            suchverzeichnis={suchverzeichnis}
            onImportLaeuft={bedienung.onImportLaeuft}
          />
        ),
        volltextInhalt: () => <></>,
      })}
    />
  );
}
