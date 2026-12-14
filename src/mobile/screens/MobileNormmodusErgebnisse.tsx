// MobileNormmodusErgebnisse.tsx
//
// Normmodus-Ergebnisinhalt der mobilen Suchansicht (Gegenstück zu NormmodusErgebnisse.tsx):
// Mobile-Adapter der gemeinsamen Trefferauswahl (useNormmodusAuswahl) und Ergebnisliste
// (NormmodusErgebnisliste) für Scroll, Touch, Hardwaretastatur und Zielaktionen.
// Suchkopf und Tastatur stellt der Suchrahmen (MobileSuchrahmen).
import { useOverlayScrollposition } from '@/mobile/overlay/useOverlayScrollposition';
import type { useSuchverzeichnis } from '@/hooks/useSuchverzeichnis';
import { useLayoutEffect, type ReactElement } from 'react';
import type { GesetzDarstellung, Gesetzesreferenz } from '@/lib/domain/gesetz/gesetzTypes';
import type { VerlaufEintrag } from '@/lib/domain/app/appTypes';
import { istGleichesGesetz } from '@/lib/domain/gesetz/gesetzesreferenz';
import { NormmodusErgebnisliste } from '@/components/oeffnen-bausteine/oeffnen-bausteine.index';
import { useNormmodusAuswahl } from '@/hooks/oeffnen-treffer/oeffnen-treffer.index';
import type {
  AbschlussMelden,
  Suchimport,
} from '@/hooks/oeffnungssteuerung/oeffnungssteuerung.index';
import type { SucheTreffer, Suchanfrage } from '@/lib/domain/app/oeffnen/oeffnen.index';
import { SuchrahmenTrefferliste } from '@/mobile/components/MobileSuchtrefferListe';
import { useMobileTrefferlistenBedienung } from '@/mobile/components/useMobileTrefferlistenBedienung';
import type { Suchrahmen } from '@/mobile/overlay/MobileSuchrahmen';
import { erkenneMobileOeffnenBedienung } from '@/mobile/tastenkuerzel/mobileTastenkuerzel';

interface MobileNormmodusErgebnisseProps {
  suchverzeichnis: ReturnType<typeof useSuchverzeichnis>;
  onVolltextWechseln?: () => void;
  /** Meldet, ob ein Import läuft; währenddessen ist der Moduswechsel gesperrt. */
  onImportLaeuft?: (laeuft: boolean) => void;
  /** Eingabefeld, Ebenenaktivität und Tastatur des Suchrahmens. */
  rahmen: Suchrahmen;
  suchtext: string;
  /** Meldung zur Vorbelegung (Öffnen-Link ohne Treffer oder mit Fehler) bis zur ersten Änderung. */
  meldung?: string;
  /** Suche ohne Bezug zum angezeigten Gesetz (Öffnen-Link); bleibt bei Rückkehr erhalten. */
  ohneAktivesGesetz?: true;
  /** Zuletzt angezeigtes Gesetz (falls vorhanden) – nur für die Priorisierung
   *  reiner Zahlen-Suchen ("433" sucht zuerst dort), analog zu aktivesGesetz
   *  im Desktop-Overlay. */
  zuletztGezeigtesGesetz: GesetzDarstellung | null;
  /** Aktives Element der Hauptansicht beim Öffnen; gibt den Artikelkontext vor, wenn es im
   *  zuletzt gezeigten Gesetz liegt. */
  aktivesElement?: VerlaufEintrag;
  /** Übergibt einen gewählten installierten Treffer und die Anfrage. */
  onTrefferGewaehlt: (treffer: SucheTreffer, anfrage: Suchanfrage) => void;
  /** Startet die Öffnung eines Importangebots; die Rückmeldungen steuern die Trefferzeile. */
  onImportangebotOeffnen: (
    referenz: Gesetzesreferenz,
    suchimport: Suchimport & { melden: AbschlussMelden },
  ) => void;
}

export function MobileNormmodusErgebnisse({
  rahmen,
  suchtext,
  meldung,
  ohneAktivesGesetz,
  zuletztGezeigtesGesetz,
  aktivesElement,
  onTrefferGewaehlt,
  onVolltextWechseln,
  onImportLaeuft,
  onImportangebotOeffnen,
  suchverzeichnis,
}: MobileNormmodusErgebnisseProps) {
  const { inputRef, aktiv, tastaturAusblenden, fertig: fertigRef } = rahmen;

  // Der Artikelkontext gilt vom Öffnen bis zum Schließen.
  const imGesetz =
    aktivesElement &&
    zuletztGezeigtesGesetz &&
    istGleichesGesetz(aktivesElement.gesetzesreferenz, zuletztGezeigtesGesetz);
  const auswahl = useNormmodusAuswahl({
    suchtext,
    suchverzeichnis,
    aktivesGesetz: zuletztGezeigtesGesetz,
    aktivesElementId: imGesetz
      ? zuletztGezeigtesGesetz.elemente.find((e) => e.data.xmlId === aktivesElement.xmlId)?.data.id
      : undefined,
    inputRef,
    startMeldung: meldung,
    onVolltextWechseln,
    wechselGesperrt: !aktiv,
    onImportLaeuft,
    onInstalliert: onTrefferGewaehlt,
    onImportangebot: (referenz, suchimport) => onImportangebotOeffnen(referenz, suchimport),
  });
  const { zeilen, hinweise, startMeldung, wechselangebot, aktiviere, markierterIndex } = auswahl;
  const viewportRef = useOverlayScrollposition(
    suchverzeichnis.gelesen && !hinweise.importindexWirdGeladen,
    { suchtext, meldung: startMeldung, ohneAktivesGesetz },
  );

  function oeffneZeile(index: number) {
    if (!aktiv) return;
    aktiviere(Math.max(0, index));
    tastaturAusblenden();
  }

  // Bei ausgeblendeter Bildschirmtastatur bleiben die Hardware-Kürzel verfügbar.
  useMobileTrefferlistenBedienung({
    aktiv,
    inputRef,
    viewportRef,
    trefferzahl: wechselangebot ? 1 : zeilen.length,
    markierterIndex,
    erkenneAktion: erkenneMobileOeffnenBedienung,
    markiere: auswahl.markiere,
    oeffne: oeffneZeile,
  });
  useLayoutEffect(() => {
    fertigRef.current = () => oeffneZeile(markierterIndex);
  });

  return (
    <NormmodusErgebnisliste
      auswahl={auswahl}
      suchtext={suchtext}
      onZeileGewaehlt={(idx) => {
        if (aktiv) aktiviere(idx);
      }}
      scrollbereich={(inhalt: ReactElement | null) => (
        <SuchrahmenTrefferliste rahmen={rahmen} viewportRef={viewportRef}>
          {inhalt}
        </SuchrahmenTrefferliste>
      )}
    />
  );
}
