// Gemeinsame Vorschlagsermittlung für Öffnen-Overlay, Öffnen-Hauptansicht und Öffnen-Vollbildoverlay.
import { useCallback, useMemo, useState } from 'react';
import type { SuchverzeichnisAnzeige } from '@/hooks/useSuchverzeichnis';
import { useEuDurchfuehrungsaktSuche } from '@/hooks/einstellungen/useEuDurchfuehrungsaktSuche';
import { ladeAnzeigezeitpunkte } from '@/lib/persistenz/nutzerdaten/zuletztAngezeigtSpeicher';
import { messeSync } from '@/lib/utils/perfMessung';
import type { GesetzDarstellung } from '@/lib/domain/gesetz/gesetzTypes';
import {
  berechneVorlaeufigeVorschlaege,
  vervollstaendigeVorschlaege,
  trefferSchluessel,
  type SucheTreffer,
  type Suchanfrage,
} from '@/lib/domain/app/oeffnen/oeffnen.index';
import { useImportindexSuchbestand } from './useImportindexSuchbestand';

interface OeffnenTrefferEingaben {
  suchtext: string;
  suchverzeichnis: SuchverzeichnisAnzeige;
  /** Gemeintes Gesetz bei reiner Normeingabe (aktiver Tab bzw. angezeigtes Gesetz). */
  aktivesGesetz: GesetzDarstellung | null;
  /** Darstellungs-ID des aktiven Elements beim Öffnen; spätere Werte bleiben unbeachtet (Artikelkontext). */
  aktivesElementId?: string | null;
}

export interface OeffnenTrefferZeile {
  treffer: SucheTreffer;
  /** Eindeutiger, über Eingabewechsel stabiler Zeilenschlüssel. */
  schluessel: string;
}

export interface OeffnenHinweise {
  /** Text, solange das Suchverzeichnis vorbereitet wird; sonst null. */
  vorbereitung: string | null;
  importindexWirdGeladen: boolean;
  importindexFehler: boolean;
  /** Nichtleere Eingabe ohne Treffer, nach Lesen und Vorbereitung des Verzeichnisses sowie erfolgreicher Indexprüfung. */
  keinTreffer: boolean;
}

export function useOeffnenTreffer({
  suchtext,
  suchverzeichnis,
  aktivesGesetz,
  aktivesElementId: anfaenglichesAktivesElementId,
}: OeffnenTrefferEingaben): {
  anfrage: Suchanfrage;
  zeilen: OeffnenTrefferZeile[];
  hinweise: OeffnenHinweise;
  waehlbar: (treffer: SucheTreffer) => boolean;
} {
  const { eintraege, gelesen, wirdVorbereitet, vorbereitungsText } = suchverzeichnis;
  // Der Artikelkontext gilt vom Öffnen bis zum Schließen der Ansicht.
  const [aktivesElementId] = useState(anfaenglichesAktivesElementId);
  const [anzeigezeitpunkte] = useState(ladeAnzeigezeitpunkte);
  const { euDurchfuehrungsaktSuche } = useEuDurchfuehrungsaktSuche();
  // Indexbedarf je Anfrage einmal ermitteln. Installierte Vorschläge werden nur bei Bedarf berechnet.
  const vorlaeufig = useMemo(
    () =>
      berechneVorlaeufigeVorschlaege(
        suchtext,
        eintraege,
        aktivesGesetz,
        anzeigezeitpunkte,
        aktivesElementId,
      ),
    [suchtext, eintraege, aktivesGesetz, anzeigezeitpunkte, aktivesElementId],
  );
  // Vor dem ersten Lesen ist der installierte Bestand unbekannt, nicht leer.
  const importindex = useImportindexSuchbestand(gelesen && vorlaeufig.brauchtImportindex);
  const zeilen = useMemo(() => {
    const treffer = messeSync(
      'Öffnen: Trefferberechnung',
      () => vervollstaendigeVorschlaege(vorlaeufig, importindex.bestand, euDurchfuehrungsaktSuche),
      (ergebnis) => `${ergebnis.length} Treffer`,
    );
    // Zeilenschlüssel müssen eindeutig sein, sonst bleiben beim Tippen verwaiste Zeilen stehen.
    const schluessel = trefferSchluessel(treffer);
    return treffer.map((t, i) => ({ treffer: t, schluessel: schluessel[i] ?? String(i) }));
  }, [vorlaeufig, importindex.bestand, euDurchfuehrungsaktSuche]);

  const { wartet, fehler, istAktuell } = importindex;
  // Ein entwerteter Index kann auch Priorität und Normziel installierter Treffer ändern.
  const waehlbar = useCallback(
    () => !wartet && (!vorlaeufig.brauchtImportindex || istAktuell()),
    [wartet, vorlaeufig.brauchtImportindex, istAktuell],
  );

  return {
    anfrage: vorlaeufig.anfrage,
    zeilen,
    hinweise: {
      vorbereitung: wirdVorbereitet ? vorbereitungsText : null,
      importindexWirdGeladen: wartet,
      importindexFehler: fehler,
      keinTreffer:
        gelesen &&
        zeilen.length === 0 &&
        suchtext.trim() !== '' &&
        !wartet &&
        !fehler &&
        !wirdVorbereitet,
    },
    waehlbar,
  };
}
