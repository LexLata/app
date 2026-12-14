// Terminiert die Fälligkeitsprüfung je Hauptfenster und verteilt Desktop-Abschlüsse.
// Fälligkeit, appweite Sperre und Kandidaten entscheidet der regulär automatische Lauf.
import { useEffect, useEffectEvent, useRef, useState } from 'react';
import { emitTo, listen } from '@tauri-apps/api/event';
import type { Aktualisierungssteuerung } from '@/hooks/aktualisierung/aktualisierung.index';
import type { LesbarerSuchverzeichniseintrag } from '@/lib/domain/app/oeffnen/oeffnen.index';
import { gesetzesreferenzSchluessel } from '@/lib/domain/gesetz/gesetzesreferenz';
import {
  abonniereDateiuebernahmen,
  fuehreGezieltePruefungAus,
  fuehreRegulaerenAutomatischenLaufAus,
  leseAutomatischeIntervalle,
  type Dateiuebernahme,
} from '@/lib/import/gesetzesimport/gesetzesimport.index';
import { messeAsync } from '@/lib/utils/perfMessung';

const START_WARTEZEIT_MS = 10_000;
const PRUEF_INTERVALL_MS = 60 * 60 * 1000;
const BANNER_EVENT = 'hintergrund-aktualisierung-abgeschlossen';

interface AbschlussEreignis {
  absender: string;
  abschluss: Parameters<Aktualisierungssteuerung['automatischenAbschlussAnzeigen']>[0];
}

interface UseHintergrundAktualisierungParams {
  startAbgeschlossen: boolean;
  /** Suchverzeichnis abgeglichen: Ein leerer Bestand gilt als bereit. */
  bestandAbgeglichen?: boolean;
  gesetze: LesbarerSuchverzeichniseintrag[];
  steuerung: Aktualisierungssteuerung;
  mobil?: boolean;
}

/** Prüft bei Fensterstart, stündlich und mobil bei Rückkehr in den Vordergrund.
 * Nach Datei-Import prüft es gezielt die übernommenen Gesetze, sobald sie im Bestand
 * stehen und kein Lauf dieses Fensters läuft; ein währenddessen fälliger regulärer
 * Lauf wird danach nachgeholt. Die gezielte Prüfung verschiebt keine Betriebszeitpunkte.
 * Liefert, sobald der erste Durchlauf beendet ist, auch ohne Lauf oder nach Fehler. */
