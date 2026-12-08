// Öffnen-Ansicht als Hauptansicht ohne Gesetz oder als Inhalt einer Overlay-Ebene,
// verbunden mit der Zielnavigation.
import type { useSuchverzeichnis } from '@/hooks/useSuchverzeichnis';
import type { VerlaufEintrag } from '@/lib/domain/app/appTypes';
import { MobileMenueKnopf } from '@/mobile/components/MobileMenueKnopf';
import { OeffnenScreen } from '@/mobile/screens/OeffnenScreen';
import type { useZielnavigation } from '@/mobile/zielnavigation/useZielnavigation';
import type { OVERLAY_DARSTELLUNG } from './mobileOverlayArten';
import type { OverlayEbene } from './stapel/useOverlaySteuerung';

type MobileOverlayArt = keyof typeof OVERLAY_DARSTELLUNG;

export function MobileOeffnenAnsicht({
  ebene,
  ziele,
  suchverzeichnis,
  liesAktivesElement,
  lexlataTastaturAktiv,
  sucheingabeHauptansicht,
  oeffneMenue,
  onVolltextWechseln,
}: {
  /** Overlay-Ebene; ohne Ebene ist die Ansicht die Hauptansicht. */
  ebene?: Pick<OverlayEbene<MobileOverlayArt>, 'id' | 'oberflaeche'>;
  ziele: ReturnType<typeof useZielnavigation>;
  suchverzeichnis: ReturnType<typeof useSuchverzeichnis>;
  /** Aktives Element der Hauptansicht für den Artikelkontext. */
  liesAktivesElement: () => VerlaufEintrag | undefined;
  lexlataTastaturAktiv: boolean;
  sucheingabeHauptansicht: { suchtext: string; setSuchtext: (text: string) => void };
  oeffneMenue: () => void;
  onVolltextWechseln: () => void;
}) {
  const { hauptansicht } = ziele;
  const besitzer = ebene?.id;
  const meldung = ebene?.oberflaeche?.meldung;
  const ohneAktivesGesetz = ebene?.oberflaeche?.ohneAktivesGesetz;
  const angezeigt = hauptansicht.art === 'textansicht' ? hauptansicht.gesetz : null;
  return (
    <OeffnenScreen
      suchverzeichnis={suchverzeichnis}
      vorbelegung={ebene?.oberflaeche?.suchtext}
      sucheingabe={ebene ? undefined : sucheingabeHauptansicht}
      meldung={meldung}
      ohneAktivesGesetz={ohneAktivesGesetz}
      kopfAktionen={<MobileMenueKnopf onClick={oeffneMenue} />}
      alsOverlay={besitzer !== undefined}
      onVolltextWechseln={onVolltextWechseln}
      // Wie die Suche eines Öffnen-Links ohne Bezug zum angezeigten Gesetz.
      zuletztGezeigtesGesetz={ohneAktivesGesetz ? null : angezeigt}
      aktivesElement={ohneAktivesGesetz ? undefined : liesAktivesElement()}
      onTrefferGewaehlt={(treffer) => {
        if (treffer.art !== 'installiert') return;
        ziele.oeffne(
          {
            gesetzesreferenz: treffer.gesetzesreferenz,
            xmlId: treffer.norm?.xmlId,
            nurInstalliert: true,
          },
          { besitzer },
        );
      }}
      onImportangebotOeffnen={(gesetzesreferenz, suchimport) =>
        ziele.oeffne({ gesetzesreferenz }, { ...suchimport, besitzer })
      }
      lexlataTastaturAktiv={lexlataTastaturAktiv}
    />
  );
}
