// useAktivesOverlay.ts
// Hält die Overlay-Auswahl für Fensteraktionen sofort lesbar. Die Overlay-Art 'suche' besteht,
// solange die Suchsitzung der gemeinsamen Suchsteuerung läuft; Suchmodus und Suchbereich stehen
// ausschließlich in dieser Sitzung.
import { useCallback, useRef, useState, type SetStateAction } from 'react';
import type { AktivesOverlay, SuchOverlayVorbelegung } from '@/lib/domain/app/appTypes';
import {
  suchzielFuerKuerzel,
  useSuchzustand,
  wirksamesSuchziel,
  type Suchziel,
} from '@/hooks/suchsteuerung/suchsteuerung.index';

type AnderesOverlay = Exclude<AktivesOverlay, 'suche'>;

export function useAktivesOverlay({
  initial = null,
  gesetzAktiv = false,
}: { initial?: AnderesOverlay | null; gesetzAktiv?: boolean } = {}) {
  const suche = useSuchzustand(gesetzAktiv);
  const { leseSitzung } = suche;

  const beimVerlassen = useRef<((overlay: AktivesOverlay) => void) | null>(null);
  const beimVerlassenAnmelden = useCallback((rueckruf: (overlay: AktivesOverlay) => void) => {
    beimVerlassen.current = rueckruf;
    return () => {
      beimVerlassen.current = null;
    };
  }, []);
  // Laufender Import oder Einführung in der Suchansicht; gesperrte Wechsel ändern nichts.
  const suchwechselGesperrt = useRef(false);
  const setSuchwechselGesperrt = useCallback((gesperrt: boolean) => {
    suchwechselGesperrt.current = gesperrt;
  }, []);
  const anderes = useRef<AnderesOverlay | null>(initial);
  const [anderesOverlay, rendereAnderes] = useState(initial);

  const leseAktivesOverlay = useCallback((): AktivesOverlay | null => {
    return leseSitzung() ? 'suche' : anderes.current;
  }, [leseSitzung]);

  /** Meldet nur das Verlassen des äußeren Overlays; Moduswechsel der Suche zählen nicht. */
  const verlassen = useCallback((vorher: AktivesOverlay | null) => {
    if (vorher) beimVerlassen.current?.(vorher);
  }, []);
  const setzeAnderes = useCallback((ziel: AnderesOverlay | null) => {
    anderes.current = ziel;
    rendereAnderes(ziel);
  }, []);

  const { aufrufen, vorbelegen, beenden } = suche;
  const setAktivesOverlay = useCallback(
    (aktion: SetStateAction<AktivesOverlay | null>) => {
      const vorher = leseAktivesOverlay();
      const ziel = typeof aktion === 'function' ? aktion(vorher) : aktion;
      if (ziel === vorher) return;
      // Ohne laufende Sitzung beginnt die Suche in Norm öffnen.
      if (ziel === 'suche') {
        setzeAnderes(null);
        aufrufen(suchzielFuerKuerzel('oeffnen'));
        verlassen(vorher);
        return;
      }
      beenden();
      setzeAnderes(ziel);
      verlassen(vorher);
    },
    [aufrufen, beenden, leseAktivesOverlay, setzeAnderes, verlassen],
  );

  /** Öffnet die Suche in Norm öffnen mit Vorbelegung (z. B. Ziffer oder Öffnen-Link-Fehler). */
  const belegeSucheVor = useCallback(
    (vorbelegung: SuchOverlayVorbelegung) => {
      const vorher = leseAktivesOverlay();
      setzeAnderes(null);
      vorbelegen(vorbelegung);
      if (vorher !== 'suche') verlassen(vorher);
    },
    [leseAktivesOverlay, setzeAnderes, vorbelegen, verlassen],
  );

  /**
   * Tastenkürzel, Menü und Suchoberflächen nutzen dieselbe laufende Suchsitzung: Ohne Sitzung
   * beginnt eine neue, sonst gilt die gemeinsame Kürzelregel (`umschalten`: das wirksame Ziel
   * schließt die Suche).
   */
  const sucheAufrufen = useCallback(
    (ziel: Suchziel, umschalten = false) => {
      const vorher = leseAktivesOverlay();
      if (vorher !== 'suche') setzeAnderes(null);
      const ergebnis = aufrufen(ziel, {
        umschalten,
        gesperrt: suchwechselGesperrt.current,
      });
      if (vorher !== 'suche' || !ergebnis) verlassen(vorher);
    },
    [aufrufen, leseAktivesOverlay, setzeAnderes, verlassen],
  );

  const sitzung = suche.sitzung;
  return {
    aktivesOverlay: sitzung ? ('suche' as const) : anderesOverlay,
    /** Wirksames Suchziel der laufenden Suchsitzung; null = keine Suche. */
    suchziel: sitzung ? wirksamesSuchziel(sitzung, gesetzAktiv) : null,
    leseAktivesOverlay,
    setAktivesOverlay,
    beimVerlassenAnmelden,
    sucheAufrufen,
    belegeSucheVor,
    suchvorbelegung: sitzung?.vorbelegung ?? '',
    /** Gemeinsame Sucheingabe aller Suchmodi. */
    sucheingabe: { suchtext: sitzung?.suchtext ?? '', setSuchtext: suche.setSuchtext },
    /** Kennung des gültigen Suchauftrags; ändert sich bei jedem zulässigen Wechsel. */
    suchauftrag: sitzung?.auftrag,
    /** Die Suchansicht meldet laufenden Import bzw. Einführung als Wechselsperre. */
    setSuchwechselGesperrt,
  };
}
