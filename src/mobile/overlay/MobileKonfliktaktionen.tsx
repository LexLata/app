// Hält das mobile Teiloverlay während einer gemeinsamen Konfliktaktion offen.
import { useCallback, useEffect, useRef, useState, type ComponentProps } from 'react';
import {
  Konfliktaktioneninhalt,
  type useKonfliktansicht,
} from '@/components/markierungskonfliktansicht/markierungskonfliktansicht.index';
import { bereiteVerweisBearbeitungVor } from '@/hooks/markierungen/bearbeitungsanfrage/bearbeitungsanfrage.index';
import type { GesetzLader } from '@/lib/gesetz-laden/gesetz-laden.index';
import type { VerweismarkierungAnfrage } from '@/lib/markierungen/hilfsfenster-aktionen/hilfsfenster-aktionen.index';
import type { useZielnavigation } from '@/mobile/zielnavigation/useZielnavigation';
import { MobileOverlayRahmen } from './MobileOverlayRahmen';
import type { OVERLAY_DARSTELLUNG } from './mobileOverlayArten';
import type { OverlaySteuerung } from './stapel/useOverlaySteuerung';

type MobileOverlayArt = keyof typeof OVERLAY_DARSTELLUNG;

export function MobileKonfliktaktionen({
  titel,
  id,
  bereich,
  ansicht,
  overlays,
  ladeGesetz,
  oeffneKonfliktverweis,
  oeffneZiel,
  erfasseRueckkehr,
}: {
  titel: string;
  id: number;
  bereich: 'auswahl' | 'alle';
  ansicht: ReturnType<typeof useKonfliktansicht>;
  overlays: OverlaySteuerung<MobileOverlayArt>;
  ladeGesetz: GesetzLader | undefined;
  oeffneKonfliktverweis: (anfrage: VerweismarkierungAnfrage) => boolean;
  oeffneZiel: ReturnType<typeof useZielnavigation>['oeffne'];
  erfasseRueckkehr: () => () => void;
}) {
  const [laeuft, setLaeuft] = useState(false);
  const laufRef = useRef<Promise<unknown> | null>(null);
  const entscheideSchliessen = useCallback(() => Promise.resolve(laufRef.current === null), []);
  const oben = overlays.stapel.at(-1)?.id === id;
  const hatAuswahl = ansicht.ausgewaehlt !== null;
  const { schliesseOberste } = overlays;
  useEffect(() => {
    if (oben && bereich === 'auswahl' && !hatAuswahl && !laeuft) void schliesseOberste(id);
  }, [oben, bereich, hatAuswahl, laeuft, schliesseOberste, id]);

  function registriereAktionslauf(lauf: Promise<unknown>) {
    laufRef.current = lauf;
    setLaeuft(true);
    function beendet() {
      if (laufRef.current !== lauf) return;
      laufRef.current = null;
      setLaeuft(false);
    }
    void lauf.then(beendet, beendet);
  }

  const verweisBearbeiten: Extract<
    ComponentProps<typeof Konfliktaktioneninhalt>,
    { bereich: 'auswahl' | 'alle' }
  >['verweisBearbeiten'] = async (...argumente) => {
    const anfrage = await bereiteVerweisBearbeitungVor(...argumente);
    if (anfrage && overlays.liesStapel().at(-1)?.id === id) oeffneKonfliktverweis(anfrage);
  };

  return (
    <MobileOverlayRahmen
      titel={titel}
      scrollVerlaeufe
      gesperrt={laeuft}
      entscheideSchliessen={entscheideSchliessen}
    >
      <Konfliktaktioneninhalt
        ansicht={ansicht}
        bereich={bereich}
        offen={overlays.istOffen(id)}
        ladeGesetz={ladeGesetz}
        darfAktionStarten={() => overlays.liesStapel().at(-1)?.id === id}
        registriereAktionslauf={registriereAktionslauf}
        verweisBearbeiten={verweisBearbeiten}
        konfliktzielOeffnen={(ziel, kontextGueltig, pruefeZiel) => {
          const generation = ansicht.liesBestandsGeneration();
          const gueltig = () => kontextGueltig() && generation === ansicht.liesBestandsGeneration();
          let uebernehmeRueckkehr = erfasseRueckkehr();
          oeffneZiel(ziel, {
            besitzer: id,
            ohneFortschrittsbanner: true,
            kontextGueltig: gueltig,
            pruefeZiel,
            wiederholungBeginnen: () => {
              if (!gueltig()) return false;
              uebernehmeRueckkehr = erfasseRueckkehr();
              return true;
            },
            beiBestaetigtemZielwechsel: () => uebernehmeRueckkehr(),
          });
        }}
      />
    </MobileOverlayRahmen>
  );
}
