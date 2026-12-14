// AktualisierenOverlay.tsx
// Overlay zum erneuten Herunterladen bereits importierter Gesetze.

import {
  OverlayRahmen,
  OVERLAY_BREITE_NORMAL,
  OverlayKopfzeile,
} from '@/components/overlay-rahmen/overlay-rahmen.index';
import { TextAnzeige } from '@/components/textanzeige/textanzeige.index';
import { useState, useEffect, useEffectEvent, useRef } from 'react';
import type { LesbarerSuchverzeichniseintrag } from '@/lib/domain/app/oeffnen/oeffnen.index';
import { useTextRollen } from '@/hooks/stil/useTextRollen';
import { useUiSkalierungsFaktor } from '@/hooks/einstellungen/useUiGroesse';
import { overlayKopfPadding } from '@/lib/stil/paddingRollen';
import { Suchfeld } from '@/components/bedienbausteine/suchfeld/suchfeld.index';
import { ArrowsClockwise } from '@phosphor-icons/react';
import {
  AKTUALISIERUNGSINDEXFEHLER,
  KandidatenListe,
  LeerZustand,
  useAktualisierungsansicht,
} from '@/components/gesetze/aktualisieren/aktualisieren.index';
import type { Aktualisierungssteuerung } from '@/hooks/aktualisierung/aktualisierung.index';

/** Ansicht für Aktualisierungen; der Auftrag lebt im Hauptfenster weiter. */
export interface AktualisierenOverlayProps {
  /** Alle gespeicherten Gesetze – gefiltert werden nur Internet-Importe angezeigt */
  gesetze: LesbarerSuchverzeichniseintrag[];
  wirdVorbereitet?: boolean;
  onSchliessen: () => void;
  steuerung: Aktualisierungssteuerung;
}

export function AktualisierenOverlay({
  gesetze,
  wirdVorbereitet = false,
  onSchliessen,
  steuerung,
}: AktualisierenOverlayProps) {
  const { zeilen, sammelauftrag, abschluss } = steuerung;
  const [suchtext, setSuchtext] = useState('');
  const sucheRef = useRef<HTMLInputElement>(null);
  const textRollen = useTextRollen();
  const uiFaktor = useUiSkalierungsFaktor();
  useEffect(() => {
    sucheRef.current?.focus();
  }, []);
  const {
    treffer,
    beschriftung,
    hinweis,
    aktionenGesperrt,
    sammelaktionGesperrt,
    listenstand,
    zuletztGeprueft,
    datenbankwahl,
    direktwarnung,
    alleStarten,
  } = useAktualisierungsansicht(gesetze, wirdVorbereitet, steuerung, suchtext);

  const behandleEnter = useEffectEvent((event: KeyboardEvent) => {
    if (
      event.key !== 'Enter' ||
      event.defaultPrevented ||
      event.isComposing ||
      event.keyCode === 229 ||
      event.altKey ||
      event.ctrlKey ||
      event.metaKey ||
      event.shiftKey ||
      event.repeat ||
      sammelaktionGesperrt
    ) {
      return;
    }
    // Nur das Suchfeld und die Standardaktion des Overlays dürfen sammeln.
    const ziel = event.target instanceof HTMLElement ? event.target : document.activeElement;
    if (ziel && ziel !== document.body && ziel !== sucheRef.current) return;
    event.preventDefault();
    alleStarten();
  });

  useEffect(() => {
    const handler = (event: KeyboardEvent) => behandleEnter(event);
    window.addEventListener('keydown', handler);
    return () => window.removeEventListener('keydown', handler);
  }, []);

  return (
    <OverlayRahmen onSchliessen={onSchliessen} breite={OVERLAY_BREITE_NORMAL}>
      <OverlayKopfzeile icon={ArrowsClockwise} titel="Gesetze aktualisieren" />

      <div
        style={{
          padding: overlayKopfPadding(uiFaktor),
          borderBottom: '1px solid var(--rahmen)',
          flexShrink: 0,
        }}
      >
        <Suchfeld
          inputRef={sucheRef}
          value={suchtext}
          onChange={setSuchtext}
          platzhalter="Suchen …"
        />
      </div>

      {/* Inhalt */}
      <>
        {listenstand === 'vorbereitung' && (
          <TextAnzeige style={textRollen.hinweistext} text="Gesetzesliste wird vorbereitet …" />
        )}
        {listenstand === 'indexfehler' && (
          <TextAnzeige style={textRollen.hinweistext} text={AKTUALISIERUNGSINDEXFEHLER} />
        )}
        {listenstand === 'leer' && <LeerZustand hinweis={hinweis} />}
        {listenstand === 'liste' && (
          <KandidatenListe
            kandidaten={treffer}
            zustaende={zeilen}
            einzelaktionGesperrt={aktionenGesperrt || !!sammelauftrag}
            sammelauftrag={sammelauftrag}
            sammelaktionGesperrt={sammelaktionGesperrt}
            sammelbeschriftung={beschriftung}
            hinweis={hinweis}
            zuletztGeprueft={zuletztGeprueft}
            datenbankwahl={datenbankwahl}
            direktwarnung={direktwarnung}
            abschluss={abschluss}
            onEinzeln={steuerung.einzelnStarten}
            onAlle={alleStarten}
          />
        )}
        {listenstand !== 'liste' && abschluss !== null && (
          <TextAnzeige style={textRollen.hinweistext} text={abschluss} />
        )}
      </>
    </OverlayRahmen>
  );
}
