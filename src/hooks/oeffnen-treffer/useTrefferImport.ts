// Importzustand je Trefferzeile der Öffnen-Ansichten: Ladesymbol, Sperrhinweis,
// Fehler mit Wiederholung und Statusmeldung für Bildschirmleser.
import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { bannerAktualisieren, bannerSchliessen, zeigeBanner } from '@/lib/banner/banner.index';
import type {
  AbschlussMelden,
  Importanzeige,
  Oeffnungsfehleranzeige,
  Suchauftrag,
} from '@/hooks/oeffnungssteuerung/oeffnungssteuerung.index';
import type { Gesetzesreferenz } from '@/lib/domain/gesetz/gesetzTypes';
import type { SucheTreffer, Suchanfrage } from '@/lib/domain/app/oeffnen/oeffnen.index';

/** Gesetz und Suchauftrag zur Öffnung eines Importangebots. */
export function importangebotsziel(
  treffer: Extract<SucheTreffer, { art: 'index' }>,
  anfrage: Suchanfrage,
): { gesetzesreferenz: Gesetzesreferenz; suche: Suchauftrag } {
  return {
    gesetzesreferenz: {
      kurztitel: treffer.eintrag.kurztitel,
      normgeber: treffer.eintrag.normgeber ?? treffer.quelle,
    },
    suche: {
      anfrage: treffer.egSuchname ? { ...anfrage, egSuchname: treffer.egSuchname } : anfrage,
      ...(treffer.gefundenUeber ? { gefundenUeber: treffer.gefundenUeber } : {}),
      abrufkennung: treffer.eintrag.abrufkennung,
    },
  };
}

/** Rückmeldungen für den Öffnungsauftrag der gewählten Zeile. */
type TrefferImportauftrag = Required<Importanzeige> & { melden: AbschlussMelden };

/** Gewähltes Importangebot: Zeile der Trefferliste und gewünschtes Ziel. */
export interface TrefferImportwahl {
  /** Zeilenschlüssel; bestimmt nur die Anzeige. */
  schluessel: string;
  kurztitel: string;
  /** Suchauftrag mit Normeingabe; bestimmt zusammen mit der Zeile das gewählte Ziel. */
  suche: Suchauftrag;
}

interface TrefferImportzeile {
  wirdImportiert: boolean;
  /** Zweite Zeile: Warten auf ein anderswo gerade gespeichertes Gesetz. */
  hinweis?: string;
  /** Zweite Zeile: Fehler der Öffnung. */
  fehler?: string;
}

interface Zustand {
  /** Unterscheidet Auswahlen; Rückmeldungen älterer Auswahlen werden verworfen. */
  auswahl: number;
  schluessel: string;
  /** Identität des gewählten Ziels (Zeile und Normeingabe). */
  ziel: string;
  kurztitel: string;
  phase: 'ausgewaehlt' | 'importiert' | 'wartet' | 'fehler';
  fehler?: Oeffnungsfehleranzeige;
}

const importText = (kurztitel: string) => `„${kurztitel}" wird importiert …`;
const sperrText = (kurztitel: string) =>
  `„${kurztitel}" wird gerade an anderer Stelle gespeichert. Es wird danach geöffnet …`;
const zielkennung = ({ schluessel, suche }: TrefferImportwahl) =>
  JSON.stringify([schluessel, suche]);

/** sichtbareSchluessel: Zeilen der aktuellen Trefferliste. Ein Fehler einer
 * ausgefilterten Zeile erscheint als Banner, bis Schließen oder eine neue Wahl ihn verwirft. */
