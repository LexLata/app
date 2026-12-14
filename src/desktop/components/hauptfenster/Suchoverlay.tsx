// Suchoverlay.tsx
// Desktop-Einbettung der Suchansicht: ein stabiler Overlay-Rahmen für Norm öffnen und beide
// Volltext-Suchbereiche. Hält zudem den fensterlokalen Volltextsuchindex über Suchsitzungen.
import { useCallback, useLayoutEffect, useRef, type ComponentProps } from 'react';
import {
  OverlayRahmen,
  OVERLAY_BREITE_GROSS,
} from '@/components/overlay-rahmen/overlay-rahmen.index';
import { Suchansicht } from '@/components/suchansicht/suchansicht.index';
import {
  useAuftragsentwertung,
  type Suchbereich,
  type Suchziel,
} from '@/hooks/suchsteuerung/suchsteuerung.index';
import { NormmodusErgebnisse } from '@/desktop/components/hauptfenster/normmodus/normmodus.index';
import { VolltextErgebnisse } from '@/desktop/components/hauptfenster/volltextsuche/volltextsuche.index';
import { useVolltextSuchtext } from '@/hooks/volltextsuch-steuerung/volltextsuch-steuerung.index';
import type { SuchverzeichnisAnzeige } from '@/hooks/useSuchverzeichnis';
import type { SuchOverlayVorbelegung } from '@/lib/domain/app/appTypes';
import type { GesetzDarstellung, Gesetzesreferenz } from '@/lib/domain/gesetz/gesetzTypes';
import type { GesetzLader } from '@/lib/gesetz-laden/gesetz-laden.index';

type NormmodusProps = ComponentProps<typeof NormmodusErgebnisse>;

interface SuchoverlayProps {
  /** Wirksames Suchziel der Suchsitzung; null = keine Suchsitzung. */
  suchziel: Suchziel | null;
  sucheingabe: { suchtext: string; setSuchtext: (text: string) => void };
  vorbelegung: SuchOverlayVorbelegung;
  /** Kennung des gültigen Suchauftrags; ein Wechsel entwertet laufende Zielöffnungen. */
  suchauftrag?: number;
  suchverzeichnis: SuchverzeichnisAnzeige & { wirdAktualisiert: boolean };
  ladeGesetz: GesetzLader;
  aktivesGesetz?: GesetzDarstellung;
  /** Artikelkontext für Norm öffnen; nur bei Vorbelegung ohne kontextfreie Fehlermeldung. */
  normmodusKontext: { gesetz: GesetzDarstellung | null; aktivesElementId?: string | null };
  ausgangsTabId?: string;
  minimalistischerModus: boolean;
  /** Einführung läuft: Moduswechsel gesperrt, Schließen ggf. ebenfalls. */
  einfuehrung?: { schliessenGesperrt: boolean };
  gesetzeskurzbefehle: NormmodusProps['gesetzeskurzbefehle'];
  onSuchmodusWechseln: (ziel: Suchziel) => void;
  /** Spiegelt die Wechselsperre an die Suchsteuerung (Menü, Tastenkürzel). */
  onSuchwechselSperren?: (gesperrt: boolean) => void;
  onSchliessen: () => void;
  onKeineVerbindung?: (keineVerbindung: boolean) => void;
  onInstalliertOeffnen: NormmodusProps['onInstalliertOeffnen'];
  onImportangebotOeffnen: NormmodusProps['onImportangebotOeffnen'];
  onNormNavigieren: (
    gesetzesreferenz: Gesetzesreferenz,
    normXmlId: string,
    bereich: Suchbereich,
    onErfolg: () => void,
  ) => () => void;
}

/** Eine neue Vorbelegung startet Norm öffnen frisch (eigener Schlüssel). */
function vorbelegungsangaben(vorbelegung: SuchOverlayVorbelegung) {
  if (typeof vorbelegung === 'string') {
    return { schluessel: 'normal', suchtext: vorbelegung, meldung: undefined };
  }
  return {
    schluessel: `${vorbelegung.suchtext}:${vorbelegung.meldung}`,
    suchtext: vorbelegung.suchtext,
    meldung: vorbelegung.meldung,
  };
}

