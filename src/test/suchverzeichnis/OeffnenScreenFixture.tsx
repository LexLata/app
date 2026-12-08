// Gemeinsame mobile Suchoberfläche für Import- und Invalidierungsprüfungen ohne installierte Gesetze.
import type { GesetzDarstellung } from '@/lib/domain/gesetz/gesetzTypes';
import type { ComponentProps } from 'react';
import { useSuchverzeichnis } from '@/hooks/useSuchverzeichnis';
import { OeffnenScreen } from '@/mobile/screens/OeffnenScreen';
import { useOeffnungssteuerung } from '@/hooks/oeffnungssteuerung/oeffnungssteuerung.index';
import { leseGesetz } from '@/lib/persistenz/gesetz/gesetz.index';
export function OeffnenScreenFixture({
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
    <OeffnenScreenMitSuchverzeichnis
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

export function OeffnenScreenMitSuchverzeichnis(
  props: Omit<ComponentProps<typeof OeffnenScreen>, 'suchverzeichnis'>,
) {
  const suchverzeichnis = useSuchverzeichnis();
  return <OeffnenScreen {...props} suchverzeichnis={suchverzeichnis} />;
}
