// useSchliessgeste.ts
//
// Interaktive Schließgesten des gemeinsamen Overlay-Rahmens (Plan Mobile 1,
// Phase 1d): Vollbild auf iOS/iPadOS vom linken Rand nach rechts (Zurück),
// Teiloverlay auf beiden Plattformen nach unten (Schließen). Die Geste löst
// ausschließlich über die vom Rahmen übergebene Aktion der Overlay-Steuerung
// aus; damit gelten Sperre, Bestätigung und Entfernen-Rückruf unverändert.
//
// Zustandsmaschine je Zeiger: offen (Richtung noch unklar) → aktiv (folgt dem
// Finger) oder verworfen (andere Richtung, z. B. waagerechte Wischaktion einer
// Sammlungszeile oder Scrollen). Beim Loslassen entscheiden Distanz oder
// Geschwindigkeit; sonst, bei Abbruch, abgelehnter Aktion oder Sperre federt
// die Fläche zurück. Die Geste beginnt nur bei aktiver, nicht gesperrter Ebene,
// nicht in Eingabefeldern und Tastaturtasten, beim Teiloverlay nur, wenn alle
// Scrollbereiche unter dem Finger zu Gestenbeginn am Anfang stehen.
//
// Gestenversatz und Rückfederzustand sind flüchtiger Anzeigezustand des Rahmens.

import {
  useCallback,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
  type PointerEvent as ReactPointerEvent,
  type RefObject,
} from 'react';

type SchliessgestenArt = 'rand' | 'abwaerts';

/** Breite der Randzone für die Randgeste (CSS-px, Gestenerkennung, unskaliert). */
const RANDZONE = 24;
/** Bewegung, ab der eine Richtung feststeht (unskaliert). */
const RICHTUNG_SCHWELLE = 10;
/** Anteil der Fläche, ab dem ein Zug schließt. */
const DISTANZ_ANTEIL = 0.35;
/** Mindestgeschwindigkeit eines schnellen Zugs (px/ms). */
const MIN_GESCHWINDIGKEIT = 0.5;
/** Dauer des Rückfederns; entspricht mobile.css. */
const FEDER_MS = 200;

interface Geste {
  pointerId: number;
  istEbeneBedienbar: () => boolean;
  startX: number;
  startY: number;
  zustand: 'offen' | 'aktiv' | 'verworfen';
  versatz: number;
  letzteZeit: number;
  geschwindigkeit: number;
}

/** Hauptachse in Gestenrichtung und Querachse. */
function achsen(art: SchliessgestenArt, g: Geste, x: number, y: number) {
  const dx = x - g.startX;
  const dy = y - g.startY;
  return art === 'rand' ? { haupt: dx, quer: dy } : { haupt: dy, quer: dx };
}

function bewege(art: SchliessgestenArt, g: Geste, x: number, y: number, zeit: number): Geste {
  if (g.zustand === 'verworfen') return g;
  const { haupt, quer } = achsen(art, g, x, y);
  let zustand: Geste['zustand'] = g.zustand;
  if (zustand === 'offen') {
    if (haupt > RICHTUNG_SCHWELLE && haupt > Math.abs(quer)) zustand = 'aktiv';
    else if (Math.abs(quer) > RICHTUNG_SCHWELLE || haupt < -RICHTUNG_SCHWELLE)
      zustand = 'verworfen';
  }
  if (zustand !== 'aktiv') return { ...g, zustand };
  const versatz = Math.max(0, haupt);
  const dauer = zeit - g.letzteZeit;
  const geschwindigkeit = dauer > 0 ? (versatz - g.versatz) / dauer : g.geschwindigkeit;
  return { ...g, zustand, versatz, letzteZeit: zeit, geschwindigkeit };
}

function schliesst(g: Geste, abmessung: number): boolean {
  if (g.zustand !== 'aktiv') return false;
  return (
    (abmessung > 0 && g.versatz >= abmessung * DISTANZ_ANTEIL) ||
    (g.geschwindigkeit >= MIN_GESCHWINDIGKEIT && g.versatz > RICHTUNG_SCHWELLE)
  );
}

/** Steht jeder Scrollbereich zwischen Ziel und Fläche am Anfang? */
function scrolltAmAnfang(ziel: Element | null, flaeche: Element): boolean {
  for (let el = ziel; el && el !== flaeche; el = el.parentElement)
    if (el.scrollTop > 0) return false;
  return flaeche.scrollTop <= 0;
}

function istAusgenommen(ziel: Element | null): boolean {
  return (
    ziel?.closest('input, textarea, [contenteditable="true"], .lexlata-tastatur-taste') != null
  );
}

