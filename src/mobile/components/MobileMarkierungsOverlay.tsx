// Wählt die Markierungshülle für die Formularanfrage der aktuellen Ebene.
import { MobileKommentarOverlay } from './MobileKommentarOverlay';
import { MobileVerweisOverlay } from './MobileVerweisOverlay';
import { useMemo } from 'react';
import {
  erzeugeAktionsMeldungsWeiterleitung,
  istDateibefund,
  type AktionsMeldung,
} from '@/lib/domain/app/aktionsMeldung';
import { gesetzBefundAlsMeldung } from '@/lib/persistenz/gesetz/gesetz.index';
import type { GesetzLader } from '@/lib/gesetz-laden/gesetz-laden.index';
import type { Markierungsaktionen } from '@/hooks/markierungen/aktionskern/aktionskern.index';
import type { MobileMarkierungsformularanfrage } from '@/mobile/useMobileMarkierungsanfrage';

function gesetzFuerFormular(ladeGesetz: GesetzLader): GesetzLader {
  return async (referenz, empfangen, optionen) => {
    if (!empfangen) return ladeGesetz(referenz, undefined, optionen);
    // Nur die vom Fensterbestand veröffentlichten Gesetz-Dateibefunde entfallen.
    // Begleitbefunde, etwa zur Titeldatei, bleiben beim Formularvorgang.
    const dateibefunde: AktionsMeldung[] = [];
    let bestandsbefunde: ReturnType<typeof gesetzBefundAlsMeldung>[] | undefined;
    function weiterleiten(meldung: AktionsMeldung) {
      if (istDateibefund(meldung) && !bestandsbefunde) {
        dateibefunde.push(meldung);
        return;
      }
      if (
        !bestandsbefunde?.some(
          (befund) =>
            befund.grund === meldung.grund &&
            befund.betroffen === meldung.betroffen &&
            befund.detail === meldung.detail &&
            befund.sicherung === meldung.sicherung,
        )
      )
        empfangen?.(meldung);
    }
    try {
      const ergebnis = await ladeGesetz(
        referenz,
        erzeugeAktionsMeldungsWeiterleitung(empfangen, weiterleiten),
        optionen,
      );
      bestandsbefunde = ergebnis.befunde
        .filter((befund) => befund.status !== 'reparierbar')
        .map(gesetzBefundAlsMeldung);
      return ergebnis;
    } finally {
      bestandsbefunde ??= [];
      dateibefunde.forEach(weiterleiten);
    }
  };
}

export function MobileMarkierungsOverlay({
  art,
  lexLataTastatur,
  formular,
  ladeGesetz,
  uebernimmBestaetigteAktion,
  onKonfliktNachfehler,
}: {
  art: 'kommentar' | 'verweis';
  lexLataTastatur: boolean;
  formular: MobileMarkierungsformularanfrage | undefined;
  ladeGesetz: GesetzLader | undefined;
  uebernimmBestaetigteAktion: Markierungsaktionen['uebernimmBestaetigteAktion'];
  onKonfliktNachfehler?: () => void;
}) {
  const ladeFuerFormular = useMemo(
    () => (ladeGesetz ? gesetzFuerFormular(ladeGesetz) : undefined),
    [ladeGesetz],
  );
  if (!formular || !ladeFuerFormular || art !== formular.art) return <></>;
  if (formular.art === 'kommentar')
    return (
      <MobileKommentarOverlay
        anfrage={formular.anfrage}
        lexLataTastatur={lexLataTastatur}
        ladeGesetz={ladeFuerFormular}
        uebernimmBestaetigteAktion={uebernimmBestaetigteAktion}
      />
    );
  return (
    <MobileVerweisOverlay
      anfrage={formular.anfrage}
      onKonfliktNachfehler={formular.ausKonfliktverwaltung ? onKonfliktNachfehler : undefined}
      lexLataTastatur={lexLataTastatur}
      ladeGesetz={ladeFuerFormular}
      uebernimmBestaetigteAktion={uebernimmBestaetigteAktion}
    />
  );
}
