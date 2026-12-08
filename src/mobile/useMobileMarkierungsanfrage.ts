// Öffnet Markierungsformulare mit Startdaten aus der aktuellen Gesetzesansicht.
import { useCallback, useLayoutEffect, useRef, useState } from 'react';
import {
  bereiteKommentarBearbeitungVor,
  bereiteVerweisBearbeitungVor,
  bereiteNeueMarkierungsAnfrageVor,
} from '@/hooks/markierungen/bearbeitungsanfrage/bearbeitungsanfrage.index';
import {
  erzeugeBannerMeldungsSammlung,
  zeigeMeldungenNachZustaendigkeit,
} from '@/lib/banner/banner.index';
import { istDateibefund } from '@/lib/domain/app/aktionsMeldung';
import type {
  KommentarAnfrage,
  VerweismarkierungAnfrage,
} from '@/lib/markierungen/hilfsfenster-aktionen/hilfsfenster-aktionen.index';
import type { GesetzLader } from '@/lib/gesetz-laden/gesetz-laden.index';
import type { GesetzDarstellung } from '@/lib/domain/gesetz/gesetzTypes';
import type { OverlaySteuerung } from '@/mobile/overlay/stapel/useOverlaySteuerung';
import type { GesetzestextansichtProps } from '@/components/gesetzestextansicht/gesetzestextansicht.index';

export type MobileMarkierungsformularanfrage =
  | { art: 'kommentar'; anfrage: KommentarAnfrage }
  | { art: 'verweis'; anfrage: VerweismarkierungAnfrage; ausKonfliktverwaltung?: true };

export function useMobileMarkierungsanfrage<A extends string>({
  aktivesGesetz,
  zielKennung,
  ladeGesetz,
  overlays,
  bedienbar,
}: {
  aktivesGesetz: GesetzDarstellung | undefined;
  zielKennung: number | undefined;
  ladeGesetz: GesetzLader | undefined;
  overlays: OverlaySteuerung<A | 'kommentar' | 'verweis'>;
  bedienbar: boolean;
}) {
  const [formulare, setFormulare] = useState<ReadonlyMap<number, MobileMarkierungsformularanfrage>>(
    () => new Map(),
  );
  const anfrageGeneration = useRef(0);
  const entwerteAnfrage = useCallback(() => {
    anfrageGeneration.current++;
  }, []);
  useLayoutEffect(
    () => entwerteAnfrage,
    [entwerteAnfrage, aktivesGesetz, zielKennung, overlays.stapel, bedienbar],
  );
  function oeffneVorbereiteteAnfrage(anfrage: MobileMarkierungsformularanfrage): boolean {
    const id = overlays.oeffneMitId(anfrage.art, (ausgeblendeteId) => {
      setFormulare((stand) => {
        const neu = new Map(stand);
        neu.delete(ausgeblendeteId);
        return neu;
      });
    });
    if (id === undefined) return false;
    setFormulare((stand) => new Map(stand).set(id, anfrage));
    return true;
  }
  async function oeffneFormular(
    vorbereiten: (istAktuell: () => boolean) => Promise<MobileMarkierungsformularanfrage | null>,
    auswahlAktuell: () => boolean = () => true,
  ) {
    if (!bedienbar) return;
    const generation = ++anfrageGeneration.current;
    const istAktuell = () => generation === anfrageGeneration.current && auswahlAktuell();
    try {
      const anfrage = await vorbereiten(istAktuell);
      if (!anfrage || !istAktuell()) return;
      if (oeffneVorbereiteteAnfrage(anfrage)) window.getSelection()?.removeAllRanges();
    } catch (fehler) {
      console.error('Markierungsanfrage konnte nicht vorbereitet werden:', fehler);
    }
  }

  function neueAnfrage(
    art: 'kommentar' | 'verweis',
  ): NonNullable<GesetzestextansichtProps['onMobilerKommentarAnfrage']> {
    return (auswahl, aktivesElementId, auswahlAktuell) => {
      if (!aktivesGesetz) return;
      void oeffneFormular(async (istAktuell) => {
        const anfrage = await bereiteNeueMarkierungsAnfrageVor(aktivesGesetz, auswahl, {
          aktivesElementId,
          istAktuell,
        });
        return anfrage ? { art, anfrage } : null;
      }, auswahlAktuell);
    };
  }

  function bearbeiten(
    art: 'kommentar' | 'verweis',
  ): NonNullable<GesetzestextansichtProps['onKommentarKlick']> {
    return (_xmlId, eintrag) => {
      if (!aktivesGesetz || !ladeGesetz) return;
      void oeffneFormular(async () => {
        const meldungen = erzeugeBannerMeldungsSammlung();
        try {
          if (art === 'verweis') {
            const anfrage = await bereiteVerweisBearbeitungVor(
              aktivesGesetz,
              ladeGesetz,
              eintrag,
              meldungen.meldungEmpfangen,
            );
            return anfrage ? { art, anfrage } : null;
          }
          const anfrage = await bereiteKommentarBearbeitungVor(
            aktivesGesetz,
            ladeGesetz,
            eintrag,
            meldungen.meldungEmpfangen,
            () => aktivesGesetz,
          );
          return anfrage ? { art, anfrage } : null;
        } finally {
          zeigeMeldungenNachZustaendigkeit(
            meldungen.abschliessen().filter((meldung) => !istDateibefund(meldung)),
          );
        }
      });
    };
  }

  return {
    oeffneKonfliktverweis: (anfrage: VerweismarkierungAnfrage) =>
      oeffneVorbereiteteAnfrage({ art: 'verweis', anfrage, ausKonfliktverwaltung: true }),
    formularFuer: (id: number) => formulare.get(id),
    kommentarAnlegen: neueAnfrage('kommentar'),
    kommentarBearbeiten: bearbeiten('kommentar'),
    verweisAnlegen: neueAnfrage('verweis'),
    verweisBearbeiten: bearbeiten('verweis'),
  };
}