export function useTrefferImport(sichtbareSchluessel: readonly string[]) {
  const [zustand, setZustand] = useState<Zustand>();
  // Synchroner Stand für Rückmeldungen, die vor dem nächsten Rendern eintreffen.
  const stand = useRef<Zustand | undefined>(undefined);
  const zaehler = useRef(0);
  const sichtbar = useRef(sichtbareSchluessel);
  const fehlerbanner = useRef<string | undefined>(undefined);
  useLayoutEffect(() => {
    sichtbar.current = sichtbareSchluessel;
  });
  const bannerVerwerfen = useCallback(() => {
    if (fehlerbanner.current) bannerSchliessen(fehlerbanner.current);
    fehlerbanner.current = undefined;
  }, []);
  const setzen = useCallback((neu: Zustand | undefined) => {
    stand.current = neu;
    setZustand(neu);
  }, []);
  // Schließen der Ansicht verwirft Anzeige und Rückmeldungen offener Auswahlen.
  useEffect(
    () => () => {
      stand.current = undefined;
      bannerVerwerfen();
    },
    [bannerVerwerfen],
  );

  const waehle = useCallback(
    function waehleZiel(wahl: TrefferImportwahl, starten: (auftrag: TrefferImportauftrag) => void) {
      const { schluessel, kurztitel } = wahl;
      const ziel = zielkennung(wahl);
      const bisher = stand.current;
      if (bisher?.ziel === ziel && !bisher.fehler?.wiederholbar) return;
      bannerVerwerfen();
      const auswahl = ++zaehler.current;
      // Eine geänderte Normeingabe derselben Zeile ersetzt den Auftrag; der Quellenabruf
      // bleibt geteilt, das Ladesymbol daher stehen.
      const laeuftWeiter =
        bisher?.schluessel === schluessel &&
        (bisher.phase === 'importiert' || bisher.phase === 'wartet');
      setzen({
        auswahl,
        schluessel,
        ziel,
        kurztitel,
        phase: laeuftWeiter ? bisher.phase : 'ausgewaehlt',
      });
      const fortschreiben = (aenderung: Partial<Zustand> | undefined) => {
        const aktuell = stand.current;
        if (aktuell?.auswahl !== auswahl) return;
        setzen(aenderung && { ...aktuell, ...aenderung });
      };
      starten({
        ohneFortschrittsbanner: true,
        importBeginnt: () => fortschreiben({ phase: 'importiert' }),
        beiWartenAufSperre: () => fortschreiben({ phase: 'wartet' }),
        fehlerZeigen: (fehler) => {
          if (stand.current?.auswahl !== auswahl) return;
          fortschreiben({ phase: 'fehler', fehler });
          if (sichtbar.current.includes(schluessel)) return;
          const id = zeigeBanner({ art: 'vorgangsfortschritt', text: fehler.text, typ: 'warnung' });
          fehlerbanner.current = id;
          if (!fehler.wiederholbar) return;
          const wiederholen = () => {
            if (fehlerbanner.current !== id) return;
            setzen(undefined);
            waehleZiel(wahl, starten);
          };
          bannerAktualisieren(id, { aktion: { label: 'Erneut versuchen', onClick: wiederholen } });
        },
        melden: () => {
          if (stand.current?.phase !== 'fehler') fortschreiben(undefined);
        },
      });
    },
    [setzen, bannerVerwerfen],
  );

  const zeile = (schluessel: string): TrefferImportzeile => {
    if (zustand?.schluessel !== schluessel) return { wirdImportiert: false };
    return {
      wirdImportiert: zustand.phase === 'importiert' || zustand.phase === 'wartet',
      ...(zustand.phase === 'wartet' ? { hinweis: sperrText(zustand.kurztitel) } : {}),
      ...(zustand.fehler ? { fehler: zustand.fehler.text } : {}),
    };
  };

  let statusmeldung = '';
  if (zustand?.phase === 'importiert') statusmeldung = importText(zustand.kurztitel);
  else if (zustand?.phase === 'wartet') statusmeldung = sperrText(zustand.kurztitel);
  else if (zustand?.fehler) statusmeldung = zustand.fehler.text;

  /** Verwirft die Anzeige, etwa bei Wahl eines installierten Treffers oder beim Schließen. */
  const zuruecksetzen = useCallback(() => {
    bannerVerwerfen();
    setzen(undefined);
  }, [setzen, bannerVerwerfen]);
  /** Eine neue Eingabe löscht einen Fehler in der Zeile; ein laufender Import und ein
   * Fehlerbanner bleiben sichtbar. */
  const eingabeGeaendert = useCallback(() => {
    if (stand.current?.phase === 'fehler') setzen(undefined);
  }, [setzen]);

  return {
    waehle,
    zeile,
    statusmeldung,
    laeuft: zustand !== undefined && zustand.phase !== 'fehler',
    zuruecksetzen,
    eingabeGeaendert,
  };
}
