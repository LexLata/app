// usePfeilbedienung.ts
// Pfeiltasten der Gesetzestextansicht: Hoch/Runter scrollen zeilenweise, mit Modifikator und
// Links/Rechts wählen sie über die Struktur ein Ziel, das als Zielauftrag angenommen wird.
// Auf Mobile steuert die Freigabe auch die globalen Klappstufen.
import { useEffect, useEffectEvent, type RefObject } from 'react';
import type { AnsichtssteuerungOptionen, KlappstufenStatus } from './Ansichtssteuerung.types';
import type { StrukturMomentaufnahme, useStrukturZustand } from './struktur/struktur.index';
import type { ScrollAuftrag, ScrollSteuerung } from './scrollen/scrollen.index';
import { plattformFallsBekannt } from '@/lib/plattform/tauriHelpers';
import { findeTastenkuerzel } from '@/lib/plattform/tastenkuerzel/tastenkuerzel.index';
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
    if (aktion === 'auf' || aktion === 'zu') {
      klappeStufeMitTaste(event, klappstufen, aktion);
      return;
    }
    const { struktur: s, scrollen: scroll } = bedienungRef.current;
    if (s.sichtbareElemente.length === 0) return;
    event.preventDefault();
    aktuellRef.current.onBedienung?.();
    scroll.bereiteAuftragVor();
    if (aktion === 'scrollen') {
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
      meta: aktion === 'ueberschrift',
    });
    if (ziel.zielId)
      setZielauftrag({
        vorbereitungsStand: s.momentaufnahme,
        auftrag: {
          art: 'sichtbar-machen',
          elementId: ziel.zielId,
          ...(aktion === 'ueberschrift' && istVertikalerPfeil(event)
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
  if (!Object.hasOwn(pfeilRichtungen, event.key)) return null;
  if (optionen.einfuehrungSperren?.normAuswahlGesperrt) return null;
  if (document.querySelector('[data-overlay-aktiv]') || istEingabeFokussiert()) return null;
  if (!optionen.mobilePfeilbedienung) return desktopPfeilaktion(event);
  if (document.activeElement instanceof HTMLSelectElement) return null;
  const aktion = optionen.mobilePfeilbedienung(event);
  if (aktion !== 'standard') return aktion;
  if (event.metaKey || event.ctrlKey) return 'ueberschrift';
  if (istVertikalerPfeil(event) && !event.altKey) return 'scrollen';
  return 'standard';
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

const DESKTOP_PFEILAKTIONEN: Record<string, 'scrollen' | 'ueberschrift' | 'standard'> = {
  'scrollen-hoch': 'scrollen',
  'scrollen-runter': 'scrollen',
  'ueberschrift-vorherige': 'ueberschrift',
  'ueberschrift-naechste': 'ueberschrift',
  'element-vorheriges': 'standard',
  'element-naechstes': 'standard',
  elternelement: 'standard',
  'elternelement-einklappen': 'standard',
  'element-aufklappen': 'standard',
  'element-einzeln-aufklappen': 'standard',
};

function desktopPfeilaktion(event: KeyboardEvent) {
  const treffer = findeTastenkuerzel(
    event,
    Object.keys(DESKTOP_PFEILAKTIONEN),
    plattformFallsBekannt(),
  );
  return treffer ? DESKTOP_PFEILAKTIONEN[treffer.id] : null;
}
