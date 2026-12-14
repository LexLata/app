// Gesetzesuebersicht.tsx
// Modal-Overlay: Gesetzesliste mit Auswahl, Import, Löschen (Delete-Taste), Export (⌘E).
// Außerdem: pro Zeile ein Kurzbefehl-Chip zum Einstellen von Gesetzeskurzbefehlen.

import {
  OverlayRahmen,
  OVERLAY_BREITE_GROSS,
  OverlayKopfzeile,
} from '@/components/overlay-rahmen/overlay-rahmen.index';
import { useGesetzesuebersicht } from '@/hooks/useGesetzesuebersicht';
import { useGesetzLoeschung } from '@/hooks/useGesetzLoeschung';
import { UeberlagerterScrollbereich } from '@/components/bedienbausteine/scrollbereich/scrollbereich.index';
import { TextAnzeige } from '@/components/textanzeige/textanzeige.index';
import { gesetzesreferenzSchluessel, referenzVon } from '@/lib/domain/gesetz/gesetzesreferenz';
import { useState, useEffect, useRef, useCallback, type ReactElement } from 'react';
import type { Gesetzesreferenz } from '@/lib/domain/gesetz/gesetzTypes';
import type { LesbarerSuchverzeichniseintrag } from '@/lib/domain/app/oeffnen/oeffnen.index';
import type { KurzbefehlAufnahme } from './Gesetzesuebersicht.kurzbefehlChip';
import { Gesetzeszeile } from './Gesetzesuebersicht.zeile';
import { usePlattform } from '@/hooks/utils/usePlattform';
import { bestimmeTastaturAktion } from './Gesetzesuebersicht.tastatur';
import {
  gesetzeskurzbefehlAlsText,
  schlageGesetzeskurzbefehlVor,
  tastenkuerzelAnzeige,
  type Gesetzeskurzbefehl,
} from '@/lib/plattform/tastenkuerzel/tastenkuerzel.index';
import { useTextRollen } from '@/hooks/stil/useTextRollen';
import { useUiSkalierungsFaktor } from '@/hooks/einstellungen/useUiGroesse';
import {
  pxSkaliert,
  OVERLAY_AUSSEN_ROH,
  zeilePadding,
  badgePadding,
  overlayKopfPadding,
} from '@/lib/stil/paddingRollen';
import { Suchfeld } from '@/components/bedienbausteine/suchfeld/suchfeld.index';
import { useAbstandRollen } from '@/hooks/stil/useAbstandRollen';
import { useButtonRollen } from '@/hooks/stil/useButtonRollen';
import { Books } from '@phosphor-icons/react';

/** Verwaltung der übergebenen Gesetze; Datenänderung und Navigation übernimmt der Aufrufer. */
export interface GesetzesuebersichtProps {
  gesetze: LesbarerSuchverzeichniseintrag[];
  wirdVorbereitet?: boolean;
  onSchliessen: () => void;
  /** Nach onSchliessen; der Aufrufer öffnet das Gesetz im Tab. */
  onOeffnen: (gesetz: Gesetzesreferenz) => void;
  /** Löscht über den Aufrufer; bis zur Erfüllung sind die Aktionen gesperrt, danach wird
   * die lokale Auswahl geleert. Ablehnungen werden hier nicht abgefangen; der Aufrufer
   * verantwortet die Fehlerbehandlung. */
  onLoeschen: (referenz: Gesetzesreferenz) => Promise<void>;
  /** Exportiert über den Aufrufer ohne Schließen; Ablehnungen werden hier nicht abgefangen. */
  onExportieren: (referenz: Gesetzesreferenz) => Promise<void>;
  /** Übernimmt den gemeinsamen Exportbefehl bei Auswahl oder Sperre.
   * null gibt ihn ohne Auswahl und beim Schließen für das allgemeine Export-Overlay frei. */
  onExportAktionAnmelden: (aktion: (() => void) | null) => void;
  /** Per Drag-and-drop abgelegte Pfade; der Aufrufer startet den Datei-Import
   * (bzw. zeigt den laufenden) im eigenen Overlay. */
  onDateienAbgelegt: (pfade: string[]) => void;
  /** Alle gespeicherten Gesetzeskurzbefehle (aus App.tsx-State) */
  gesetzeskurzbefehle: Record<string, Gesetzeskurzbefehl>;
  /** Wird aufgerufen, nachdem ein Kurzbefehl gespeichert oder gelöscht wurde */
  onGesetzeskurzbefehleGeaendert: () => void;
}

