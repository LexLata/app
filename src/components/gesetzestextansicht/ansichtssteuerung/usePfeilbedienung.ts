// usePfeilbedienung.ts
// Pfeiltasten der Gesetzestextansicht: Hoch/Runter scrollen zeilenweise, mit Modifikator und
// Links/Rechts wählen sie über die Struktur ein Ziel, das als Zielauftrag angenommen wird.
// Auf Mobile steuert die Freigabe auch die globalen Klappstufen.
import { useEffect, useEffectEvent, type RefObject } from 'react';
import type { AnsichtssteuerungOptionen, KlappstufenStatus } from './Ansichtssteuerung.types';
import type { StrukturMomentaufnahme, useStrukturZustand } from './struktur/struktur.index';
import type { ScrollAuftrag, ScrollSteuerung } from './scrollen/scrollen.index';
import { SCHRIFTGROESSE_DEFAULT, ZEILENABSTAND_DEFAULT } from '@/lib/stil/gesetzTextDarstellung';

export function usePfeilbedienung(optionen: {
  aktuellRef: RefObject<AnsichtssteuerungOptionen>;
  bedienungRef: RefObject<{
    struktur: ReturnType<typeof useStrukturZustand>;
    scrollen: ScrollSteuerung;
  }>;
  containerRef: RefObject<HTMLDivElement | null>;
  aktivierungsartRef: RefObject<'sprung' | 'schritt' | 'nachfuehrung'>;
  klappstufen: KlappstufenStatus;
  setZielauftrag: (
    ziel: { vorbereitungsStand: StrukturMomentaufnahme; auftrag: ScrollAuftrag } | null,
  ) => void;
}) {
  const {
    aktuellRef,
    bedienungRef,
    containerRef,
    aktivierungsartRef,
    setZielauftrag,
    klappstufen,
  } = optionen;
  const behandle = useEffectEvent((event: KeyboardEvent) => {
    const aktion = zugelassenePfeilaktion(event, aktuellRef.current);
    if (!aktion) return;
    if (aktion !== 'standard') {
      klappeStufeMitTaste(event, klappstufen, aktion);
      return;
    }
    const hochRunter = istVertikalerPfeil(event);
    const { struktur: s, scrollen: scroll } = bedienungRef.current;
    if (s.sichtbareElemente.length === 0) return;
    event.preventDefault();
    aktuellRef.current.onBedienung?.();
    scroll.bereiteAuftragVor();
    if (istPfeilScrollen(event)) {
      setZielauftrag(null);
      scroll.beendeAuftragOhneZiel();
      const opts = aktuellRef.current;
      const schritt =
        (opts.schriftgroesse ?? SCHRIFTGROESSE_DEFAULT) *
        (opts.zeilenabstand ?? ZEILENABSTAND_DEFAULT) *
        3;
      containerRef.current?.scrollBy({
        top: event.key === 'ArrowUp' ? -schritt : schritt,
        behavior: 'instant',
      });
      return;
    }
    const richtung = pfeilRichtungen[event.key]!;
    aktivierungsartRef.current = richtung === 'links' ? 'sprung' : 'schritt';
    const ziel = s.fuehrePfeilaktionAus(richtung, {
      shift: event.shiftKey,
      alt: event.altKey,
      meta: event.metaKey || event.ctrlKey,
    });
    if (ziel.zielId)
      setZielauftrag({
        vorbereitungsStand: s.momentaufnahme,
        auftrag: {
          art: 'sichtbar-machen',
          elementId: ziel.zielId,
          ...(hochRunter && (event.metaKey || event.ctrlKey)
            ? { ausrichtung: 'oben' as const }
            : {}),
        },
      });
    else {
      setZielauftrag(null);
      scroll.beendeAuftragOhneZiel();
    }
  });
  useEffect(() => {
    const h = (event: KeyboardEvent) => behandle(event);
    window.addEventListener('keydown', h);
    return () => window.removeEventListener('keydown', h);
  }, []);
}

function zugelassenePfeilaktion(event: KeyboardEvent, optionen: AnsichtssteuerungOptionen) {
  const aktion = optionen.mobilePfeilbedienung
    ? optionen.mobilePfeilbedienung(event)
    : istPfeilbedienung(event)
      ? 'standard'
      : null;
  if (!aktion || optionen.einfuehrungSperren?.normAuswahlGesperrt) return null;
  if (document.querySelector('[data-overlay-aktiv]') || istEingabeFokussiert()) return null;
  if (optionen.mobilePfeilbedienung && document.activeElement instanceof HTMLSelectElement)
    return null;
  return aktion;
}

function klappeStufeMitTaste(
  event: KeyboardEvent,
  klappstufen: KlappstufenStatus,
  richtung: 'auf' | 'zu',
) {
  event.preventDefault();
  if (event.repeat) return;
  if (richtung === 'auf' && klappstufen.kannAufklappen) klappstufen.aufklappen();
  if (richtung === 'zu' && klappstufen.kannZuklappen) klappstufen.zuklappen();
}

function istEingabeFokussiert() {
  const focus = document.activeElement;
  return (
    focus instanceof HTMLInputElement ||
    focus instanceof HTMLTextAreaElement ||
    (focus instanceof HTMLElement && focus.isContentEditable)
  );
}

const pfeilRichtungen: Record<string, 'hoch' | 'runter' | 'links' | 'rechts'> = {
  ArrowUp: 'hoch',
  ArrowDown: 'runter',
  ArrowLeft: 'links',
  ArrowRight: 'rechts',
};

function istVertikalerPfeil(event: KeyboardEvent) {
  return event.key === 'ArrowUp' || event.key === 'ArrowDown';
}

function istPfeilScrollen(event: KeyboardEvent) {
  return istVertikalerPfeil(event) && !event.altKey && !event.metaKey && !event.ctrlKey;
}

function istPfeilbedienung(event: KeyboardEvent): boolean {
  const hochRunter = istVertikalerPfeil(event);
  const linksRechts = event.key === 'ArrowLeft' || event.key === 'ArrowRight';
  if (!hochRunter && !linksRechts) return false;
  if ([event.metaKey, event.ctrlKey, event.altKey, event.shiftKey].filter(Boolean).length > 1)
    return false;
  if (hochRunter) return !event.shiftKey;
  return !event.altKey && !event.metaKey && !event.ctrlKey;
}
