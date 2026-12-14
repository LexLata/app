// Normmodus-Ergebnisinhalt der mobilen Suchansicht (Hauptansicht oder Suchoverlay),
// verbunden mit der Zielnavigation.
import type { useSuchverzeichnis } from '@/hooks/useSuchverzeichnis';
import type { VerlaufEintrag } from '@/lib/domain/app/appTypes';
import { MobileNormmodusErgebnisse } from '@/mobile/screens/MobileNormmodusErgebnisse';
import type { Suchrahmen } from './MobileSuchrahmen';
import type { useZielnavigation } from '@/mobile/zielnavigation/useZielnavigation';

export function MobileNormmodusAnsicht({
  besitzer,
  rahmen,
  suchtext,
  meldung,
  ohneAktivesGesetz,
  ziele,
  suchverzeichnis,
  liesAktivesElement,
  onVolltextWechseln,
  onImportLaeuft,
}: {
  /** Ebene des Suchoverlays; ohne Ebene ist die Ansicht die Hauptansicht. */
  besitzer?: number;
  rahmen: Suchrahmen;
  suchtext: string;
  meldung?: string;
  ohneAktivesGesetz?: true;
  ziele: ReturnType<typeof useZielnavigation>;
  suchverzeichnis: ReturnType<typeof useSuchverzeichnis>;
  /** Aktives Element der Hauptansicht für den Artikelkontext. */
  liesAktivesElement: () => VerlaufEintrag | undefined;
  onVolltextWechseln?: () => void;
  onImportLaeuft: (laeuft: boolean) => void;
}) {
  const { hauptansicht } = ziele;
  const angezeigt = hauptansicht.art === 'textansicht' ? hauptansicht.gesetz : null;
  return (
    <MobileNormmodusErgebnisse
      suchverzeichnis={suchverzeichnis}
      rahmen={rahmen}
      suchtext={suchtext}
      meldung={meldung}
      ohneAktivesGesetz={ohneAktivesGesetz}
      onVolltextWechseln={onVolltextWechseln}
      onImportLaeuft={onImportLaeuft}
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
    />
  );
}
