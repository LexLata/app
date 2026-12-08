// Suchbestand aus der Datei; Hintergrundfortschritt und Fensterereignisse lösen frisches Lesen aus.
import type { Gesetzesreferenz } from '@/lib/domain/gesetz/gesetzTypes';
import { gesetzesreferenzSchluessel } from '@/lib/domain/gesetz/gesetzesreferenz';
import { useCallback, useEffect, useRef, useState } from 'react';
import {
  leseSuchverzeichnis,
  pruefeGesetzExistenz,
  type Suchverzeichnis,
} from '@/lib/persistenz/gesetz/gesetz.index';
import { hoereGlobal } from '@/lib/plattform/fensterkommunikation/fensterkommunikation.index';
import {
  beiSuchverzeichnisVorbereitung,
  holeSuchverzeichnisFortschritt,
  bereiteSuchverzeichnisVor,
} from '@/lib/gesetz-laden/gesetz-laden.index';
import { bereiteInstallierteOeffnenSuchdatenVor } from '@/lib/domain/app/oeffnen/oeffnen.index';
import { meldeSpeicherauskunft } from '@/lib/utils/speicherMessung';

export function useSuchverzeichnisAbgleich(startAbgeschlossen: boolean) {
  useEffect(() => {
    if (startAbgeschlossen) void bereiteSuchverzeichnisVor();
  }, [startAbgeschlossen]);
}

// Platzhalter bis zum ersten Lesen; unterscheidet „noch unbekannt“ von „leer“.
const UNGELESEN: Suchverzeichnis = { abgeglichen: false, eintraege: [] };

function eintragSchluessel({ kurztitel, normgeber }: Suchverzeichnis['eintraege'][number]) {
  if (kurztitel && normgeber) return gesetzesreferenzSchluessel({ kurztitel, normgeber });
}

function ohneGeloeschte(stand: Suchverzeichnis, geloescht: ReadonlyMap<string, Gesetzesreferenz>) {
  if (!geloescht.size) return stand;
  return {
    ...stand,
    eintraege: stand.eintraege.filter(
      (eintrag) => !geloescht.has(eintragSchluessel(eintrag) ?? ''),
    ),
  };
}

export interface SuchverzeichnisAnzeige {
  eintraege: Suchverzeichnis['eintraege'];
  /** Ob der Bestand mindestens einmal gelesen wurde; vorher ist eintraege nur Platzhalter. */
  gelesen: boolean;
  wirdVorbereitet: boolean;
  vorbereitungsText: string;
}

export function useSuchverzeichnis(startAbgeschlossen = true) {
  const [verzeichnis, setVerzeichnis] = useState<Suchverzeichnis>(UNGELESEN);
  const [wirdAktualisiert, setWirdAktualisiert] = useState(true);
  const [fortschritt, setFortschritt] = useState(holeSuchverzeichnisFortschritt);
  // Ein Indexlesevorgang kann noch den Stand vor der bestätigten Löschung liefern.
  const geloeschteReferenzen = useRef(new Map<string, Gesetzesreferenz>());
  const entferneGesetze = useCallback((referenzen: readonly Gesetzesreferenz[]) => {
    for (const referenz of referenzen) {
      geloeschteReferenzen.current.set(gesetzesreferenzSchluessel(referenz), referenz);
    }
    setVerzeichnis((stand) => ohneGeloeschte(stand, geloeschteReferenzen.current));
  }, []);
  useEffect(() => {
    if (!startAbgeschlossen) return;
    let aktiv = true;
    let generation = 0;
    const aktualisiere = () => {
      const angefordert = ++generation;
      setWirdAktualisiert(true);
      setFortschritt(holeSuchverzeichnisFortschritt());
      void leseSuchverzeichnis().then(async (stand) => {
        if (!aktiv || angefordert !== generation) return;
        if (!geloeschteReferenzen.current.size) {
          setVerzeichnis(stand);
          setWirdAktualisiert(false);
          return;
        }
        const schluesselImIndex = new Set(
          stand.eintraege.flatMap((eintrag) => {
            const schluessel = eintragSchluessel(eintrag);
            return schluessel ? [schluessel] : [];
          }),
        );
        await Promise.all(
          [...geloeschteReferenzen.current].map(async ([schluessel, referenz]) => {
            const abgeglichen =
              !schluesselImIndex.has(schluessel) ||
              (await pruefeGesetzExistenz(referenz)) === 'vorhanden';
            if (
              aktiv &&
              angefordert === generation &&
              abgeglichen &&
              geloeschteReferenzen.current.get(schluessel) === referenz
            ) {
              geloeschteReferenzen.current.delete(schluessel);
            }
          }),
        );
        if (aktiv && angefordert === generation) {
          setVerzeichnis(ohneGeloeschte(stand, geloeschteReferenzen.current));
          setWirdAktualisiert(false);
        }
      });
    };
    const abmelden = beiSuchverzeichnisVorbereitung((abschluss, veroeffentlicht) => {
      setFortschritt(holeSuchverzeichnisFortschritt());
      if (abschluss || veroeffentlicht) aktualisiere();
    });
    const geaendert = hoereGlobal('gesetze-geaendert', aktualisiere);
    const geloescht = hoereGlobal('gesetze-geloescht', ({ payload }) => {
      entferneGesetze(payload);
      aktualisiere();
    });
    void Promise.allSettled([geaendert.bereit, geloescht.bereit]).then((anmeldungen) => {
      for (const anmeldung of anmeldungen) {
        if (anmeldung.status === 'rejected')
          console.error('Suchverzeichnislistener fehlgeschlagen:', anmeldung.reason);
      }
      if (aktiv) aktualisiere();
    });
    aktualisiere();
    return () => {
      aktiv = false;
      abmelden();
      geaendert.abmelden();
      geloescht.abmelden();
    };
  }, [entferneGesetze, startAbgeschlossen]);
  // Vorwärmung je Momentaufnahme; unveränderte Einträge treffen den Zwischenspeicher der Öffnen-Suchdaten.
  useEffect(() => {
    if (verzeichnis !== UNGELESEN) bereiteInstallierteOeffnenSuchdatenVor(verzeichnis.eintraege);
  }, [verzeichnis]);
  // Messmodus: Auskunft für speicherbericht(); jede Hookinstanz hält eine eigene Kopie.
  useEffect(
    () =>
      meldeSpeicherauskunft({ art: 'posten', name: 'Suchverzeichnis', liefere: () => verzeichnis }),
    [verzeichnis],
  );
  return {
    eintraege: verzeichnis.eintraege,
    entferneGesetze,
    gelesen: verzeichnis !== UNGELESEN,
    wirdAktualisiert,
    wirdVorbereitet: !verzeichnis.abgeglichen,
    vorbereitungsText: fortschritt
      ? `Gesetzesliste wird vorbereitet … (${fortschritt.erledigt} von ${fortschritt.gesamt})`
      : 'Gesetzesliste wird vorbereitet …',
  } satisfies SuchverzeichnisAnzeige & {
    entferneGesetze: typeof entferneGesetze;
    wirdAktualisiert: boolean;
  };
}
