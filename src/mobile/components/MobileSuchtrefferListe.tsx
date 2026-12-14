// MobileSuchtrefferListe.tsx
// Ein Scrollbereich für mobile Suchtreffer mit Kantenverläufen, unterer Safe Area
// und Tastatur-Ausblendung. Tastaturbedienung: useMobileTrefferlistenBedienung.ts.
import { useRef, type ReactElement, type RefObject } from 'react';
import { ScrollFades } from '@/components/bedienbausteine/ScrollFades';
import { useScrollFades } from '@/hooks/utils/useScrollFades';
import type { Suchrahmen } from '@/mobile/overlay/MobileSuchrahmen';

/** Gestenerkennung in CSS-px, unabhängig von der gewählten UI-Größe. */
const BERUEHRUNGSSCHWELLE = 10;
/** Ein Scrollereignis kann der auslösenden Eingabe etwas verzögert folgen. */
const SCROLL_REAKTIONSZEIT_MS = 150;

export function MobileSuchtrefferListe({
  viewportRef,
  aktiv,
  beiNutzerscroll,
  reichtBisUnterenRand,
  children,
}: {
  viewportRef: RefObject<HTMLDivElement | null>;
  aktiv: boolean;
  beiNutzerscroll: () => void;
  /** Die Liste endet am unteren Bildschirmrand und hält dort die Safe Area frei
   *  (false, solange darunter z. B. die LexLata-Tastatur liegt). */
  reichtBisUnterenRand: boolean;
  children: ReactElement | null;
}) {
  const { vorAnfang, nachEnde } = useScrollFades(viewportRef, 'vertikal');
  const beruehrung = useRef<{ id: number; x: number; y: number } | null>(null);
  const scrollAbsicht = useRef<{ zeit: number; position: number; richtung: number } | null>(null);

  function merkeScrollAbsicht(zeit: number, position: number, richtung: number) {
    if (aktiv && richtung !== 0) scrollAbsicht.current = { zeit, position, richtung };
  }

  return (
    <div
      className="mobile-suchtreffer"
      style={{
        marginBottom: reichtBisUnterenRand ? 'env(safe-area-inset-bottom, 0px)' : undefined,
      }}
    >
      <div
        ref={viewportRef}
        className="mobile-suchtreffer-scroll"
        onTouchStart={(e) => {
          scrollAbsicht.current = null;
          const finger = e.touches.length === 1 ? e.touches[0] : undefined;
          beruehrung.current = finger
            ? { id: finger.identifier, x: finger.clientX, y: finger.clientY }
            : null;
        }}
        onTouchMove={(e) => {
          const start = beruehrung.current;
          const finger = e.touches.length === 1 ? e.touches[0] : undefined;
          if (!start || finger?.identifier !== start.id) return;
          const dy = start.y - finger.clientY;
          const dx = Math.abs(start.x - finger.clientX);
          if (dx > BERUEHRUNGSSCHWELLE && dx > Math.abs(dy)) {
            beruehrung.current = null;
            scrollAbsicht.current = null;
          } else if (Math.abs(dy) > BERUEHRUNGSSCHWELLE) {
            merkeScrollAbsicht(e.timeStamp, e.currentTarget.scrollTop, Math.sign(dy));
          }
        }}
        onTouchEnd={() => {
          beruehrung.current = null;
        }}
        onTouchCancel={() => {
          beruehrung.current = null;
          scrollAbsicht.current = null;
        }}
        onWheel={(e) => {
          if (!e.ctrlKey && Math.abs(e.deltaY) > Math.abs(e.deltaX))
            merkeScrollAbsicht(e.timeStamp, e.currentTarget.scrollTop, Math.sign(e.deltaY));
        }}
        onScroll={(e) => {
          const absicht = scrollAbsicht.current;
          scrollAbsicht.current = null;
          if (!aktiv || !absicht || e.timeStamp - absicht.zeit > SCROLL_REAKTIONSZEIT_MS) return;
          if (e.currentTarget.closest('[data-schliessgeste="ziehend"]')) return;
          const weg = e.currentTarget.scrollTop - absicht.position;
          if (weg * absicht.richtung > 1) beiNutzerscroll();
        }}
      >
        {children}
      </div>
      <ScrollFades achse="vertikal" vorAnfang={vorAnfang} nachEnde={nachEnde} />
    </div>
  );
}

/** Trefferliste der Suchansicht: Aktivität und Tastaturausblendung folgen dem Suchrahmen. */
export function SuchrahmenTrefferliste({
  rahmen,
  viewportRef,
  children,
}: {
  rahmen: Pick<Suchrahmen, 'aktiv' | 'tastaturSichtbar' | 'tastaturAusblenden'>;
  viewportRef: RefObject<HTMLDivElement | null>;
  children: ReactElement | null;
}) {
  return (
    <MobileSuchtrefferListe
      viewportRef={viewportRef}
      aktiv={rahmen.aktiv}
      beiNutzerscroll={rahmen.tastaturAusblenden}
      reichtBisUnterenRand={!rahmen.tastaturSichtbar}
    >
      {children}
    </MobileSuchtrefferListe>
  );
}
