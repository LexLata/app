// Ermittelt die sichtbaren Aktualisierungskandidaten und die Steuervorgaben für beide Oberflächen.
import { vergleicheNachKurztitelUndNormgeber } from '@/lib/domain/gesetz/kurztitelVergleich';
import { hatImportindex } from '@/lib/domain/gesetz/normgeber';
import { istVorAktualisierungGeschuetzt } from '@/lib/domain/gesetz/gesetzInfos';
import { useState, useEffect, useEffectEvent, useRef } from 'react';
import { gesetzesreferenzSchluessel } from '@/lib/domain/gesetz/gesetzesreferenz';
import type { LesbarerSuchverzeichniseintrag } from '@/lib/domain/app/oeffnen/oeffnen.index';
import {
  ermittleAktualisierbareGesetze,
  type AktualisierbareGesetzeErgebnis,
  ermittleFruehesteQuellabrufzeit,
  filtereAktualisierungskandidaten,
} from '@/lib/import/gesetzesimport/gesetzesimport.index';
import type { Aktualisierungssteuerung } from '@/hooks/aktualisierung/aktualisierung.index';
import { useEinstellung } from '@/hooks/einstellungen/useEinstellung';
import { einstellungen } from '@/lib/einstellungen/einstellungen.index';
import type { Datenbankwahl } from './AktualisierenWegwahl';

/** Ab dieser Zahl ungeschützter Gesetze warnt die Ansicht vor einer Sammelaktion ohne Datenbank. */
const DIREKTWARNUNG_AB = 20;

export function useAktualisierungsansicht(
  gesetze: LesbarerSuchverzeichniseintrag[],
  wirdVorbereitet: boolean,
  steuerung: Aktualisierungssteuerung,
  suchtext: string,
) {
  const { zeilen, laeuft } = steuerung;
  const laufendeGesetze = Object.values(zeilen).flatMap((zustand) =>
    'laedt' in zustand ? [zustand.laedt] : [],
  );
  const bestand = new Set(gesetze.map(gesetzesreferenzSchluessel));
  const gesetzesmenge = JSON.stringify([...bestand].sort());
  const generation = useRef(0);
  const [hakenGesetzt, setHakenGesetzt] = useState(true);
  const [datenbankVerwenden] = useEinstellung(einstellungen.datenbankVerwenden);
  const ueberDatenbank = datenbankVerwenden && hakenGesetzt;
  /** Bei ausgeschalteter LexLata-Datenbank kein Haken; die Direktwarnung bleibt. */
  const datenbankwahl: Datenbankwahl | undefined = datenbankVerwenden
    ? { ueberDatenbank, onChange: setHakenGesetzt }
    : undefined;
  const [ermittlung, setErmittlung] = useState<{
    menge: string;
    ergebnis: AktualisierbareGesetzeErgebnis | null;
    abgeschlossen: boolean;
  }>({ menge: gesetzesmenge, ergebnis: null, abgeschlossen: false });
  if (ermittlung.menge !== gesetzesmenge) {
    setErmittlung({ ...ermittlung, menge: gesetzesmenge, abgeschlossen: false });
  }
  const ermittle = useEffectEvent(() => ermittleAktualisierbareGesetze(gesetze));
  useEffect(() => {
    const aktuell = ++generation.current;
    let aktiv = true;
    void ermittle().then((ergebnis) => {
      if (!aktiv || generation.current !== aktuell) return;
      setErmittlung({ menge: gesetzesmenge, ergebnis, abgeschlossen: true });
    });
    return () => {
      aktiv = false;
    };
  }, [gesetzesmenge]);
  const wirdErmittelt = ermittlung.menge !== gesetzesmenge || !ermittlung.abgeschlossen;
  const ergebnis = ermittlung.ergebnis;
  const kandidaten = angezeigteGesetze(gesetze, ergebnis, laufendeGesetze, wirdErmittelt);
  const anzahl = ergebnis?.art === 'ermittelt' ? ergebnis.nichtImImportindex.length : 0;
  const hinweis = importindexHinweis(anzahl);

  const { treffer, beschriftung } = filtereAktualisierungskandidaten(kandidaten, suchtext);
  const aktionenGesperrt = wirdVorbereitet || wirdErmittelt || ergebnis?.art !== 'ermittelt';
  const sammelaktionGesperrt = aktionenGesperrt || laeuft || treffer.length === 0;
  const listenstand = ermittleListenstand(kandidaten.length, laeuft, wirdVorbereitet, ergebnis);

  const ungeschuetzte = kandidaten.filter(
    (gesetz) =>
      bestand.has(gesetzesreferenzSchluessel(gesetz)) && !istVorAktualisierungGeschuetzt(gesetz),
  );
  const zuletztGeprueft = ermittleFruehesteQuellabrufzeit(ungeschuetzte);
  const direktwarnung =
    !ueberDatenbank &&
    treffer.filter((gesetz) => !istVorAktualisierungGeschuetzt(gesetz)).length >= DIREKTWARNUNG_AB;

  return {
    treffer,
    beschriftung,
    hinweis,
    aktionenGesperrt,
    sammelaktionGesperrt,
    listenstand,
    zuletztGeprueft,
    datenbankwahl,
    direktwarnung,
    /** Startet die Sammelaktion für die aktuellen Treffer mit dem gewählten Weg. */
    alleStarten: () => steuerung.gesammeltStarten(treffer, { ueberDatenbank }),
  };
}
function ermittleListenstand(
  anzahl: number,
  laeuft: boolean,
  wirdVorbereitet: boolean,
  ergebnis: AktualisierbareGesetzeErgebnis | null,
): 'liste' | 'vorbereitung' | 'indexfehler' | 'leer' | 'wartet' {
  if (laeuft) return 'liste';
  if (anzahl === 0 && wirdVorbereitet) return 'vorbereitung';
  if (ergebnis?.art === 'importindexNichtLesbar') return 'indexfehler';
  if (anzahl > 0) return 'liste';
  return ergebnis ? 'leer' : 'wartet';
}