export function useHintergrundAktualisierung({
  gesetze,
  startAbgeschlossen,
  bestandAbgeglichen = false,
  steuerung,
  mobil = false,
}: UseHintergrundAktualisierungParams): boolean {
  const [wartezeitBeendet, setWartezeitBeendet] = useState(false);
  const anfangGeprueft = useRef(false);
  const [ersterDurchlaufBeendet, setErsterDurchlaufBeendet] = useState(false);
  const laufend = useRef<'regulaer' | 'gezielt' | null>(null);
  const regulaerNachholen = useRef(false);
  const uebernahmen = useRef(new Map<string, Dateiuebernahme>());
  // Nach jedem Lauf: nachgeholter regulärer Lauf, sonst ausstehende gezielte Prüfung.
  const [beendeteLaeufe, setBeendeteLaeufe] = useState(0);
  const beendeLauf = () => {
    laufend.current = null;
    setBeendeteLaeufe((anzahl) => anzahl + 1);
  };
  const letzterPrueftermin = useRef<number | null>(null);
  const absender = useRef<string | null>(null);
  const fenster = useRef<AbortController | null>(null);
  const bereit = startAbgeschlossen && (mobil ? bestandAbgeglichen : wartezeitBeendet);

  useEffect(() => {
    if (mobil || !startAbgeschlossen) return;
    const timer = setTimeout(() => setWartezeitBeendet(true), START_WARTEZEIT_MS);
    return () => clearTimeout(timer);
  }, [mobil, startAbgeschlossen]);

  // Schließen oder Entladen des Fensters bricht einen laufenden Lauf ab; kein Weiterbetrieb.
  useEffect(() => {
    const controller = new AbortController();
    fenster.current = controller;
    const abbrechen = () => controller.abort();
    window.addEventListener('pagehide', abbrechen);
    return () => {
      window.removeEventListener('pagehide', abbrechen);
      controller.abort();
    };
  }, []);

  const verteile = useEffectEvent(async (abschluss?: AbschlussEreignis['abschluss']) => {
    if (!abschluss || mobil) return;
    absender.current ??= crypto.randomUUID();
    try {
      await emitTo({ kind: 'Any' }, BANNER_EVENT, { absender: absender.current, abschluss });
    } catch (fehler) {
      console.error(
        'Abschluss der automatischen Aktualisierung konnte nicht verteilt werden:',
        fehler,
      );
    }
  });

  const wegausfuehrung = useEffectEvent(
    (weg: 'datenbank' | 'direkt', gezielt = false) =>
      async (auswahl: LesbarerSuchverzeichniseintrag[], wegsignal: AbortSignal) => {
        const { bericht, anzeige } = await steuerung.automatischStarten(weg, auswahl, wegsignal, {
          gezielt,
        });
        await verteile(anzeige);
        return bericht;
      },
  );

  const pruefe = useEffectEvent(async () => {
    const signal = fenster.current?.signal;
    if (!signal || signal.aborted) return;
    if (laufend.current === 'gezielt') regulaerNachholen.current = true;
    if (!bereit || laufend.current || (mobil && document.visibilityState === 'hidden')) return;
    const jetzt = Date.now();
    if (letzterPrueftermin.current === jetzt) return;
    letzterPrueftermin.current = jetzt;
    laufend.current = 'regulaer';
    // Bei jeder Prüfung neu gelesen: Änderungen aus anderen Fenstern wirken ohne Neustart.
    const { datenbankMs, direktMs } = leseAutomatischeIntervalle();
    try {
      const lauf = await messeAsync('Automatische Aktualisierung', () =>
        fuehreRegulaerenAutomatischenLaufAus({
          gesetze,
          datenbankintervallMs: datenbankMs,
          direktintervallMs: direktMs,
          datenbankweg: wegausfuehrung('datenbank'),
          direktweg: wegausfuehrung('direkt'),
          signal,
        }),
      );
      if (lauf.art === 'koordinationsfehler')
        console.error('Automatische Aktualisierung nicht koordinierbar:', lauf.meldung);
    } catch (fehler) {
      console.error('Automatische Aktualisierung fehlgeschlagen:', fehler);
    } finally {
      beendeLauf();
    }
  });

  const pruefeGezielt = useEffectEvent(async () => {
    const signal = fenster.current?.signal;
    if (!signal || signal.aborted || laufend.current || !uebernahmen.current.size) return;
    const auswahl = gesetze.flatMap((gesetz) => {
      const schluessel = gesetzesreferenzSchluessel(gesetz);
      const uebernahme = uebernahmen.current.get(schluessel);
      if (!uebernahme) return [];
      uebernahmen.current.delete(schluessel);
      // Zeitstempelelemente des übernommenen Inhalts; der Bestand kann noch nachziehen.
      const { quellabrufzeit, quellabrufzeitVorhanden, letzteNeuerungVorhanden } = uebernahme;
      return [{ ...gesetz, quellabrufzeit, quellabrufzeitVorhanden, letzteNeuerungVorhanden }];
    });
    if (!auswahl.length) return;
    const { datenbankMs, direktMs } = leseAutomatischeIntervalle();
    laufend.current = 'gezielt';
    try {
      await fuehreGezieltePruefungAus({
        gesetze: auswahl,
        datenbankintervallMs: datenbankMs,
        direktintervallMs: direktMs,
        datenbankweg: wegausfuehrung('datenbank', true),
        direktweg: wegausfuehrung('direkt', true),
        signal,
      });
    } catch (fehler) {
      console.error('Gezielte Prüfung nach Datei-Import fehlgeschlagen:', fehler);
    } finally {
      beendeLauf();
    }
  });

  useEffect(
    () =>
      abonniereDateiuebernahmen((gesetze) => {
        for (const gesetz of gesetze)
          uebernahmen.current.set(gesetzesreferenzSchluessel(gesetz), gesetz);
        void pruefeGezielt();
      }),
    [],
  );

  useEffect(() => {
    void pruefeGezielt();
  }, [gesetze]);

  useEffect(() => {
    if (!beendeteLaeufe) return;
    if (regulaerNachholen.current) {
      regulaerNachholen.current = false;
      void pruefe();
    } else void pruefeGezielt();
  }, [beendeteLaeufe]);

  useEffect(() => {
    if (!bereit || anfangGeprueft.current) return;
    if (!gesetze.length && !bestandAbgeglichen) return;
    if (mobil || gesetze.length) anfangGeprueft.current = true;
    void pruefe().finally(() => setErsterDurchlaufBeendet(true));
  }, [bereit, gesetze.length, bestandAbgeglichen, mobil]);

  useEffect(() => {
    const timer = setInterval(() => void pruefe(), PRUEF_INTERVALL_MS);
    return () => clearInterval(timer);
  }, []);

  useEffect(() => {
    if (!mobil) return;
    let warSichtbar = document.visibilityState === 'visible';
    const sichtbarkeitGeaendert = () => {
      const sichtbar = document.visibilityState === 'visible';
      const zurueckImVordergrund = sichtbar && !warSichtbar;
      warSichtbar = sichtbar;
      if (zurueckImVordergrund) void pruefe();
    };
    document.addEventListener('visibilitychange', sichtbarkeitGeaendert);
    return () => document.removeEventListener('visibilitychange', sichtbarkeitGeaendert);
  }, [mobil]);

  const empfange = useEffectEvent(({ absender: quelle, abschluss }: AbschlussEreignis) => {
    if (quelle !== absender.current) steuerung.automatischenAbschlussAnzeigen(abschluss);
  });

  useEffect(() => {
    if (mobil) return;
    let aktiv = true;
    let unlisten: (() => void) | undefined;
    void (async () => {
      try {
        const abmelden = await listen<AbschlussEreignis>(BANNER_EVENT, ({ payload }) => {
          if (aktiv) empfange(payload);
        });
        if (aktiv) unlisten = abmelden;
        else abmelden();
      } catch (fehler) {
        console.error(
          'Listener für Aktualisierungs-Banner konnte nicht eingerichtet werden:',
          fehler,
        );
      }
    })();
    return () => {
      aktiv = false;
      unlisten?.();
    };
  }, [mobil]);

  return ersterDurchlaufBeendet;
}