interface SchliessgestenParams {
  /** null: keine Geste (z. B. Vollbild außerhalb von iOS). */
  art: SchliessgestenArt | null;
  aktiv: boolean;
  gesperrt: boolean;
  pruefungFuerEbene: () => () => boolean;
  flaecheRef: RefObject<HTMLElement | null>;
  /** Schließweg der Overlay-Steuerung; false, wenn die Ebene bleibt. */
  ausloesen: () => Promise<boolean>;
}

export function useSchliessgeste({
  art,
  aktiv,
  gesperrt,
  flaecheRef,
  pruefungFuerEbene,
  ausloesen,
}: SchliessgestenParams) {
  const [versatz, setVersatz] = useState(0);
  const [phase, setPhase] = useState<'ruhe' | 'ziehend' | 'federnd'>('ruhe');
  const geste = useRef<Geste | null>(null);
  const federTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  useEffect(
    () => () => {
      if (federTimer.current) clearTimeout(federTimer.current);
    },
    [],
  );

  // Während einer aktiven Geste übernimmt sie die Berührung (kein Scrollen).
  useEffect(() => {
    const flaeche = flaecheRef.current;
    if (!flaeche || !art) return;
    const beanspruchen = (event: TouchEvent) => {
      if (geste.current?.zustand === 'aktiv' && event.cancelable) event.preventDefault();
    };
    flaeche.addEventListener('touchmove', beanspruchen, { passive: false });
    return () => flaeche.removeEventListener('touchmove', beanspruchen);
  }, [art, flaecheRef]);

  const zurueckfedern = useCallback(() => {
    setVersatz(0);
    setPhase('federnd');
    if (federTimer.current) clearTimeout(federTimer.current);
    federTimer.current = setTimeout(() => setPhase('ruhe'), FEDER_MS);
  }, []);

  useLayoutEffect(() => {
    if (art && aktiv && !gesperrt) return;
    const vorher = geste.current;
    geste.current = null;
    if (vorher?.zustand === 'aktiv') zurueckfedern();
  }, [art, aktiv, gesperrt, zurueckfedern]);

  function beginne(event: ReactPointerEvent<HTMLElement>) {
    const flaeche = flaecheRef.current;
    geste.current = null;
    if (!art || !aktiv || gesperrt || !flaeche || !event.isPrimary) return;
    const istEbeneBedienbar = pruefungFuerEbene();
    if (!istEbeneBedienbar()) return;
    const ziel = event.target instanceof Element ? event.target : null;
    if (istAusgenommen(ziel)) return;
    const rand = flaeche.getBoundingClientRect();
    if (art === 'rand' && event.clientX - rand.left > RANDZONE) return;
    if (art === 'abwaerts' && !scrolltAmAnfang(ziel, flaeche)) return;
    geste.current = {
      pointerId: event.pointerId,
      istEbeneBedienbar,
      startX: event.clientX,
      startY: event.clientY,
      zustand: 'offen',
      versatz: 0,
      letzteZeit: event.timeStamp,
      geschwindigkeit: 0,
    };
  }

  function bewegeZeiger(event: ReactPointerEvent<HTMLElement>) {
    const g = geste.current;
    if (!art || !g || g.pointerId !== event.pointerId) return;
    const neu = bewege(art, g, event.clientX, event.clientY, event.timeStamp);
    geste.current = neu;
    if (neu.zustand !== 'aktiv') return;
    setPhase('ziehend');
    setVersatz(neu.versatz);
  }

  function beende(event: ReactPointerEvent<HTMLElement>, abgebrochen: boolean) {
    const g = geste.current;
    if (!art || !g || g.pointerId !== event.pointerId) return;
    geste.current = null;
    if (g.zustand !== 'aktiv') return;
    const neu = abgebrochen ? g : bewege(art, g, event.clientX, event.clientY, event.timeStamp);
    const flaeche = flaecheRef.current?.getBoundingClientRect();
    const abmessung = (art === 'rand' ? flaeche?.width : flaeche?.height) ?? 0;
    if (abgebrochen || !g.istEbeneBedienbar() || !schliesst(neu, abmessung)) return zurueckfedern();
    setVersatz(neu.versatz);
    void ausloesen().then((geschlossen) => {
      if (!geschlossen) zurueckfedern();
    });
  }

  return {
    /** An die Overlay-Fläche binden. */
    zeigerProps: {
      onPointerDown: beginne,
      onPointerMove: bewegeZeiger,
      onPointerUp: (event: ReactPointerEvent<HTMLElement>) => beende(event, false),
      onPointerCancel: (event: ReactPointerEvent<HTMLElement>) => beende(event, true),
    },
    /** Versatz der Fläche in Gestenrichtung (CSS-px). */
    versatz,
    /** 'ziehend': folgt dem Finger; 'federnd': animiert zurück. */
    phase,
  };
}
