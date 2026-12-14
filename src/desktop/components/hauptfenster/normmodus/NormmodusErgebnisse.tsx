// NormmodusErgebnisse.tsx
// Ergebnisinhalt der Suchansicht im Modus Norm öffnen (Desktop) – nach OeffnenView.swift modelliert.

import type { SuchverzeichnisAnzeige } from '@/hooks/useSuchverzeichnis';
import { useFensterTastendruck } from '@/hooks/utils/useFensterTastendruck';
import { UeberlagerterScrollbereich } from '@/components/bedienbausteine/scrollbereich/scrollbereich.index';
import { messeAsync } from '@/lib/utils/perfMessung';
import {
  useState,
  useEffect,
  useLayoutEffect,
  useRef,
  useCallback,
  type ReactElement,
  type RefObject,
} from 'react';
import type { GesetzDarstellung, Gesetzesreferenz } from '@/lib/domain/gesetz/gesetzTypes';
import { type Gesetzeskurzbefehl } from '@/lib/persistenz/nutzerdaten/gesetzeskurzbefehlSpeicher';
import type {
  AbschlussMelden,
  Suchimport,
} from '@/hooks/oeffnungssteuerung/oeffnungssteuerung.index';
import { NormmodusErgebnisliste } from '@/components/oeffnen-bausteine/oeffnen-bausteine.index';
import { useNormmodusAuswahl } from '@/hooks/oeffnen-treffer/oeffnen-treffer.index';

// ---------------------------------------------------------------------------
// Props
// ---------------------------------------------------------------------------

/** Gesetzes- und Normsuche. Importangebote öffnet der Aufrufer über die Öffnungssteuerung;
 * Import, Sperrhinweis und Fehler zeigt die Trefferzeile, die Suchansicht bleibt bis zur Anzeige
 * offen und bedienbar. */
export interface NormmodusErgebnisseProps {
  gesetze: GesetzDarstellung[];
  suchverzeichnis: SuchverzeichnisAnzeige;
  aktivesGesetz: GesetzDarstellung | null;
  aktivesElementId?: string | null;
  /** Eingabefeld der Suchansicht. */
  inputRef: RefObject<HTMLInputElement | null>;
  suchtext: string;
  /** Vorbelegung der Suchsitzung (z. B. „3“); ihre Meldung gilt bis zur ersten Änderung. */
  initialInput?: string;
  initialMeldung?: string;
  einfuehrungGesperrt?: boolean;
  onKeineVerbindung?: (keineVerbindung: boolean) => void;
  onSchliessen: () => void;
  /** Fehlt ohne Moduswahl (minimalistischer Modus); dann entfällt das Wechselangebot. */
  onVolltextWechseln?: () => void;
  /** Wechsel gesperrt (Einführung). */
  volltextWechselGesperrt?: boolean;
  /** Meldet, ob ein Import läuft; währenddessen ist der Moduswechsel gesperrt. */
  onImportLaeuft?: (laeuft: boolean) => void;
  /** Nach onSchliessen; öffnet einen installierten Treffer. */
  onInstalliertOeffnen: (
    referenz: Gesetzesreferenz,
    xmlId: string | undefined,
    neuerTab: boolean,
  ) => void;
  /** Startet die Öffnung eines Importangebots und liefert ihren Abbruch. Die Rückmeldungen
   * steuern die Trefferzeile; melden schließt das Overlay nach erfolgter Anzeige. */
  onImportangebotOeffnen: (
    referenz: Gesetzesreferenz,
    suchimport: Suchimport & { melden: AbschlussMelden },
    neuerTab: boolean,
  ) => () => void;
  /** Gesetzeskurzbefehle (aus App.tsx-State) */
  gesetzeskurzbefehle?: Record<string, Gesetzeskurzbefehl>;
}

// ---------------------------------------------------------------------------
// Hauptkomponente
// ---------------------------------------------------------------------------