/** Aktuelle Darstellungen haben Vorrang; entfernte Zeilen bleiben bis zum Ergebnis bzw. Abschluss sichtbar.
 * Bis zum Ergebnis der Importindexprüfung gelten alle Gesetze mit Importindex-Normgeber als Kandidaten.
 * Die Liste ist alphabetisch nach Kurztitel und Normgeber geordnet. */
function angezeigteGesetze(
  gesetze: LesbarerSuchverzeichniseintrag[],
  ergebnis: AktualisierbareGesetzeErgebnis | null,
  laufendeGesetze: LesbarerSuchverzeichniseintrag[],
  wirdErmittelt: boolean,
): LesbarerSuchverzeichniseintrag[] {
  const bisherige = ergebnis?.art === 'ermittelt' ? ergebnis.kandidaten : [];
  const referenzen = new Set(bisherige.map(gesetzesreferenzSchluessel));
  const auswahl = wirdErmittelt
    ? [...bisherige, ...gesetze.filter((gesetz) => hatImportindex(gesetz.normgeber))]
    : gesetze.filter((gesetz) => referenzen.has(gesetzesreferenzSchluessel(gesetz)));
  const aktuelle = new Map(gesetze.map((gesetz) => [gesetzesreferenzSchluessel(gesetz), gesetz]));
  return [
    ...new Map(
      [...auswahl, ...laufendeGesetze].map((gesetz) => {
        const schluessel = gesetzesreferenzSchluessel(gesetz);
        return [schluessel, aktuelle.get(schluessel) ?? gesetz];
      }),
    ).values(),
  ].sort(vergleicheNachKurztitelUndNormgeber);
}

function importindexHinweis(anzahl: number) {
  return anzahl === 0
    ? undefined
    : anzahl === 1
      ? '1 Gesetz steht nicht im Importindex und wird deshalb nicht aktualisiert.'
      : `${anzahl} Gesetze stehen nicht im Importindex und werden deshalb nicht aktualisiert.`;
}
