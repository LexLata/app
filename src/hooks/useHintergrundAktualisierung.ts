// Terminiert die Fälligkeitsprüfung je Hauptfenster und verteilt Desktop-Abschlüsse.
import { useEffect, useEffectEvent, useRef, useState } from 'react';
import { emitTo, listen } from '@tauri-apps/api/event';
import type { Aktualisierungssteuerung } from '@/hooks/aktualisierung/aktualisierung.index';
import type { LesbarerSuchverzeichniseintrag } from '@/lib/domain/app/oeffnen/oeffnen.index';
import { ermittleFaelligeGesetze } from '@/lib/import/gesetzesimport/gesetzesimport.index';
import {
  leseAutoAktualisierungsIntervall,
  INTERVALL_MS,
} from '@/hooks/einstellungen/useAutoAktualisierungsIntervall';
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

/** Prüft bei Fensterstart, stündlich und mobil bei Rückkehr in den Vordergrund. */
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
  const laufend = useRef(false);
  const letzterPrueftermin = useRef<number | null>(null);
  const absender = useRef<string | null>(null);
  const bereit = startAbgeschlossen && (mobil ? bestandAbgeglichen : wartezeitBeendet);

  useEffect(() => {
    if (mobil || !startAbgeschlossen) return;
    const timer = setTimeout(() => setWartezeitBeendet(true), START_WARTEZEIT_MS);
    return () => clearTimeout(timer);
  }, [mobil, startAbgeschlossen]);

  const pruefe = useEffectEvent(async () => {
    if (!bereit || laufend.current || (mobil && document.visibilityState === 'hidden')) return;
    const jetzt = Date.now();
    if (letzterPrueftermin.current === jetzt) return;
    const intervall = leseAutoAktualisierungsIntervall();
    if (intervall === 'nie') return;

    const faelligeGesetze = ermittleFaelligeGesetze(gesetze, INTERVALL_MS[intervall], jetzt);
    if (!faelligeGesetze.length) return;

    letzterPrueftermin.current = jetzt;
    laufend.current = true;
    try {
      const abschluss = await messeAsync('Automatische Aktualisierung', () =>
        steuerung.automatischStarten(faelligeGesetze),
      );
      if (abschluss && !mobil) {
        absender.current ??= crypto.randomUUID();
        await emitTo({ kind: 'Any' }, BANNER_EVENT, { absender: absender.current, abschluss });
      }
    } catch (fehler) {
      console.error(
        'Abschluss der automatischen Aktualisierung konnte nicht verteilt werden:',
        fehler,
      );
    } finally {
      laufend.current = false;
    }
  });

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
