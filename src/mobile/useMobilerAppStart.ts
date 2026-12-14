// Initialisierung, Wiederherstellung und Vorrang öffentlicher Links (Annahme: useTiefenlinkEmpfang).
// Öffnen-Links laufen wie am Desktop erst nach dem Start.
import { useEffect, useEffectEvent, useRef, useState } from 'react';
import { useMobileGeraeteklasse } from './useMobileGeraeteklasse';
import { useTiefenlinkEmpfang } from '@/hooks/useTiefenlinkEmpfang';
import type { Navigationsziel } from '@/lib/domain/app/appTypes';
import type { OeffnenLinkZiel } from '@/lib/domain/app/tiefenLink';
import { zuletztAngezeigteReferenz } from './zielnavigation/zuletztAngezeigtesGesetz';
import type { useZielnavigation } from './zielnavigation/useZielnavigation';

type Zielnavigation = ReturnType<typeof useZielnavigation>;

export function useMobilerAppStart(
  bestandBereit: boolean,
  ziele: Zielnavigation,
  oeffnenLinkAusfuehren: (ziel: OeffnenLinkZiel) => void,
  /** Startet die gemeinsamen App-Startaufgaben nach der ersten Anzeige. */
  startaufgabenStarten: () => void,
) {
  const [bereit, setBereit] = useState(false);
  const geraeteklasse = useMobileGeraeteklasse();
  const appBereit = bereit && geraeteklasse !== undefined;
  // Laufender Start; null nach Abschluss, Importbeginn eines Links oder Abbau.
  const start = useRef<{ aktiverLink?: { fertig: Promise<void> } } | null>(null);
  // Bis zur Bereitschaft der App gilt nur der jüngste Öffnen-Link, und nur solange keine
  // neuere Zustellung (Gesetzes-/Normlink, ungültiger Link) eingegangen ist.
  const oeffnenLinks = useRef<{
    bereit: boolean;
    ausstehend?: { ziel: OeffnenLinkZiel; giltNoch: () => boolean };
  }>({ bereit: false });

  const empfang = useTiefenlinkEmpfang({
    oeffne: oeffneLink,
    entwerte: () => ziele.entwerte(),
    oeffnenLinkEmpfangen: (ziel, _beimAppStart, giltNoch) => {
      if (oeffnenLinks.current.bereit) oeffnenLinkAusfuehren(ziel);
      else oeffnenLinks.current.ausstehend = { ziel, giltNoch };
      return Promise.resolve();
    },
    startUrlLesen: () => true,
  });
  function beendeStart(): void {
    start.current = null;
    empfang.startAbschliessen();
    setBereit(true);
    // Nach der ersten Anzeige bzw. bei Importbeginn eines Startlinks; ein Importindexbedarf
    // davor hat seine Arbeit bereits begonnen und wird vom regulären Schritt übernommen.
    startaufgabenStarten();
  }
  // Ein Link öffnet über die Zielnavigation; während des Starts wartet dieser auf ihn,
  // bis der Import beginnt. Danach erkennt die Zielnavigation eine erneute Zustellung
  // desselben Links an ihrem Auftragsschlüssel und startet die laufende Öffnung nicht neu.
  function oeffneLink(ziel: Navigationsziel): void {
    if (!start.current) {
      ziele.oeffne(ziel);
      return;
    }
    start.current.aktiverLink = ziele.oeffne(ziel, { importBeginnt: beendeStart });
  }
  const stelleWiederHer = useEffectEvent(async () => {
    const zustand = start.current;
    const referenz = await zuletztAngezeigteReferenz();
    if (referenz && zustand && start.current === zustand && !zustand.aktiverLink)
      await ziele.oeffne({ gesetzesreferenz: referenz, nurInstalliert: true }).fertig;
  });
  const startAbschliessen = useEffectEvent(beendeStart);
  const oeffneStartziel = useEffectEvent(oeffneLink);
  const fuehreOeffnenLinkAus = useEffectEvent(oeffnenLinkAusfuehren);

  useEffect(() => {
    const zustand = oeffnenLinks.current;
    zustand.bereit = appBereit;
    const ausstehend = zustand.ausstehend;
    if (!appBereit || !ausstehend) return;
    zustand.ausstehend = undefined;
    if (ausstehend.giltNoch()) fuehreOeffnenLinkAus(ausstehend.ziel);
  }, [appBereit]);

  useEffect(() => {
    start.current = {};
    return () => {
      start.current = null;
    };
  }, []);

  useEffect(() => {
    const zustand = start.current;
    if (!bestandBereit || !zustand) return;
    void (async () => {
      try {
        // Kein Warten auf den Importindexabgleich: Installierte Ziele brauchen ihn nicht,
        // importbedürftige Ziele warten in der Öffnungssteuerung selbst auf ihn.
        const ziel = await empfang.leseStartziel();
        if (start.current !== zustand) return;
        if (ziel) oeffneStartziel(ziel);
        else if (!zustand.aktiverLink) await stelleWiederHer();
        let auftrag = zustand.aktiverLink;
        while (auftrag && start.current === zustand) {
          await auftrag.fertig;
          if (auftrag === zustand.aktiverLink) break;
          auftrag = zustand.aktiverLink;
        }
      } catch (fehler) {
        console.error('App-Start-Initialisierung (Mobile) fehlgeschlagen:', fehler);
      } finally {
        if (start.current === zustand) startAbschliessen();
      }
    })();
    // eslint-disable-next-line react-hooks/exhaustive-deps -- leseStartziel liest den Empfangszustand über Refs; der Start läuft einmal mit dem Bestand.
  }, [bestandBereit]);

  return {
    // „Öffnen“ mit der gewählten Tastatur montieren, bevor sein Feld den Fokus erhält.
    bereit: appBereit,
    geraeteklasse: geraeteklasse ?? null,
  };
}