export function Gesetzesuebersicht({
  gesetze,
  wirdVorbereitet = false,
  onSchliessen,
  onOeffnen,
  onLoeschen,
  onExportieren,
  onExportAktionAnmelden,
  onDateienAbgelegt,
  gesetzeskurzbefehle,
  onGesetzeskurzbefehleGeaendert,
}: GesetzesuebersichtProps) {
  const textRollen = useTextRollen();
  const uiFaktor = useUiSkalierungsFaktor();
  const abstandRollen = useAbstandRollen();
  const { istMac, plattform } = usePlattform();
  const buttonRollen = useButtonRollen();
  const {
    suchtext,
    setSuchtext,
    treffer: gefiltert,
    anzahltext,
    leerhinweis,
    auswahlSchluessel,
    setAuswahlSchluessel,
    ausgewaehlt: ausgewaehltesGesetz,
    unterscheidbarerTitel,
  } = useGesetzesuebersicht(gesetze, wirdVorbereitet);
  const { loescht, loesche } = useGesetzLoeschung(onLoeschen);
  const [hoverSchluessel, setHoverSchluessel] = useState<string | null>(null);
  const [dragAktiv, setDragAktiv] = useState(false);

  const aufnahmeFusszeile = useRef<HTMLDivElement>(null);
  const aufnahmeAktionen = useRef<{ abbrechen: () => void; loeschen: () => void }>(null);
  const [aufnahme, setAufnahme] = useState<(KurzbefehlAufnahme & { schluessel: string }) | null>(
    null,
  );
  const aufnahmeSchluessel = aufnahme?.schluessel ?? null;
  useEffect(() => {
    if (
      !aufnahme ||
      gefiltert.some((gesetz) => gesetzesreferenzSchluessel(gesetz) === aufnahme.schluessel)
    )
      return;
    // Ein laufender Auftrag der entfernten Zeile darf fertig schreiben.
    setAufnahme((aktuell) => (aktuell === aufnahme ? null : aktuell));
  }, [aufnahme, gefiltert]);

  const sucheRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    sucheRef.current?.focus();
  }, []);

  const aktionenGesperrt = aufnahmeSchluessel !== null || loescht;
  const handleOeffnen = useCallback(
    (gesetz = ausgewaehltesGesetz) => {
      if (!gesetz || aktionenGesperrt) return;
      onSchliessen();
      onOeffnen(referenzVon(gesetz));
    },
    [ausgewaehltesGesetz, aktionenGesperrt, onSchliessen, onOeffnen],
  );
  const handleExportieren = useCallback(() => {
    if (!ausgewaehltesGesetz || aktionenGesperrt) return;
    void onExportieren(referenzVon(ausgewaehltesGesetz));
  }, [ausgewaehltesGesetz, aktionenGesperrt, onExportieren]);
  const handleLoeschen = useCallback(() => {
    if (!ausgewaehltesGesetz || aktionenGesperrt) return;
    void loesche(referenzVon(ausgewaehltesGesetz)).then((ausgefuehrt) => {
      if (ausgefuehrt) setAuswahlSchluessel(null);
    });
  }, [ausgewaehltesGesetz, aktionenGesperrt, loesche, setAuswahlSchluessel]);
  useEffect(() => {
    onExportAktionAnmelden(ausgewaehltesGesetz || aktionenGesperrt ? handleExportieren : null);
    return () => onExportAktionAnmelden(null);
  }, [ausgewaehltesGesetz, aktionenGesperrt, handleExportieren, onExportAktionAnmelden]);

  // ---------------------------------------------------------------------------
  // Tastatur-Handler (Chip blockiert Ereignisse via nativeEvent.stopImmediatePropagation
  // während er den Fokus hat – dieser Handler muss das nicht extra prüfen)
  // ---------------------------------------------------------------------------
  useEffect(() => {
    const handler = (e: KeyboardEvent) => {
      const zielTag = e.target && 'tagName' in e.target ? e.target.tagName : null;
      const aktion = bestimmeTastaturAktion({
        taste: e.key,
        metaKey: e.metaKey,
        ctrlKey: e.ctrlKey,
        zielIstInput: zielTag === 'INPUT',
        auswahlSchluessel,
        gefilterteSchluessel: gefiltert.map((g) => gesetzesreferenzSchluessel(g)),
        // Während ein Chip aufnimmt, kümmert sich sein Capture-Listener um alle Tasten
        recordingAktiv: aufnahmeSchluessel !== null,
      });

      switch (aktion.typ) {
        case 'loeschen':
          e.preventDefault();
          handleLoeschen();
          break;
        case 'oeffnen':
          // Ein nativer Button aktiviert sich bei Enter selbst.
          if (zielTag !== 'BUTTON') handleOeffnen();
          break;
        case 'navigieren':
          e.preventDefault();
          if (aktion.neuerSchluessel) setAuswahlSchluessel(aktion.neuerSchluessel);
          break;
        case 'keine':
          break;
      }
    };
    window.addEventListener('keydown', handler);
    return () => window.removeEventListener('keydown', handler);
  }, [
    auswahlSchluessel,
    gefiltert,
    handleOeffnen,
    handleLoeschen,
    aufnahmeSchluessel,
    setAuswahlSchluessel,
  ]);

  // Dateiimport per Drag-and-drop (ZIP oder Einzeldateien) auf die Gesetzesübersicht.
  useEffect(() => {
    let unlisten: (() => void) | undefined;
    let beendet = false;
    void (async () => {
      try {
        const { getCurrentWebview } = await import('@tauri-apps/api/webview');
        const abmelden = await getCurrentWebview().onDragDropEvent((event) => {
          if (event.payload.type === 'over') {
            setDragAktiv(true);
            return;
          }
          if (event.payload.type === 'leave') {
            setDragAktiv(false);
            return;
          }
          if (event.payload.type === 'drop') {
            setDragAktiv(false);
            onDateienAbgelegt(event.payload.paths);
          }
        });
        if (beendet) abmelden();
        else unlisten = abmelden;
      } catch (fehler) {
        console.error('Drag&Drop-Import konnte nicht eingerichtet werden:', fehler);
      }
    })();
    return () => {
      beendet = true;
      unlisten?.();
    };
  }, [onDateienAbgelegt]);

  const gesetzZeilen: ReactElement[] = gefiltert.map((gesetz) => {
    const schluessel = gesetzesreferenzSchluessel(gesetz);
    return (
      <Gesetzeszeile
        key={schluessel}
        gesetz={gesetz}
        titel={unterscheidbarerTitel(gesetz)}
        aktiv={schluessel === auswahlSchluessel}
        mausDarueber={schluessel === hoverSchluessel}
        andereAufnahmeAktiv={aufnahmeSchluessel !== null && aufnahmeSchluessel !== schluessel}
        kurzbefehl={gesetzeskurzbefehle[schluessel] ?? null}
        onSelektieren={() => setAuswahlSchluessel(schluessel)}
        onOeffnen={() => handleOeffnen(gesetz)}
        onHover={(aktiv) => setHoverSchluessel(aktiv ? schluessel : null)}
        aufnahme={aufnahme?.schluessel === schluessel ? aufnahme : null}
        onAufnahmeStart={() => {
          const vorschlag = schlageGesetzeskurzbefehlVor(
            gesetz.kurztitel,
            schluessel,
            gesetzeskurzbefehle,
            plattform,
          );
          setAufnahme({
            fusszeile: aufnahmeFusszeile,
            aktionen: aufnahmeAktionen,
            schluessel,
            beispiel: vorschlag ? gesetzeskurzbefehlAlsText(vorschlag, plattform) : null,
          });
        }}
        onAufnahmeStop={() => setAufnahme((vorher) => (vorher === aufnahme ? null : vorher))}
        onGesetzeskurzbefehleGeaendert={onGesetzeskurzbefehleGeaendert}
      />
    );
  });

  const buttonsDeaktiviert = !ausgewaehltesGesetz || aktionenGesperrt;
  const aktionsButtonStil = {
    ...buttonRollen.sekundaerKompakt(!aufnahme && buttonsDeaktiviert),
    display: 'inline-flex',
    flexShrink: 0,
    alignItems: 'center',
    gap: abstandRollen.kompakt,
  };

  return (
    <OverlayRahmen onSchliessen={onSchliessen} breite={OVERLAY_BREITE_GROSS}>
      {/* Titelzeile + eigene Suchzeile darunter – beide flexShrink:0, bleiben
            beim Scrollen der darunterliegenden Liste stehen (siehe Absprache:
            Suchfeld nicht mehr Teil der Titelzeile). */}
      <div style={{ flexShrink: 0 }}>
        <OverlayKopfzeile icon={Books} titel="Gesetze verwalten" />
        <div
          style={{ padding: overlayKopfPadding(uiFaktor), borderBottom: '1px solid var(--rahmen)' }}
        >
          <Suchfeld
            inputRef={sucheRef}
            value={suchtext}
            onChange={setSuchtext}
            beschriftung="Gesetze suchen"
            platzhalter="Suchen …"
          />
          <TextAnzeige element="div" text={anzahltext} style={textRollen.hinweistext} />
        </div>
      </div>

      {/* Liste */}
      <UeberlagerterScrollbereich beschriftung="Gesetzesübersicht">
        <>
          {gefiltert.length === 0 ? (
            <div
              style={{
                padding: `${pxSkaliert(24, uiFaktor)}px ${pxSkaliert(OVERLAY_AUSSEN_ROH, uiFaktor)}px`,
                ...textRollen.leererZustandText,
                textAlign: 'center',
              }}
            >
              <TextAnzeige text={leerhinweis} />
            </div>
          ) : (
            gesetzZeilen
          )}
        </>
      </UeberlagerterScrollbereich>

      {/* Fußzeile */}
      <div
        style={{
          borderTop: '1px solid var(--rahmen)',
          padding: zeilePadding(uiFaktor),
          flexShrink: 0,
        }}
      >
        <div
          ref={aufnahme ? aufnahmeFusszeile : undefined}
          onMouseDown={(e) => {
            // WebKit fokussiert Buttons beim Mausklick nicht zuverlässig.
            if (aufnahme && e.target instanceof Element && e.target.closest('button')) {
              e.preventDefault();
            }
          }}
          style={{
            ...textRollen.hinweistext,
            display: 'flex',
            flexWrap: 'wrap',
            alignItems: 'center',
            gap: abstandRollen.gross,
          }}
        >
          {aufnahme ? (
            <>
              {gesetzeskurzbefehle[aufnahme.schluessel] ? (
                <button
                  onClick={() => aufnahmeAktionen.current?.loeschen()}
                  style={aktionsButtonStil}
                >
                  <TextAnzeige text="Kurzbefehl löschen" />
                  <Kbd
                    text={tastenkuerzelAnzeige('gesetzesuebersicht-loeschen-ruecktaste', istMac)}
                  />
                </button>
              ) : null}
              <button
                onClick={() => aufnahmeAktionen.current?.abbrechen()}
                style={aktionsButtonStil}
              >
                <TextAnzeige text="Abbrechen" />
                <Kbd text={tastenkuerzelAnzeige('overlays-schliessen', istMac)} />
              </button>
            </>
          ) : (
            <>
              <button
                disabled={buttonsDeaktiviert}
                onClick={() => handleOeffnen()}
                style={aktionsButtonStil}
              >
                <TextAnzeige text="Öffnen" />
                <Kbd text={tastenkuerzelAnzeige('gesetzesuebersicht-oeffnen', istMac)} />
              </button>
              <button
                disabled={buttonsDeaktiviert}
                onClick={handleExportieren}
                style={aktionsButtonStil}
              >
                <TextAnzeige text="Exportieren" />
                <Kbd text={tastenkuerzelAnzeige('gesetzesuebersicht-export', istMac)} />
              </button>
              <button
                disabled={buttonsDeaktiviert}
                onClick={handleLoeschen}
                style={aktionsButtonStil}
              >
                <TextAnzeige text="Löschen" />
                <Kbd
                  text={tastenkuerzelAnzeige('gesetzesuebersicht-loeschen-ruecktaste', istMac)}
                />
              </button>
            </>
          )}
        </div>

        <>
          {!!dragAktiv && (
            <span style={{ ...textRollen.hinweistext }}>
              <TextAnzeige text="Dateien zum Importieren hier loslassen" />
            </span>
          )}
        </>
      </div>
    </OverlayRahmen>
  );
}

// ---------------------------------------------------------------------------
// Kleine Hilfselemente
// ---------------------------------------------------------------------------

function Kbd({ text }: { text: string | number }) {
  const textRollen = useTextRollen();
  const uiFaktor = useUiSkalierungsFaktor();
  return (
    <TextAnzeige
      element="kbd"
      text={text}
      style={{
        ...textRollen.mikrotext,
        padding: badgePadding(uiFaktor),
        borderRadius: pxSkaliert(3, uiFaktor),
        border: '1px solid var(--rahmen)',
        background: 'var(--bg-leiste)',
        fontFamily: 'inherit',
        display: 'inline-flex',
        alignItems: 'center',
        justifyContent: 'center',
        verticalAlign: 'middle',
      }}
    />
  );
}