export function Suchoverlay({
  suchziel,
  sucheingabe,
  vorbelegung,
  suchauftrag,
  suchverzeichnis,
  ladeGesetz,
  aktivesGesetz,
  normmodusKontext,
  ausgangsTabId,
  minimalistischerModus,
  einfuehrung,
  gesetzeskurzbefehle,
  onSuchmodusWechseln,
  onSuchwechselSperren,
  onSchliessen,
  onKeineVerbindung,
  onInstalliertOeffnen,
  onImportangebotOeffnen,
  onNormNavigieren,
}: SuchoverlayProps) {
  // Der Index bleibt über Moduswechsel und Suchsitzungen erhalten; Aufbau erst bei „alle Gesetze“.
  const suchstand = useVolltextSuchtext(
    suchverzeichnis.eintraege,
    suchverzeichnis.wirdVorbereitet,
    ladeGesetz,
    suchziel?.modus === 'volltextmodus' && suchziel.bereich === 'alleGesetze',
    suchverzeichnis.wirdAktualisiert,
  );
  const inputRef = useRef<HTMLInputElement>(null);
  // Moduswechsel und neuer Auftrag (gemeinsame Suchsteuerung), Tabwechsel und Schließen
  // entwerten eine laufende Zielöffnung.
  const zielAbbruch = useRef<(() => void) | undefined>(undefined);
  const brichZieloeffnungAb = useCallback(() => {
    zielAbbruch.current?.();
    zielAbbruch.current = undefined;
  }, []);
  useAuftragsentwertung(suchauftrag, brichZieloeffnungAb);
  useLayoutEffect(() => brichZieloeffnungAb, [ausgangsTabId, brichZieloeffnungAb]);

  const schliessen = useCallback(() => {
    brichZieloeffnungAb();
    onKeineVerbindung?.(false);
    onSchliessen();
  }, [brichZieloeffnungAb, onKeineVerbindung, onSchliessen]);

  if (!suchziel) return null;
  const volltextBereich = suchziel.modus === 'volltextmodus' ? suchziel.bereich : undefined;
  const normmodusAktiv = !volltextBereich;

  function navigieren(referenz: Gesetzesreferenz, xmlId: string) {
    if (!volltextBereich) return;
    zielAbbruch.current?.();
    zielAbbruch.current = onNormNavigieren(referenz, xmlId, volltextBereich, onSchliessen);
  }

  const volltextAktivesGesetz = volltextBereich === 'aktivesGesetz' ? aktivesGesetz : undefined;
  // Ohne Moduswahl (minimalistischer Modus, Einführung in der Volltextsuche) bieten auch die
  // Ergebnisinhalte keinen Wechsel an.
  const mitModuswahl = !minimalistischerModus && !(einfuehrung && !normmodusAktiv);
  const vorbelegt = vorbelegungsangaben(vorbelegung);

  return (
    <OverlayRahmen
      onSchliessen={schliessen}
      breite={OVERLAY_BREITE_GROSS}
      variante="suche"
      kannSchliessen={!(normmodusAktiv && einfuehrung?.schliessenGesperrt)}
    >
      <Suchansicht
        inputRef={inputRef}
        suchtext={sucheingabe.suchtext}
        onSuchtextAendern={sucheingabe.setSuchtext}
        suchziel={suchziel}
        dataEinfuehrungZiel={normmodusAktiv ? 'oeffnen-eingabe' : undefined}
        moduswahl={
          mitModuswahl
            ? { kurztitel: aktivesGesetz?.kurztitel, wechseln: onSuchmodusWechseln }
            : undefined
        }
        wechselGesperrt={!!einfuehrung}
        onWechselsperre={onSuchwechselSperren}
        normmodusInhalt={({ zumVolltext, onImportLaeuft }) => (
          <NormmodusErgebnisse
            key={vorbelegt.schluessel}
            inputRef={inputRef}
            suchtext={sucheingabe.suchtext}
            suchverzeichnis={suchverzeichnis}
            gesetze={[]}
            aktivesGesetz={normmodusKontext.gesetz}
            aktivesElementId={normmodusKontext.aktivesElementId}
            initialInput={vorbelegt.suchtext}
            initialMeldung={vorbelegt.meldung}
            einfuehrungGesperrt={!!einfuehrung?.schliessenGesperrt}
            volltextWechselGesperrt={!!einfuehrung}
            onVolltextWechseln={zumVolltext}
            onImportLaeuft={onImportLaeuft}
            onKeineVerbindung={onKeineVerbindung}
            onSchliessen={schliessen}
            onInstalliertOeffnen={onInstalliertOeffnen}
            onImportangebotOeffnen={onImportangebotOeffnen}
            gesetzeskurzbefehle={gesetzeskurzbefehle}
          />
        )}
        volltextInhalt={({ zumNormmodus }) => (
          <VolltextErgebnisse
            // eslint-disable-next-line lexlata/textanzeige-verbindlich -- Keine Textanzeige: der Spread wählt nur die Datenquelle (Gesetz oder Suchstand); VolltextErgebnisse gibt Treffer über TextAnzeige aus.
            {...(volltextAktivesGesetz ? { gesetz: volltextAktivesGesetz } : { suchstand })}
            inputRef={inputRef}
            sucheingabe={sucheingabe}
            onNormNavigieren={navigieren}
            onZumOeffnen={zumNormmodus}
            suchverzeichniseintraege={suchverzeichnis.eintraege}
          />
        )}
      />
    </OverlayRahmen>
  );
}