export function NormmodusErgebnisse({
  gesetze,
  suchverzeichnis,
  aktivesGesetz,
  aktivesElementId,
  inputRef,
  suchtext,
  initialInput = '',
  initialMeldung,
  einfuehrungGesperrt = false,
  onKeineVerbindung,
  onSchliessen,
  onVolltextWechseln,
  volltextWechselGesperrt = false,
  onImportLaeuft,
  onInstalliertOeffnen,
  onImportangebotOeffnen,
  gesetzeskurzbefehle = {},
}: NormmodusErgebnisseProps) {
  const [eingehangenUm] = useState(() => (import.meta.env.DEV ? performance.now() : 0));
  useEffect(() => {
    if (!import.meta.env.DEV || initialInput !== '' || typeof requestAnimationFrame !== 'function')
      return;
    let ersterFrame = 0;
    let zweiterFrame = 0;
    void messeAsync(
      'Suchansicht: erstes Zeichnen der leeren Trefferliste',
      () =>
        new Promise<void>((resolve) => {
          ersterFrame = requestAnimationFrame(() => {
            zweiterFrame = requestAnimationFrame(() => resolve());
          });
        }),
      () =>
        `${(performance.now() - eingehangenUm).toFixed(1)} ms seit Einhängen, ${gesetze.length} Gesetze`,
    );
    return () => {
      cancelAnimationFrame(ersterFrame);
      cancelAnimationFrame(zweiterFrame);
    };
  }, [eingehangenUm, initialInput, gesetze.length]);
  const listeRef = useRef<HTMLDivElement>(null);

  // Schließen verwirft eine laufende Öffnung; ihr Import läuft im Hintergrund zu Ende.
  const importAbbrechenRef = useRef<() => void>(undefined);
  useLayoutEffect(() => () => importAbbrechenRef.current?.(), []);

  const schliessen = useCallback(() => {
    onKeineVerbindung?.(false);
    onSchliessen();
  }, [onKeineVerbindung, onSchliessen]);

  // Der Artikelkontext (aktivesElementId) gilt vom Öffnen bis zum Schließen.
  const auswahl = useNormmodusAuswahl({
    suchtext,
    suchverzeichnis,
    aktivesGesetz,
    aktivesElementId,
    inputRef,
    startMeldung: initialMeldung,
    onVolltextWechseln,
    wechselGesperrt: volltextWechselGesperrt || einfuehrungGesperrt,
    onImportLaeuft,
    onInstalliert: (treffer, _anfrage, neuerTab) => {
      schliessen();
      onInstalliertOeffnen(
        treffer.gesetzesreferenz,
        treffer.norm?.xmlId,
        neuerTab && !einfuehrungGesperrt,
      );
    },
    onImportangebot: (referenz, auftrag, neuerTab) => {
      importAbbrechenRef.current = onImportangebotOeffnen(
        referenz,
        {
          ...auftrag,
          fehlerZeigen: (fehler) => {
            auftrag.fehlerZeigen(fehler);
            onKeineVerbindung?.(fehler.keineVerbindung);
          },
          melden: (erfolg, grund) => {
            auftrag.melden(erfolg, grund);
            if (erfolg || grund === 'normziel') schliessen();
          },
        },
        neuerTab && !einfuehrungGesperrt,
      );
    },
  });
  const { zeilen, markierterIndex } = auswahl;

  // Eine neue Eingabe verwirft den Verbindungshinweis.
  useEffect(() => {
    onKeineVerbindung?.(false);
  }, [suchtext, onKeineVerbindung]);

  // Markiertes Element in den sichtbaren Bereich scrollen
  useEffect(() => {
    if (!listeRef.current) return;
    const el = listeRef.current.querySelector<HTMLElement>(`[data-idx="${markierterIndex}"]`);
    el?.scrollIntoView?.({ block: 'nearest' });
  }, [markierterIndex, zeilen]);

  // Tastatursteuerung
  useFensterTastendruck((e) => {
    if (e.defaultPrevented || e.isComposing || e.key === 'Process') return;
    if (e.target instanceof window.HTMLButtonElement) return;
    switch (e.key) {
      case 'ArrowUp':
      case 'ArrowDown':
        e.preventDefault();
        auswahl.verschiebeMarkierung(e.key === 'ArrowUp' ? -1 : 1);
        break;
      case 'Enter':
        e.preventDefault();
        auswahl.aktiviere(Math.max(0, markierterIndex), e.metaKey || e.ctrlKey);
        break;
    }
  });

  return (
    <NormmodusErgebnisliste
      auswahl={auswahl}
      suchtext={suchtext}
      gesetzeskurzbefehle={gesetzeskurzbefehle}
      onZeileGewaehlt={(idx) => {
        auswahl.markiere(idx);
        auswahl.aktiviere(idx);
      }}
      scrollbereich={(inhalt: ReactElement | null) =>
        inhalt && (
          <UeberlagerterScrollbereich ref={listeRef} beschriftung="Gesetz oder Norm öffnen">
            {inhalt}
          </UeberlagerterScrollbereich>
        )
      }
    />
  );
}
