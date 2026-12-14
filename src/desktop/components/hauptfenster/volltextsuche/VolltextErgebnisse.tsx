// VolltextErgebnisse.tsx
// Ergebnisinhalt der Suchansicht in der Volltextsuche (Desktop) für beide Suchbereiche.

import { useFensterTastendruck } from '@/hooks/utils/useFensterTastendruck';
import { UeberlagerterScrollbereich } from '@/components/bedienbausteine/scrollbereich/scrollbereich.index';
import { useEffect, useRef, type RefObject, type ReactElement } from 'react';
import type { Suchverzeichniseintrag } from '@/lib/domain/app/oeffnen/oeffnen.index';
import type { Gesetzesreferenz } from '@/lib/domain/gesetz/gesetzTypes';
import { VolltextErgebnisliste } from '@/components/volltextsuch-bausteine/volltextsuch-bausteine.index';
import {
  useVolltextsuche,
  type VolltextSuchbereich,
} from '@/hooks/volltextsuch-steuerung/volltextsuch-steuerung.index';

interface GemeinsameVolltextErgebnisseProps {
  /** Eingabefeld der Suchansicht. */
  inputRef: RefObject<HTMLInputElement | null>;
  sucheingabe: { suchtext: string; setSuchtext: (text: string) => void };
  onNormNavigieren: (gesetz: Gesetzesreferenz, normXmlId: string) => void;
  /** Fehlt ohne Moduswahl; dann entfällt das Wechselangebot zu Norm öffnen. */
  onZumOeffnen?: () => void;
  suchverzeichniseintraege?: readonly Suchverzeichniseintrag[];
}

/** Volltexttreffer in genau einem Gesetz oder im Gesamtbestand. */
export type VolltextErgebnisseProps = GemeinsameVolltextErgebnisseProps & VolltextSuchbereich;

export function VolltextErgebnisse({
  inputRef,
  sucheingabe,
  onNormNavigieren,
  onZumOeffnen,
  suchverzeichniseintraege,
  ...bereich
}: VolltextErgebnisseProps) {
  const listeRef = useRef<HTMLDivElement>(null);
  const suche = useVolltextsuche(bereich, {
    sucheingabe,
    wechselangebot: onZumOeffnen ? { suchverzeichnis: suchverzeichniseintraege } : undefined,
  });
  const { zeilen, markierterIndex, aktiviereZeile, verschiebeMarkierung } = suche;

  function waehleZeile(index: number) {
    aktiviereZeile(index, {
      zumOeffnen: onZumOeffnen,
      treffer: (treffer) => onNormNavigieren(treffer.gesetz, treffer.norm.xmlId),
    });
  }

  useEffect(() => {
    listeRef.current
      ?.querySelector<HTMLElement>(`[data-idx="${markierterIndex}"]`)
      ?.scrollIntoView({ block: 'nearest' });
  }, [markierterIndex, zeilen]);

  // Tastatursteuerung
  useFensterTastendruck((e) => {
    if (e.isComposing || e.defaultPrevented || e.key === 'Process') return;
    if (e.target instanceof window.HTMLButtonElement || !zeilen.length) return;
    switch (e.key) {
      case 'ArrowUp':
      case 'ArrowDown':
        e.preventDefault();
        verschiebeMarkierung(e.key === 'ArrowUp' ? -1 : 1);
        if (e.target instanceof HTMLElement && listeRef.current?.contains(e.target)) {
          inputRef.current?.focus({ preventScroll: true });
        }
        break;
      case 'Enter':
        if (markierterIndex < 0) return;
        e.preventDefault();
        if (!e.repeat) waehleZeile(markierterIndex);
        break;
    }
  });

  return (
    <VolltextErgebnisliste
      suche={suche}
      onZeileGewaehlt={waehleZeile}
      scrollbereich={(inhalt: ReactElement | null) =>
        inhalt && (
          <UeberlagerterScrollbereich ref={listeRef} beschriftung="Volltextsuche">
            {inhalt}
          </UeberlagerterScrollbereich>
        )
      }
    />
  );
}
