// Volltext-Ergebnisinhalt der mobilen Suchansicht: Mobile-Adapter der gemeinsamen
// VolltextErgebnisliste (Scroll, Touch, Hardwaretastatur, Zielaktionen); Suchkopf und Tastatur stellt der
// Suchrahmen (MobileSuchrahmen).
import { useLayoutEffect, useRef, type ReactElement } from 'react';
import { VolltextErgebnisliste } from '@/components/volltextsuch-bausteine/volltextsuch-bausteine.index';
import {
  useVolltextsuche,
  type VolltextSuchstand,
  type Volltexttreffer,
} from '@/hooks/volltextsuch-steuerung/volltextsuch-steuerung.index';
import type { Suchverzeichniseintrag } from '@/lib/domain/app/oeffnen/oeffnen.index';
import type { GesetzDarstellung } from '@/lib/domain/gesetz/gesetzTypes';
import { SuchrahmenTrefferliste } from '@/mobile/components/MobileSuchtrefferListe';
import { useMobileTrefferlistenBedienung } from '@/mobile/components/useMobileTrefferlistenBedienung';
import type { Suchrahmen } from '@/mobile/overlay/MobileSuchrahmen';
import { erkenneMobileVolltextsuchbedienung } from '@/mobile/tastenkuerzel/mobileTastenkuerzel';

/** Volltext-Ergebnisinhalt der Suchansicht; Suchtext und Suchbereich führt die Suchsitzung. */
export function MobileVolltextsuche({
  rahmen,
  aktivesGesetz,
  sucheingabe,
  alleGesetze,
  suchstand,
  suchverzeichniseintraege,
  onTrefferGewaehlt,
  onZumOeffnen,
}: {
  /** Eingabefeld, Ebenenaktivität und Tastatur des Suchrahmens. */
  rahmen: Suchrahmen;
  aktivesGesetz?: GesetzDarstellung;
  sucheingabe: { suchtext: string; setSuchtext: (text: string) => void };
  /** Wirksamer Suchbereich der Suchsitzung. */
  alleGesetze: boolean;
  suchstand: VolltextSuchstand;
  suchverzeichniseintraege?: readonly Suchverzeichniseintrag[];
  onTrefferGewaehlt: (treffer: Volltexttreffer) => void;
  onZumOeffnen?: () => void;
}) {
  const { inputRef, aktiv } = rahmen;
  const suche = useVolltextsuche(
    alleGesetze || !aktivesGesetz ? { suchstand } : { gesetz: aktivesGesetz },
    {
      sucheingabe,
      wechselangebot:
        aktiv && onZumOeffnen ? { suchverzeichnis: suchverzeichniseintraege } : undefined,
    },
  );
  const { zeilen, markierterIndex, markiereZeile, aktiviereZeile } = suche;
  const viewportRef = useRef<HTMLDivElement>(null);

  useMobileTrefferlistenBedienung({
    aktiv,
    inputRef,
    viewportRef,
    trefferzahl: zeilen.length,
    markierterIndex,
    erkenneAktion: erkenneMobileVolltextsuchbedienung,
    markiere: markiereZeile,
    oeffne: oeffneZeile,
  });
  useLayoutEffect(() => {
    rahmen.fertig.current = () => oeffneZeile(markierterIndex);
  });

  function oeffneZeile(index: number) {
    if (!aktiv) return;
    aktiviereZeile(index, { zumOeffnen: onZumOeffnen, treffer: onTrefferGewaehlt });
  }

  return (
    <VolltextErgebnisliste
      suche={suche}
      onZeileGewaehlt={oeffneZeile}
      istOeffnenTaste={(e) => erkenneMobileVolltextsuchbedienung(e) === 'oeffnen'}
      scrollbereich={(inhalt: ReactElement | null) => (
        <SuchrahmenTrefferliste rahmen={rahmen} viewportRef={viewportRef}>
          {inhalt}
        </SuchrahmenTrefferliste>
      )}
    />
  );
}
