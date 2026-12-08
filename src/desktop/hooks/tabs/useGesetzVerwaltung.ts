// Verwaltet Kurzbefehle und Dateiaktionen; Gesetze liegen ausschließlich im Fensterbestand.
import type { AktionsMeldungEmpfaenger } from '@/lib/domain/app/aktionsMeldung';
import { gesetzesreferenzSchluessel } from '@/lib/domain/gesetz/gesetzesreferenz';
import { exportiereGesetz } from './gesetzExportieren';
import { useEffect, useEffectEvent, useRef, useState } from 'react';
import { zeigeBanner } from '@/lib/banner/banner.index';
import { loescheGesetzMitRueckmeldung } from '@/hooks/loescheGesetzMitRueckmeldung';
import {
  bereiteSuchverzeichnisVor,
  pruefeGesetzdateienNachImport,
} from '@/lib/gesetz-laden/gesetz-laden.index';
import type { Gesetzesreferenz } from '@/lib/domain/gesetz/gesetzTypes';
import {
  type Gesetzeskurzbefehl,
  ladeAlleGesetzeskurzbefehle,
} from '@/lib/persistenz/nutzerdaten/gesetzeskurzbefehlSpeicher';
import { hoereGlobal } from '@/lib/plattform/fensterkommunikation/fensterkommunikation.index';

interface UseGesetzVerwaltungParams {
  gesetzeTabsSchliessen: (referenzen: Gesetzesreferenz[]) => void;
}

function neuerKurzbefehlAblauf() {
  return {
    aktiv: true,
    kurzbefehlGeneration: 0,
    geloeschteReferenzen: new Map<string, Gesetzesreferenz>(),
  };
}

