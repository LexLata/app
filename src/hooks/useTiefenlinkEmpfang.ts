// Annahme öffentlicher lexlata://-Links in beiden Apps: Empfang im eigenen
// Fenster, Prüfung, Startziel und Rückmeldung bei ungültigen Links.
import { useEffect, useRef } from 'react';
import { zeigeBanner } from '@/lib/banner/banner.index';
import type { Navigationsziel } from '@/lib/domain/app/appTypes';
import {
  parseTiefenLink,
  TIEFENLINK_FORMATHINWEIS,
  tiefenlinkNavigationsziel,
  type OeffnenLinkZiel,
} from '@/lib/domain/app/tiefenLink';
import { hoereImEigenenFenster } from '@/lib/plattform/fensterkommunikation/fensterkommunikation.index';

export interface TiefenlinkAnbindung {
  /** Öffnet das Ziel eines nach der Startzielermittlung empfangenen gültigen Links. */
  oeffne: (ziel: Navigationsziel) => void;
  /** Verwirft ausstehende Öffnungen; läuft vor dem Hinweis auf einen ungültigen Link. */
  entwerte: () => void;
  /** Empfänger für Öffnen-Links (`beimAppStart` für die Start-URL); Öffnen-Links werden
   * nicht zurückgehalten und sind nie Startziel. Der Empfänger soll den Auftrag nur
   * annehmen, nicht abwarten: die Startzielermittlung wartet auf ihn. `giltNoch` ist
   * falsch, sobald eine neuere Zustellung eingegangen ist (für zurückgehaltene Aufträge). */
  oeffnenLinkEmpfangen: (
    ziel: OeffnenLinkZiel,
    beimAppStart: boolean,
    giltNoch: () => boolean,
  ) => Promise<void>;
  /** Ob dieses Fenster die app-globale Start-URL des Plugins lesen darf. */
  startUrlLesen: () => boolean;
}

interface Empfangszustand {
  aktiv: boolean;
  bereit: Promise<void>;
  startzielAngefragt: boolean;
  startzielErmittelt: boolean;
  startAbgeschlossen: boolean;
  /** Jüngste URL der Startphase; bis zum Startabschluss gilt sie nur einmal. */
  letzteUrl?: string;
  /** Ordnungsmerkmal: zählt angenommene Zustellungen in ihrer Eingangsreihenfolge. */
  zustellungen: number;
}

/**
 * Meldet den Empfänger für Links im eigenen Fenster an. Bis zur Startzielermittlung
 * hält er Zustellungen zurück; die jüngste verdrängt die Start-URL. Danach öffnet
 * er gültige Links über `oeffne`, meldet ungültige nach `entwerte` mit dem
 * Formathinweis und gibt Öffnen-Links an ihren Empfänger. Bis `startAbschliessen`
 * bleibt eine erneute Zustellung derselben URL unbeachtet. Die Eingangsreihenfolge
 * bestimmt den Vorrang; eine verspätete Startabfrage verdrängt keine neuere Zustellung. Nach dem Abbau wirkungslos.
 */
