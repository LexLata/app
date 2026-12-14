// React-Anschluss der App-Startaufgaben eines Hauptfensters bzw. des Mobile-Bestands.
import { useEffect, useRef, useState } from 'react';
import type { Plattformart } from '@/lib/plattform/plattformart';
import {
  bereiteImportindizesImKontextVor,
  empfangeAppStartAufgaben,
  erstelleNachrangfreigabe,
  type AppStartEmpfang,
} from './startaufgaben';

export interface AppStartAufgaben {
  /** Startet die gemeinsamen Startaufgaben nach der ersten Anzeige (idempotent, auch unter
   * StrictMode). Fehler der nativen Anmeldung werden protokolliert und dem Bedarfspfad gemeldet. */
  starten: () => void;
  /**
   * Bedarfspfad der Importindexvorbereitung (stabile Funktion). Vor dem Start bereitet sie im
   * eigenen Kontext vor; danach nutzt sie den laufenden oder abgeschlossenen gemeinsamen
   * Schritt. Erfüllt bei vollständigem oder nutzbarem Teilbestand; verworfen mit konkretem
   * Fehler, wenn keine Quelle nutzbar ist oder die Startkoordination technisch scheitert.
   * Ein schon zuvor gemeldeter Teil- oder Fehlschlag wird dabei erneut versucht.
   */
  importindizesVorbereiten: () => Promise<void>;
  /** Hält die nachrangigen Startschritte (ab Schritt 1) dieses Fensters zurück, bis die
   * gelieferte idempotente Freigabe aufgerufen wird (stabile Funktion). Genutzt von der
   * Indexcache-Bereithaltung, damit sie nicht überholt wird. */
  nachrangigeSchritteZurueckhalten: () => () => void;
}

export function useAppStartAufgaben(plattform: Plattformart): AppStartAufgaben {
  const empfang = useRef<AppStartEmpfang | null>(null);
  const startAngefordert = useRef(false);
  const [nachrang] = useState(erstelleNachrangfreigabe);
  useEffect(() => {
    const neu = empfangeAppStartAufgaben(plattform, nachrang);
    empfang.current = neu;
    if (startAngefordert.current) starte(neu);
    return () => {
      if (empfang.current === neu) empfang.current = null;
      void neu.abmelden();
    };
  }, [plattform, nachrang]);
  const [schnittstelle] = useState<AppStartAufgaben>(() => ({
    starten: () => {
      if (startAngefordert.current) return;
      startAngefordert.current = true;
      if (empfang.current) starte(empfang.current);
    },
    importindizesVorbereiten: () =>
      empfang.current?.importindizesVorbereiten() ?? bereiteImportindizesImKontextVor(),
    nachrangigeSchritteZurueckhalten: () => nachrang.zurueckhalten(),
  }));
  return schnittstelle;
}

function starte(empfang: AppStartEmpfang) {
  void empfang
    .starten()
    .catch((fehler: unknown) =>
      console.error('App-Startaufgaben konnten nicht angemeldet werden:', fehler),
    );
}