export function useGesetzVerwaltung({ gesetzeTabsSchliessen }: UseGesetzVerwaltungParams) {
  const lebensdauer = useRef(neuerKurzbefehlAblauf());
  const [gesetzeskurzbefehle, setGesetzeskurzbefehle] = useState<
    Record<string, Gesetzeskurzbefehl>
  >({});
  const aufGlobaleLoeschung = useEffectEvent((referenzen: Gesetzesreferenz[]) => {
    verarbeiteLoeschung(referenzen);
    void ladeKurzbefehle();
  });
  const aufKurzbefehlAenderung = useEffectEvent(() => void ladeKurzbefehle());
  useEffect(() => {
    const ablauf = neuerKurzbefehlAblauf();
    lebensdauer.current = ablauf;
    aufKurzbefehlAenderung();
    const anmeldungen = [
      hoereGlobal('gesetze-geloescht', (event) => aufGlobaleLoeschung(event.payload ?? [])),
      hoereGlobal('gesetzeskurzbefehle-geaendert', () => {
        aufKurzbefehlAenderung();
      }),
    ];
    for (const anmeldung of anmeldungen)
      void anmeldung.bereit.catch((fehler: unknown) =>
        console.error('Mehrfenster-Synchronisation konnte nicht eingerichtet werden:', fehler),
      );
    return () => {
      ablauf.aktiv = false;
      for (const anmeldung of anmeldungen) anmeldung.abmelden();
    };
  }, []);
  function verarbeiteLoeschung(referenzen: Gesetzesreferenz[]) {
    if (!lebensdauer.current.aktiv) return;
    lebensdauer.current.kurzbefehlGeneration++;
    const geloeschteSchluessel = referenzen.map((referenz) => {
      const schluessel = gesetzesreferenzSchluessel(referenz);
      lebensdauer.current.geloeschteReferenzen.set(schluessel, referenz);
      return schluessel;
    });
    setGesetzeskurzbefehle((bisher) => ohneGeloeschteKurzbefehle(bisher, geloeschteSchluessel));
    gesetzeTabsSchliessen(referenzen);
  }

  function ohneGeloeschteKurzbefehle(
    bestand: Record<string, Gesetzeskurzbefehl>,
    geloeschteSchluessel: Iterable<string>,
  ) {
    const verbleibend = { ...bestand };
    for (const schluessel of geloeschteSchluessel) delete verbleibend[schluessel];
    return verbleibend;
  }
  async function gleicheGesetzeAb() {
    await bereiteSuchverzeichnisVor([], { erneut: true });
  }
  async function ladeGesetzeNachDateiImport(
    referenzen: readonly Gesetzesreferenz[],
    meldungEmpfangen?: AktionsMeldungEmpfaenger,
  ) {
    await pruefeGesetzdateienNachImport(referenzen, meldungEmpfangen);
  }
  async function handleLoeschen(referenz: Gesetzesreferenz) {
    if (!(await loescheGesetzMitRueckmeldung(referenz, (gesetz) => verarbeiteLoeschung([gesetz]))))
      return;
    // Lädt auch dann erneut, wenn die globale Meldung nicht zugestellt wurde.
    lebensdauer.current.geloeschteReferenzen.set(gesetzesreferenzSchluessel(referenz), referenz);
    await ladeKurzbefehle(true);
  }

  async function handleExportieren(referenz: Gesetzesreferenz) {
    await exportiereGesetz(referenz);
  }

  function handleGesetzeskurzbefehleGeaendert() {
    return ladeKurzbefehle();
  }

  async function ladeKurzbefehle(zeigeLoeschfehler = false) {
    const ablauf = lebensdauer.current;
    if (!ablauf.aktiv) return;
    const generation = ++ablauf.kurzbefehlGeneration;
    try {
      const bestand = await ladeAlleGesetzeskurzbefehle();
      if (!ablauf.aktiv || generation !== ablauf.kurzbefehlGeneration) return;
      if (ablauf.geloeschteReferenzen.size === 0) {
        setGesetzeskurzbefehle(bestand);
        return;
      }
      const nochGeloescht = await findeWeiterhinGeloeschteReferenzen(
        bestand,
        ablauf.geloeschteReferenzen,
      );
      if (!ablauf.aktiv || generation !== ablauf.kurzbefehlGeneration) return;
      ablauf.geloeschteReferenzen = nochGeloescht;
      setGesetzeskurzbefehle(ohneGeloeschteKurzbefehle(bestand, nochGeloescht.keys()));
    } catch (fehler) {
      if (!ablauf.aktiv || generation !== ablauf.kurzbefehlGeneration || !zeigeLoeschfehler) return;
      console.error('Kurzbefehle konnten nach der Löschung nicht geladen werden:', fehler);
      zeigeBanner({
        art: 'systemfehler',
        text: 'Das Gesetz wurde gelöscht. Die Gesetzeskurzbefehle konnten danach nicht neu geladen werden.',
        typ: 'fehler',
      });
    }
  }

  async function findeWeiterhinGeloeschteReferenzen(
    bestand: Record<string, Gesetzeskurzbefehl>,
    geloeschteReferenzen: ReadonlyMap<string, Gesetzesreferenz>,
  ) {
    const nochGeloescht = new Map<string, Gesetzesreferenz>();
    const zuPruefen = [...geloeschteReferenzen].filter(([schluessel]) =>
      Object.hasOwn(bestand, schluessel),
    );
    if (zuPruefen.length === 0) return nochGeloescht;
    // Nach einer fehlgeschlagenen Bereinigung bleibt der Kurzbefehl bis
    // zur Entfernung aus der Datei oder einem bestätigten Neuimport ausgeblendet.
    const { pruefeGesetzExistenz } = await import('@/lib/persistenz/gesetz/gesetz.index');
    await Promise.all(
      zuPruefen.map(async ([schluessel, referenz]) => {
        if ((await pruefeGesetzExistenz(referenz)) !== 'vorhanden')
          nochGeloescht.set(schluessel, referenz);
      }),
    );
    return nochGeloescht;
  }

  return {
    gesetzeskurzbefehle,
    ladeGesetzeNachDateiImport,
    gleicheGesetzeAb,
    handleLoeschen,
    handleExportieren,
    handleGesetzeskurzbefehleGeaendert,
  };
}
