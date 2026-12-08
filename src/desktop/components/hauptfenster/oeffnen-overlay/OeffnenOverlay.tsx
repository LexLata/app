// OeffnenOverlay.tsx
// Schnellsuche für Gesetze und Normen – nach OeffnenView.swift modelliert.
// Öffnet sich per Öffnen-Overlay-Tastenkürzel oder Zifferneingabe; Escape schließt.

import {
  OverlayRahmen,
  OVERLAY_BREITE_GROSS,
  OverlayTrennlinie,
} from '@/components/overlay-rahmen/overlay-rahmen.index';
import type { SuchverzeichnisAnzeige } from '@/hooks/useSuchverzeichnis';
import { UeberlagerterScrollbereich } from '@/components/bedienbausteine/scrollbereich/scrollbereich.index';
import { messeAsync } from '@/lib/utils/perfMessung';
import { gesetzesreferenzSchluessel } from '@/lib/domain/gesetz/gesetzesreferenz';
import { useState, useEffect, useLayoutEffect, useRef, useCallback } from 'react';
import {
  SuchleisteKopf,
  SuchleisteKeinErgebnis,
  SuchmodusLeiste,
  VolltextWechselangebot,
} from '@/components/suchanzeige/suchanzeige.index';
import type { GesetzDarstellung, Gesetzesreferenz } from '@/lib/domain/gesetz/gesetzTypes';
import { type Gesetzeskurzbefehl } from '@/lib/persistenz/nutzerdaten/gesetzeskurzbefehlSpeicher';
import type {
  AbschlussMelden,
  Suchimport,
} from '@/hooks/oeffnungssteuerung/oeffnungssteuerung.index';
import {
  OeffnenImportstatus,
  OeffnenSuchhinweise,
  TrefferZeile,
} from '@/components/oeffnen-bausteine/oeffnen-bausteine.index';
import {
  importangebotsziel,
  useOeffnenTreffer,
  useTrefferImport,
  type OeffnenTrefferZeile,
} from '@/hooks/oeffnen-treffer/oeffnen-treffer.index';

// ---------------------------------------------------------------------------
// Props
// ---------------------------------------------------------------------------

/** Gesetzes- und Normsuche. Importangebote öffnet der Aufrufer über die Öffnungssteuerung;
 * Import, Sperrhinweis und Fehler zeigt die Trefferzeile, das Overlay bleibt bis zur Anzeige
 * offen und bedienbar. */
