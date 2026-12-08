// Mobile Vollbildhülle des gemeinsamen Verweisformulars.
import { useCallback, useRef, type ReactElement } from 'react';
import {
  ergaenzeMarkierungsHinweise,
  useVerweisformular,
  VerweisFormularInhalt,
} from '@/components/markierungsformulare/markierungsformulare.index';
import { useMehrzeiligeLexLataTastatur } from '@/mobile/useMehrzeiligeLexLataTastatur';
import { LexLataTastatur } from './tastatur/LexLataTastatur';
import { useMarkierungsOverlaySchliessen } from './useMarkierungsOverlaySchliessen';
import { useAbstandRollen } from '@/hooks/stil/useAbstandRollen';
import { zeigeMeldungenNachZustaendigkeit } from '@/lib/banner/banner.index';
import type { GesetzLader } from '@/lib/gesetz-laden/gesetz-laden.index';
import type { Markierungsaktionen } from '@/hooks/markierungen/aktionskern/aktionskern.index';
import {
  speichereVerweismarkierung,
  type VerweismarkierungAnfrage,
} from '@/lib/markierungen/hilfsfenster-aktionen/hilfsfenster-aktionen.index';
import type { AktionsMeldung } from '@/lib/domain/app/aktionsMeldung';
import { MobileOverlayRahmen } from '@/mobile/overlay/MobileOverlayRahmen';
import { useOverlayEbene } from '@/mobile/overlay/stapel/overlayEbene';

export function MobileVerweisOverlay({
  anfrage,
  lexLataTastatur,
  ladeGesetz,
  uebernimmBestaetigteAktion,
  onKonfliktNachfehler,
}: {
  anfrage: VerweismarkierungAnfrage;
  ladeGesetz: GesetzLader;
  lexLataTastatur: boolean;
  uebernimmBestaetigteAktion: Markierungsaktionen['uebernimmBestaetigteAktion'];
  onKonfliktNachfehler?: () => void;
}) {
  const { ebene, aktiv } = useOverlayEbene();
  const abstand = useAbstandRollen();
  const schliessvorgangRef = useRef(false);
  const hinweiseAnzeigen = useCallback(
    (meldungen: AktionsMeldung[], ersterSatz: string, abgeschlossen: boolean) => {
      if (meldungen.some((meldung) => meldung.anlass === 'pruefabschluss'))
        onKonfliktNachfehler?.();
      zeigeMeldungenNachZustaendigkeit(
        ergaenzeMarkierungsHinweise(meldungen, ersterSatz, abgeschlossen, 'mobile'),
      );
      return Promise.resolve();
    },
    [onKonfliktNachfehler],
  );
  const formular = useVerweisformular({
    mitKonfliktfenster: false,
    anfrage,
    ladeGesetz,
    istSchliessvorgangAktiv: () => schliessvorgangRef.current,
    schliessen: () => ebene?.steuerung.schliesseOberste(ebene.id) ?? Promise.resolve(false),
    speichernMitHistorie: (kontext, ...argumente) =>
      speichereVerweismarkierung({ ...kontext, uebernimmBestaetigteAktion }, ...argumente),
    hinweiseAnzeigen,
  });
  const { entscheideSchliessen, schliessvorgangAktiv } = useMarkierungsOverlaySchliessen(
    {
      ...formular,
      speichernBeimSchliessen: () => formular.speichern(false, true),
    },
    schliessvorgangRef,
  );

  const inhalt = formular.formularinhalt(schliessvorgangAktiv);
  const tastatur = useMehrzeiligeLexLataTastatur({
    aktiv: aktiv && lexLataTastatur,
    textareaRef: inhalt.verweistextRef,
    onWertAendern: inhalt.onVerweistextChange,
  });
  return (
    <VerweisFormularInhalt
      kontext={anfrage}
      aktiv={aktiv}
      inhalt={inhalt}
      eingabeBedienung={tastatur.eingabeProps}
      mobil
      rahmen={(kopfAktionen: ReactElement | undefined, formularInhalt: ReactElement) => (
        <MobileOverlayRahmen
          titel="Verweis"
          kopfAktionen={kopfAktionen}
          bildschirmtastatur={
            tastatur.sichtbar ? (
              <LexLataTastatur
                onTaste={tastatur.bearbeite}
                onLoeschen={() => tastatur.bearbeite(null)}
                onFertig={() => tastatur.beiFertig(inhalt.onEnter)}
              />
            ) : undefined
          }
          entscheideSchliessen={entscheideSchliessen}
        >
          <div
            style={{
              display: 'flex',
              flexDirection: 'column',
              gap: abstand.gross,
              padding: abstand.standard,
              paddingBottom: tastatur.sichtbar
                ? abstand.standard
                : `calc(${abstand.standard}px + env(safe-area-inset-bottom, 0px))`,
            }}
          >
            {formularInhalt}
          </div>
        </MobileOverlayRahmen>
      )}
    />
  );
}
