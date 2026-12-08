// Bereitet die Konfliktaktionen für Seitenleiste und Teiloverlays auf.
import type { KonfliktDetailErgebnis } from '@/lib/markierungen/markierungskonflikte/markierungskonflikte.index';
import type { GesetzLader } from '@/lib/gesetz-laden/gesetz-laden.index';
import { KonfliktbestandMeldungen } from './Konfliktlisteninhalt';
import { Konfliktseitenleiste } from './Konfliktseitenleiste';
import type { VerweisBearbeiten } from './KonfliktseitenleisteAuswahl';
import type { KonfliktzielOeffnen } from './useKonfliktnavigation';
import type { useKonfliktansicht } from './useKonfliktansicht';

type AktionsinhaltProps = {
  ansicht: ReturnType<typeof useKonfliktansicht>;
  offen: boolean;
  ladeGesetz: GesetzLader | undefined;
  darfAktionStarten: () => boolean;
  verweisBearbeiten: VerweisBearbeiten;
} & (
  | {
      bereich: 'seitenleiste';
      onKonfliktDetail: (detail: KonfliktDetailErgebnis | null) => void;
    }
  | {
      bereich: 'auswahl' | 'alle';
      registriereAktionslauf: (lauf: Promise<unknown>) => void;
      konfliktzielOeffnen: KonfliktzielOeffnen;
    }
);

export function Konfliktaktioneninhalt(props: AktionsinhaltProps) {
  const { ansicht, bereich, offen, ladeGesetz, darfAktionStarten, verweisBearbeiten } = props;
  const seitenleiste = props.bereich === 'seitenleiste';
  const pruefungAusstehend = ansicht.anzeige?.pruefstatus === 'ausstehend';
  return (
    <>
      {!seitenleiste && <KonfliktbestandMeldungen ansicht={ansicht} />}
      <Konfliktseitenleiste
        ladeGesetz={ladeGesetz}
        auswahl={seitenleiste || (offen && bereich === 'auswahl') ? ansicht.ausgewaehlt : null}
        auswahlvorgang={ansicht.auswahlvorgang}
        gesetze={ansicht.gesetze ?? []}
        verknuepfungsMoeglichkeit={
          ansicht.anzeige?.verknuepfungsMoeglichkeit ?? { moeglich: false, fehler: null }
        }
        wirdGeladen={
          ansicht.wirdGeladen ||
          (seitenleiste ? pruefungAusstehend || !offen : !ansicht.anzeige && !ansicht.ladeFehler)
        }
        aktionsAbschlussOffen={
          ansicht.aktionsAbschlussOffen ||
          (!seitenleiste && (ansicht.pruefstatus === 'ausstehend' || ansicht.ladeFehler))
        }
        darfAktionStarten={darfAktionStarten}
        registriereAbschluss={ansicht.registriereAbschluss}
        onErfolgreicherImport={ansicht.onErfolgreicherImport}
        onAlleGeprueft={ansicht.onAlleGeprueft}
        onAktionsNachfehler={ansicht.onAktionsNachfehler}
        onKonfliktDetail={seitenleiste ? props.onKonfliktDetail : undefined}
        verweisBearbeiten={verweisBearbeiten}
        mobil={
          seitenleiste
            ? undefined
            : {
                bereich: props.bereich,
                registriereAktionslauf: props.registriereAktionslauf,
                konfliktzielOeffnen: props.konfliktzielOeffnen,
                detailZurRueckkehr: ansicht.detailZurRueckkehr,
              }
        }
      />
    </>
  );
}