export interface OeffnenOverlayProps {
  gesetze: GesetzDarstellung[];
  suchverzeichnis: SuchverzeichnisAnzeige;
  aktivesGesetz: GesetzDarstellung | null;
  aktivesElementId?: string | null;
  /** Bereits eingetipptes Zeichen, das den Overlay geöffnet hat (z. B. „3") */
  initialInput?: string;
  sucheingabe?: { suchtext: string; setSuchtext: (text: string) => void };
  initialMeldung?: string;
  einfuehrungGesperrt?: boolean;
  onKeineVerbindung?: (keineVerbindung: boolean) => void;
  onSchliessen: () => void;
  /** Fehlt im minimalistischen Modus; dann entfällt die Modusleiste. */
  onVolltextWechseln?: () => void;
  /** Modusleiste sichtbar, aber gesperrt (Einführung). */
  volltextWechselGesperrt?: boolean;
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

export function OeffnenOverlay({
  gesetze,
  suchverzeichnis,
  aktivesGesetz,
  aktivesElementId,
  initialInput = '',
  sucheingabe,
  initialMeldung,
  einfuehrungGesperrt = false,
  onKeineVerbindung,
  onSchliessen,
  onVolltextWechseln,
  volltextWechselGesperrt = false,
  onInstalliertOeffnen,
  onImportangebotOeffnen,
  gesetzeskurzbefehle = {},
}: OeffnenOverlayProps) {
  const [eingehangenUm] = useState(() => (import.meta.env.DEV ? performance.now() : 0));
  useEffect(() => {
    if (!import.meta.env.DEV || initialInput !== '' || typeof requestAnimationFrame !== 'function')
      return;
    let ersterFrame = 0;
    let zweiterFrame = 0;
    void messeAsync(
      'Öffnen-Overlay: erstes Zeichnen der leeren Trefferliste',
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
  const [startMeldung, setStartMeldung] = useState(initialMeldung);
  const [lokalerSuchtext, setLokalenSuchtext] = useState(initialInput);
  const { suchtext, setSuchtext } = sucheingabe ?? {
    suchtext: lokalerSuchtext,
    setSuchtext: setLokalenSuchtext,
  };
  const [markierterIndex, setMarkierterIndex] = useState(0);
  const inputRef = useRef<HTMLInputElement>(null);
  const listeRef = useRef<HTMLDivElement>(null);

  // Schließen verwirft eine laufende Öffnung; ihr Import läuft im Hintergrund zu Ende.
  const importAbbrechenRef = useRef<() => void>(undefined);
  useLayoutEffect(() => () => importAbbrechenRef.current?.(), []);
  // Der Artikelkontext (aktivesElementId) gilt vom Öffnen bis zum Schließen.
  const ermittelt = useOeffnenTreffer({
    suchtext,
    suchverzeichnis,
    aktivesGesetz,
    aktivesElementId,
  });
  const { anfrage, hinweise, waehlbar } = ermittelt;
  const zeilen: OeffnenTrefferZeile[] = ermittelt.zeilen;
  const trefferImport = useTrefferImport(zeilen.map((zeile) => zeile.schluessel));

  useEffect(() => {
    if (suchtext !== initialInput) setStartMeldung(undefined);
  }, [suchtext, initialInput]);

  // Eine neue Eingabe verwirft einen angezeigten Importfehler samt Verbindungshinweis;
  // ein laufender Import bleibt in seiner Zeile sichtbar.
  const { eingabeGeaendert } = trefferImport;
  useEffect(() => {
    eingabeGeaendert();
    onKeineVerbindung?.(false);
  }, [suchtext, eingabeGeaendert, onKeineVerbindung]);

  const schliessen = useCallback(() => {
    onKeineVerbindung?.(false);
    onSchliessen();
  }, [onKeineVerbindung, onSchliessen]);

  const wechselGesperrt = volltextWechselGesperrt || einfuehrungGesperrt || trefferImport.laeuft;
  const wechsel = wechselGesperrt ? undefined : onVolltextWechseln;
  const wechselangebot =
    hinweise.keinTreffer && !startMeldung && !trefferImport.statusmeldung ? wechsel : undefined;
  const trefferzahl = zeilen.length;

  // Fokus beim Öffnen setzen
  useLayoutEffect(() => {
    inputRef.current?.focus();
    const len = inputRef.current?.value.length ?? 0;
    inputRef.current?.setSelectionRange(len, len);
  }, []);

  // Auswahl zurücksetzen beim Tippen
  useEffect(() => {
    setMarkierterIndex(0);
  }, [suchtext]);

  const gueltigerIndex = Math.max(0, Math.min(markierterIndex, trefferzahl - 1));
  // Auch die leere Zwischenliste verwirft eine inzwischen entfallene Position.
  useEffect(() => {
    setMarkierterIndex((index) => Math.max(0, Math.min(index, trefferzahl - 1)));
  }, [trefferzahl]);

  // Markiertes Element in den sichtbaren Bereich scrollen
  useEffect(() => {
    if (!listeRef.current) return;
    const el = listeRef.current.querySelector<HTMLElement>(`[data-idx="${gueltigerIndex}"]`);
    el?.scrollIntoView?.({ block: 'nearest' });
  }, [gueltigerIndex, zeilen]);

  const { waehle } = trefferImport;
  const oeffneMarkiert = useCallback(
    (neuerTab: boolean, auswahlIndex = gueltigerIndex) => {
      // Das Eingabefeld kann bereits neuer sein als die noch gerenderte Trefferliste.
      if (inputRef.current && inputRef.current.value !== suchtext) return;
      if (wechselangebot) {
        wechselangebot();
        return;
      }
      const zeile = zeilen[auswahlIndex];
      const treffer_ = zeile?.treffer;
      if (!treffer_ || !waehlbar(treffer_)) return;
      const tab = neuerTab && !einfuehrungGesperrt;

      if (treffer_.art === 'installiert') {
        schliessen();
        onInstalliertOeffnen(treffer_.gesetzesreferenz, treffer_.norm?.xmlId, tab);
        return;
      }
      const { gesetzesreferenz, suche } = importangebotsziel(treffer_, anfrage);
      // Die Wahl eines anderen Treffers löst die laufende Öffnung ab (Öffnungssteuerung).
      waehle(
        { schluessel: zeile.schluessel, kurztitel: gesetzesreferenz.kurztitel, suche },
        (auftrag) => {
          importAbbrechenRef.current = onImportangebotOeffnen(
            gesetzesreferenz,
            {
              ...auftrag,
              suche,
              fehlerZeigen: (fehler) => {
                auftrag.fehlerZeigen(fehler);
                onKeineVerbindung?.(fehler.keineVerbindung);
              },
              melden: (erfolg, grund) => {
                auftrag.melden(erfolg, grund);
                if (erfolg || grund === 'normziel') schliessen();
              },
            },
            tab,
          );
        },
      );
    },
    [
      zeilen,
      suchtext,
      wechselangebot,
      waehlbar,
      waehle,
      anfrage,
      gueltigerIndex,
      schliessen,
      onKeineVerbindung,
      onInstalliertOeffnen,
      onImportangebotOeffnen,
      einfuehrungGesperrt,
    ],
  );

  // Tastatursteuerung
  useEffect(() => {
    const handler = (e: KeyboardEvent) => {
      if (e.defaultPrevented || e.isComposing || e.key === 'Process') return;
      if (e.target instanceof window.HTMLButtonElement) return;
      switch (e.key) {
        case 'ArrowUp':
          e.preventDefault();
          setMarkierterIndex((i) => Math.max(0, Math.min(i, trefferzahl - 1) - 1));
          break;
        case 'ArrowDown':
          e.preventDefault();
          setMarkierterIndex((i) => Math.max(0, Math.min(trefferzahl - 1, i + 1)));
          break;
        case 'Enter':
          e.preventDefault();
          oeffneMarkiert(e.metaKey || e.ctrlKey);
          break;
      }
    };
    window.addEventListener('keydown', handler);
    return () => window.removeEventListener('keydown', handler);
  }, [oeffneMarkiert, trefferzahl]);

  return (
    <OverlayRahmen
      onSchliessen={schliessen}
      breite={OVERLAY_BREITE_GROSS}
      variante="suche"
      kannSchliessen={!einfuehrungGesperrt}
    >
      <>
        <SuchleisteKopf
          inputRef={inputRef}
          mitModusleiste={!!onVolltextWechseln}
          dataEinfuehrungZiel="oeffnen-eingabe"
          value={suchtext}
          onChange={setSuchtext}
          platzhalter="Gesetz oder Norm eingeben …"
        />

        {!!onVolltextWechseln && (
          <SuchmodusLeiste
            aktiv="oeffnen"
            onModusWechseln={onVolltextWechseln}
            deaktiviert={wechselGesperrt}
          />
        )}

        {!!startMeldung && <SuchleisteKeinErgebnis text={startMeldung} />}
        <OeffnenImportstatus meldung={trefferImport.statusmeldung} />

        {/* ── Ergebnisliste ── */}
        <OeffnenSuchhinweise hinweise={hinweise} />
        {trefferzahl > 0 && (
          <UeberlagerterScrollbereich ref={listeRef} beschriftung="Gesetz oder Norm öffnen">
            <>
              {zeilen.map(({ treffer: treffer_, schluessel: key }, idx) => {
                // Normauflösung/Gesetzeskurzbefehl-Anzeige gibt es nur für installierte
                // Treffer – bei Importangeboten ist die Normstruktur erst nach dem
                // Import bekannt; sie zeigen daher keine Normnummer.
                const gesetz = treffer_.art === 'installiert' ? treffer_.gesetzesreferenz : null;
                const ziel = treffer_.art === 'installiert' ? treffer_.norm : undefined;
                const zielBez = ziel?.bezeichnung;
                // Gesetzeskurzbefehl nur bei reiner Gesetzeseingabe (ohne Norm/Erwägungsgrund) anzeigen
                const zeigeKurzbefehl =
                  gesetz && anfrage.normNummer === null && anfrage.erwaegungsgrundNummer === null
                    ? (gesetzeskurzbefehle[gesetzesreferenzSchluessel(gesetz)] ?? null)
                    : null;
                const importzeile = trefferImport.zeile(key);
                return (
                  <div key={key}>
                    <TrefferZeile
                      idx={idx}
                      treffer={treffer_}
                      markiert={idx === gueltigerIndex}
                      wirdImportiert={importzeile.wirdImportiert}
                      hinweis={importzeile.hinweis}
                      fehler={importzeile.fehler}
                      zielnorm={zielBez}
                      artikelNummer={ziel?.artikelNummer ?? undefined}
                      kurzbefehl={zeigeKurzbefehl}
                      onClick={() => {
                        setMarkierterIndex(idx);
                        oeffneMarkiert(false, idx);
                      }}
                      onMausBewegung={() => setMarkierterIndex(idx)}
                    />
                    {/* Randständige Trennlinie zwischen Trefferzeilen (KEIN
                        marginLeft – vorher versehentlich eingerückt, sodass
                        sie erst auf Höhe des Texts statt am Overlayrand
                        begann, siehe Bugreport). */}
                    {idx < trefferzahl - 1 && <OverlayTrennlinie />}
                  </div>
                );
              })}
            </>
          </UeberlagerterScrollbereich>
        )}

        {/* ── Kein Ergebnis ── */}
        {wechselangebot ? (
          <UeberlagerterScrollbereich ref={listeRef} beschriftung="Gesetz oder Norm öffnen">
            <VolltextWechselangebot suchtext={suchtext} markiert onWechseln={wechselangebot} />
          </UeberlagerterScrollbereich>
        ) : hinweise.keinTreffer ? (
          <SuchleisteKeinErgebnis
            text="Kein Treffer"
            hinweis="Ggf. App oder Importindex aktualisieren"
          />
        ) : null}
      </>
    </OverlayRahmen>
  );
}
