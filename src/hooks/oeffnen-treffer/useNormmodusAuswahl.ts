// Gemeinsame Trefferauswahl des Normmodus (Desktop und Mobile): Vorschläge, Importzustand,
// Startmeldung, Wechselangebot, Markierung und Aktivierung einer Zeile. Tastatur, Scroll und
// Zielaktionen (Schließen, neuer Tab, Tastatur ausblenden) bleiben beim Plattformadapter.
import { useLayoutEffect, useRef, useState, type RefObject } from 'react';
import type {
  AbschlussMelden,
  Importanzeige,
  Suchimport,
} from '@/hooks/oeffnungssteuerung/oeffnungssteuerung.index';
import type { Gesetzesreferenz } from '@/lib/domain/gesetz/gesetzTypes';
import type { SucheTreffer, Suchanfrage } from '@/lib/domain/app/oeffnen/oeffnen.index';
import { useZeilenmarkierung } from '@/hooks/suchsteuerung/suchsteuerung.index';
import { useOeffnenTreffer } from './useOeffnenTreffer';
import { importangebotsziel, useTrefferImport } from './useTrefferImport';

type Eingaben = Parameters<typeof useOeffnenTreffer>[0];

interface NormmodusAuswahlEingaben extends Eingaben {
  /** Eingabefeld; ist es neuer als die gerenderte Trefferliste, bleibt die Aktivierung aus. */
  inputRef: RefObject<HTMLInputElement | null>;
  /** Meldung der Vorbelegung; gilt bis zur ersten Eingabeänderung. */
  startMeldung?: string;
  /** Fehlt ohne Moduswahl; dann entfällt das Wechselangebot. */
  onVolltextWechseln?: () => void;
  /** Wechsel gesperrt (etwa Einführung oder inaktive Ebene); ein laufender Import sperrt stets. */
  wechselGesperrt: boolean;
  /** Meldet, ob ein Import läuft. */
  onImportLaeuft?: (laeuft: boolean) => void;
  /** Zielaktion für einen installierten Treffer. */
  onInstalliert: (
    treffer: Extract<SucheTreffer, { art: 'installiert' }>,
    anfrage: Suchanfrage,
    neuerTab: boolean,
  ) => void;
  /** Zielaktion für ein Importangebot; die Rückmeldungen steuern die Trefferzeile. */
  onImportangebot: (
    referenz: Gesetzesreferenz,
    suchimport: Suchimport & Required<Importanzeige> & { melden: AbschlussMelden },
    neuerTab: boolean,
  ) => void;
}

export function useNormmodusAuswahl({
  inputRef,
  startMeldung: anfaenglicheMeldung,
  onVolltextWechseln,
  wechselGesperrt,
  onImportLaeuft,
  onInstalliert,
  onImportangebot,
  ...eingaben
}: NormmodusAuswahlEingaben) {
  const { suchtext } = eingaben;
  const [startMeldung, setStartMeldung] = useState(anfaenglicheMeldung);
  const { anfrage, zeilen, hinweise, waehlbar } = useOeffnenTreffer(eingaben);
  const trefferImport = useTrefferImport(zeilen.map((zeile) => zeile.schluessel));

  // Eine Eingabeänderung beendet die Startmeldung; ein laufender Import bleibt in seiner Zeile
  // sichtbar, ein angezeigter Fehler entfällt.
  const letzterSuchtext = useRef(suchtext);
  const { eingabeGeaendert, laeuft: importLaeuft } = trefferImport;
  useLayoutEffect(() => {
    if (letzterSuchtext.current === suchtext) return;
    letzterSuchtext.current = suchtext;
    setStartMeldung(undefined);
    eingabeGeaendert();
  }, [suchtext, eingabeGeaendert]);
  useLayoutEffect(() => {
    onImportLaeuft?.(importLaeuft);
  }, [importLaeuft, onImportLaeuft]);
  useLayoutEffect(() => () => onImportLaeuft?.(false), [onImportLaeuft]);

  const wechsel = wechselGesperrt || importLaeuft ? undefined : onVolltextWechseln;
  const wechselangebot =
    hinweise.keinTreffer && !startMeldung && !trefferImport.statusmeldung ? wechsel : undefined;
  // Das Wechselangebot ist die einzige Zeile einer leeren Liste.
  const markierung = useZeilenmarkierung(
    wechselangebot ? [WECHSELANGEBOT] : zeilen.map((zeile) => zeile.schluessel),
    { neubeginn: suchtext },
  );

  /** Aktiviert die Zeile (bzw. das Wechselangebot), sofern die Liste zur Eingabe passt;
   * neuerTab reicht der Adapter an seine Zielaktion durch. */
  function aktiviere(index: number, neuerTab = false) {
    if (inputRef.current && inputRef.current.value !== suchtext) return;
    if (wechselangebot) {
      wechselangebot();
      return;
    }
    const zeile = zeilen[index];
    if (!zeile || !waehlbar(zeile.treffer)) return;
    const treffer = zeile.treffer;
    if (treffer.art === 'installiert') {
      trefferImport.zuruecksetzen();
      onInstalliert(treffer, anfrage, neuerTab);
      return;
    }
    const { gesetzesreferenz, suche } = importangebotsziel(treffer, anfrage);
    // Die Wahl eines anderen Treffers löst die laufende Öffnung ab (Öffnungssteuerung).
    trefferImport.waehle(
      { schluessel: zeile.schluessel, kurztitel: gesetzesreferenz.kurztitel, suche },
      (auftrag) => onImportangebot(gesetzesreferenz, { ...auftrag, suche }, neuerTab),
    );
  }

  return {
    anfrage,
    zeilen,
    hinweise,
    startMeldung,
    wechselangebot,
    /** Importanzeige einer Zeile und Statusmeldung für Bildschirmleser. */
    importzeile: trefferImport.zeile,
    statusmeldung: trefferImport.statusmeldung,
    aktiviere,
    /** Markierte Zeile (bzw. 0 für das Wechselangebot); -1 bei leerer Liste. */
    markierterIndex: markierung.markierterIndex,
    markiere: markierung.markiere,
    verschiebeMarkierung: markierung.verschiebe,
  };
}

const WECHSELANGEBOT = '\u0000wechselangebot';

/** Ergebnis von useNormmodusAuswahl für die gemeinsame Ergebnisliste. */
export type NormmodusAuswahl = ReturnType<typeof useNormmodusAuswahl>;