export function useTiefenlinkEmpfang(anbindung: TiefenlinkAnbindung) {
  // Stabiler Zugriff aus dem einmal angemeldeten Empfänger und asynchronen Startabläufen.
  const anbindungRef = useRef(anbindung);
  anbindungRef.current = anbindung;
  const zustandRef = useRef<Empfangszustand>({
    aktiv: false,
    bereit: Promise.resolve(),
    startzielAngefragt: false,
    startzielErmittelt: false,
    startAbgeschlossen: false,
    zustellungen: 0,
  });

  function meldeUngueltigenLink(): void {
    anbindungRef.current.entwerte();
    zeigeBanner({ art: 'bedienhinweis', text: TIEFENLINK_FORMATHINWEIS, typ: 'fehler' });
  }

  function verarbeite(url: string): void {
    const ziel = parseTiefenLink(url);
    if (!ziel) meldeUngueltigenLink();
    else if (!('type' in ziel)) anbindungRef.current.oeffne(tiefenlinkNavigationsziel(ziel));
  }

  function giltBis(zustand: Empfangszustand) {
    const stand = zustand.zustellungen;
    return () => zustand.zustellungen === stand;
  }

  function empfange(url: string): void {
    const zustand = zustandRef.current;
    if (!zustand.aktiv) return;
    const ziel = parseTiefenLink(url);
    if (ziel && 'type' in ziel) {
      zustand.zustellungen++;
      void anbindungRef.current
        .oeffnenLinkEmpfangen(ziel, false, giltBis(zustand))
        .catch(console.error);
      return;
    }
    if (!zustand.startAbgeschlossen) {
      if (zustand.letzteUrl === url) return;
      zustand.letzteUrl = url;
      zustand.zustellungen++;
      if (!zustand.startzielErmittelt) return;
    } else zustand.zustellungen++;
    verarbeite(url);
  }

  useEffect(() => {
    const zustand = zustandRef.current;
    zustand.aktiv = true;
    const anmeldung = hoereImEigenenFenster('tiefenlink-oeffnen', (event) => {
      const url = event.payload[0];
      if (url) empfange(url);
    });
    zustand.bereit = anmeldung.bereit.catch(() => {
      /* Browser-Vorschau ohne Tauri. */
    });
    return () => {
      zustand.aktiv = false;
      anmeldung.abmelden();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps -- Der Empfänger liest Anbindung und Zustand über Refs und bleibt für die Lebensdauer angemeldet.
  }, []);

  /**
   * Ermittelt einmal das Startziel: wartet auf den Empfänger und nimmt die jüngste
   * zurückgehaltene Zustellung, sonst – sofern freigegeben – die Start-URL. Liefert
   * das Navigationsziel eines gültigen Gesetzes- oder Normlinks, sonst null
   * (ungültige Links und Öffnen-Links sind dann bereits behandelt; Fehler der
   * Startabfrage gelten als ohne Startziel). Nach dem Abbau immer null.
   */
  async function leseStartziel(): Promise<Navigationsziel | null> {
    const zustand = zustandRef.current;
    if (zustand.startzielAngefragt || zustand.startAbgeschlossen) return null;
    zustand.startzielAngefragt = true;
    let startUrl: string | undefined;
    try {
      let bereit: Promise<void>;
      do {
        bereit = zustand.bereit;
        await bereit;
      } while (bereit !== zustand.bereit);
      if (zustand.letzteUrl === undefined && anbindungRef.current.startUrlLesen()) {
        const vorAbfrage = zustand.zustellungen;
        const { getCurrent } = await import('@tauri-apps/plugin-deep-link');
        startUrl = (await getCurrent())?.[0];
        // Die Start-URL ist älter als jede während der Abfrage eingegangene Zustellung.
        if (zustand.zustellungen !== vorAbfrage) startUrl = undefined;
      }
    } catch {
      startUrl = undefined;
    }
    if (!zustand.aktiv) return null;
    const url = zustand.letzteUrl ?? startUrl;
    zustand.startzielErmittelt = true;
    if (!url) return null;
    if (!zustand.startAbgeschlossen) zustand.letzteUrl = url;
    const ziel = parseTiefenLink(url);
    if (ziel && 'type' in ziel) {
      await anbindungRef.current
        .oeffnenLinkEmpfangen(ziel, true, giltBis(zustand))
        .catch(console.error);
      return null;
    }
    if (!ziel) {
      meldeUngueltigenLink();
      return null;
    }
    return tiefenlinkNavigationsziel(ziel);
  }

  /** Beendet die Startphase; eine noch zurückgehaltene Zustellung wird jetzt verarbeitet. */
  function startAbschliessen(): void {
    const zustand = zustandRef.current;
    if (zustand.startAbgeschlossen) return;
    const zurueckgehalten = zustand.startzielErmittelt ? undefined : zustand.letzteUrl;
    zustand.startAbgeschlossen = true;
    zustand.startzielErmittelt = true;
    zustand.letzteUrl = undefined;
    if (zurueckgehalten && zustand.aktiv) verarbeite(zurueckgehalten);
  }

  return { leseStartziel, startAbschliessen };
}
