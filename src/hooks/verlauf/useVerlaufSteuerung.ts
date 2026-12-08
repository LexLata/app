// Besitzt Verlauf, Befehlsreihen und Lesefrist für die gemeldeten Besitzer.
import { useEffect, useRef, useState } from 'react';
import type { AbschlussMelden } from '@/hooks/oeffnungssteuerung/oeffnungssteuerung.index';
import { istGleichesGesetz } from '@/lib/domain/gesetz/gesetzesreferenz';
import type { Gesetzesreferenz } from '@/lib/domain/gesetz/gesetzTypes';
import type { TabVerlauf, VerlaufEintrag } from '@/lib/domain/app/appTypes';
import {
  leererVerlauf,
  verlaufAktivierungMelden,
  verlaufPfeilzustaende,
  verlaufNachGesetzesloeschung,
  verlaufEintragHinzufuegen,
  verlaufSchrittNavigieren,
  verlaufPositionSetzen,
  verlaufSprung,
} from '@/lib/domain/app/tabVerlauf';

type Navigationsreihe = {
  abbrechen?: () => void;
  echo?: () => void;
  befehl?: object;
  befehle: (() => void)[];
};

export function useVerlaufSteuerung(existiert: (besitzerId: string) => boolean) {
  const verlaufRef = useRef<Record<string, TabVerlauf>>({});
  // Nur dieser Besitzer löst den neuen Render für schreibende Zugriffe aus.
  const [, setVerlaufVersion] = useState(0);

  const sichtbar = useRef<string | null>(null);
  const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  function verlaufFristStoppen(besitzerId: string) {
    if (sichtbar.current !== besitzerId) return;
    clearTimeout(timer.current);
    timer.current = undefined;
  }
  function fristStarten(besitzerId: string) {
    verlaufFristStoppen(besitzerId);
    const verlauf = verlaufRef.current[besitzerId];
    const aktiv = verlauf?.aktivesElement;
    if (
      sichtbar.current !== besitzerId ||
      navigationen.current.has(besitzerId) ||
      !existiert(besitzerId) ||
      !aktiv ||
      gleich(aktiv, verlauf?.eintraege[verlauf.position])
    )
      return;
    timer.current = setTimeout(() => verlaufHinzufuegen(besitzerId, aktiv), 60_000);
  }
  /** Meldet den einzigen sichtbaren Besitzer oder null und setzt ggf. die Lesefrist neu. */
  function verlaufSichtbarkeit(besitzerId: string | null) {
    if (sichtbar.current === besitzerId) return;
    if (sichtbar.current) verlaufFristStoppen(sichtbar.current);
    sichtbar.current = besitzerId;
    if (besitzerId) fristStarten(besitzerId);
  }
  function bestaetigen(besitzerId: string, neu: TabVerlauf) {
    const vorher = verlaufRef.current[besitzerId];
    verlaufRef.current[besitzerId] = neu;
    const a = verlaufPfeilzustaende(vorher);
    const b = verlaufPfeilzustaende(neu);
    if (
      vorher?.eintraege !== neu.eintraege ||
      a.kannZurueck !== b.kannZurueck ||
      a.kannVorwaerts !== b.kannVorwaerts
    )
      setVerlaufVersion((v) => v + 1);
  }
  /** Meldet ein tatsächlich aktives Element. Vorgegebene Ziele bestätigen ggf. einen Verlaufsbefehl. */
  function verlaufAktivierung(
    besitzerId: string,
    aktiv: VerlaufEintrag,
    art: 'sprung' | 'schritt' | 'nachfuehrung' | 'vorgegeben',
  ) {
    if (!existiert(besitzerId)) return;
    aktiv = {
      gesetzesreferenz: {
        normgeber: aktiv.gesetzesreferenz.normgeber,
        kurztitel: aktiv.gesetzesreferenz.kurztitel,
      },
      xmlId: aktiv.xmlId,
    };
    const vorher = verlaufRef.current[besitzerId] ?? leererVerlauf();
    if ((art === 'vorgegeben' || art === 'sprung') && gleich(vorher.aktivesElement, aktiv)) return;
    verlaufFristStoppen(besitzerId);
    if (art !== 'vorgegeben') verlaufNavigationEntwerten(besitzerId);
    // Den Sprung gegen die verlassene Stelle auswerten, bevor das Echo sie ersetzt.
    const vorbereitet = art === 'sprung' ? verlaufSprung(vorher, aktiv) : vorher;
    bestaetigen(
      besitzerId,
      verlaufAktivierungMelden(vorbereitet, aktiv, art === 'sprung' ? 'vorgegeben' : art),
    );
    if (art !== 'vorgegeben') fristStarten(besitzerId);
    navigationen.current.get(besitzerId)?.echo?.();
  }

  // Ausschließlich vorläufige Befehle, kein zweites bestätigtes aktives Element.
  const navigationen = useRef(new Map<string, Navigationsreihe>());

  // Hält die Abbruchfunktion auch nach einem wiederholbaren Fehlschlag.
  // Jede neue Reihe oder Bedienung entwertet den alten Auftrag samt Wiederholung.
  const generationen = useRef(new Map<string, Navigationsreihe>());
  useEffect(() => {
    const reihen = navigationen.current;
    const gueltigeGenerationen = generationen.current;
    return () => {
      clearTimeout(timer.current);
      sichtbar.current = null;
      const abbrechen = [...gueltigeGenerationen.values()].map((lauf) => lauf.abbrechen);
      gueltigeGenerationen.clear();
      reihen.clear();
      for (const abbruch of abbrechen) abbruch?.();
    };
  }, []);
  function verlaufNavigationEntwerten(besitzerId: string) {
    verlaufFristStoppen(besitzerId);
    entwerteBefehle(besitzerId);
  }
  /** Ohne laufenden Befehl bleibt die Lesefrist unverändert; nach Abbruch beginnt sie neu. */
  function verlaufBedienung(besitzerId: string) {
    if (entwerteBefehle(besitzerId)) fristStarten(besitzerId);
  }
  function entwerteBefehle(besitzerId: string): boolean {
    const generation = generationen.current.get(besitzerId);
    generationen.current.delete(besitzerId);
    const befehlsreiheAktiv = navigationen.current.delete(besitzerId);
    generation?.abbrechen?.();
    return befehlsreiheAktiv;
  }

  /** Reiht Befehle für vorhandene Besitzer. Öffnen liefert gezielten Abbruch
   * einschließlich Wiederholungen und meldet jeden Abschluss einmal. Ein
   * erfolgreicher Zielwechsel wird mit passendem Aktivierungsecho bestätigt.
   * Eine Wiederholung startet erst nach Zustimmung des Besitzers. */
  function verlaufNavigieren(
    besitzerId: string,
    befehl: 'zurueck' | 'vorwaerts' | VerlaufEintrag,
    oeffnen: (
      ziel: VerlaufEintrag,
      melden: AbschlussMelden,
      wiederholungBeginnen: () => boolean,
    ) => () => void,
  ) {
    if (!existiert(besitzerId)) return;
    let lauf = navigationen.current.get(besitzerId);
    const neu = !lauf;
    if (!lauf) {
      entwerteBefehle(besitzerId);
      lauf = { befehle: [] };
      generationen.current.set(besitzerId, lauf);
      navigationen.current.set(besitzerId, lauf);
    }
    const reihe = lauf;
    function ausfuehren() {
      if (navigationen.current.get(besitzerId) !== reihe) return;
      reihe.abbrechen?.();
      reihe.abbrechen = undefined;
      const kennung = {};
      reihe.befehl = kennung;
      const bisher = verlaufRef.current[besitzerId];
      const ergebnis =
        typeof befehl === 'string'
          ? verlaufSchrittNavigieren(bisher, befehl)
          : bisher &&
            verlaufPositionSetzen(
              bisher,
              bisher.eintraege.findIndex(
                (e) =>
                  e.xmlId === befehl.xmlId &&
                  istGleichesGesetz(e.gesetzesreferenz, befehl.gesetzesreferenz),
              ),
            );
      function weiter() {
        if (navigationen.current.get(besitzerId) !== reihe || reihe.befehl !== kennung) return;
        reihe.echo = undefined;
        reihe.befehle.shift();
        if (reihe.befehle[0]) reihe.befehle[0]();
        else {
          navigationen.current.delete(besitzerId);
          // Ein Randbefehl bewahrt eine laufende Restfrist. Nach Navigation
          // beginnt für die weiterhin abgewichene Stelle eine volle neue Frist.
          if (timer.current === undefined) fristStarten(besitzerId);
        }
      }
      if (!ergebnis) {
        weiter();
        return;
      }
      verlaufFristStoppen(besitzerId);
      const { ziel, verlauf: vorbereitet } = ergebnis;
      let status: 'offen' | 'fehlgeschlagen' | 'beendet' = 'offen';
      function istGueltig() {
        return (
          existiert(besitzerId) &&
          generationen.current.get(besitzerId) === reihe &&
          reihe.befehl === kennung
        );
      }
      const melden: AbschlussMelden = (erfolg, grund) => {
        if (status !== 'offen' || !istGueltig()) return;
        status = erfolg || grund === 'abgebrochen' ? 'beendet' : 'fehlgeschlagen';
        if (grund === 'abgebrochen') {
          // Ein ablösender Auftrag hat Vorrang vor allen alten Folgebefehlen.
          queueMicrotask(() => {
            if (istGueltig()) verlaufBedienung(besitzerId);
          });
          return;
        }
        if (!erfolg) {
          // Öffnungssteuerung darf zunächst ihren laufenden Auftrag bereinigen.
          queueMicrotask(weiter);
          return;
        }
        function abschliessen() {
          const aktiv = verlaufRef.current[besitzerId]?.aktivesElement;
          if (!gleich(aktiv, ziel)) return;
          bestaetigen(besitzerId, { ...vorbereitet, aktivesElement: aktiv });
          reihe.abbrechen = undefined;
          reihe.echo = undefined;
          queueMicrotask(weiter);
        }
        reihe.echo = abschliessen;
        // Bereits bestätigte Ziele benötigen keinen weiteren Wechselcallback.
        abschliessen();
      };
      function wiederholungBeginnen() {
        if (status !== 'fehlgeschlagen' || !istGueltig() || navigationen.current.has(besitzerId))
          return false;
        status = 'offen';
        navigationen.current.set(besitzerId, reihe);
        // Der fehlgeschlagene Befehl wurde bei der Freigabe aus der Reihe entfernt.
        reihe.befehle.unshift(ausfuehren);
        verlaufFristStoppen(besitzerId);
        return true;
      }
      reihe.abbrechen = oeffnen(ziel, melden, wiederholungBeginnen);
    }
    reihe.befehle.push(ausfuehren);
    if (neu) ausfuehren();
  }

  /** Liest die verlassene Stelle unmittelbar vor dem Öffnungsecho (A9). */
  function sprung(
    besitzerId: string,
    ziel: VerlaufEintrag,
    optionen?: { verlasseneStelle: VerlaufEintrag },
  ) {
    if (!existiert(besitzerId)) return false;
    const bisher = verlaufRef.current[besitzerId] ?? leererVerlauf();
    const neu = verlaufSprung(bisher, ziel, optionen?.verlasseneStelle);
    if (neu === bisher) {
      verlaufBedienung(besitzerId);
      return false;
    }
    verlaufNavigationEntwerten(besitzerId);
    bestaetigen(besitzerId, neu);
    return true;
  }

  /** Fügt einen Eintrag zum Verlauf eines vorhandenen Besitzers hinzu. */
  function verlaufHinzufuegen(besitzerId: string, eintrag: VerlaufEintrag) {
    // Ausstehende Timer dürfen den Zustand entfernter Besitzer nicht neu anlegen.
    if (!existiert(besitzerId)) return;
    const bisher = verlaufRef.current[besitzerId] ?? leererVerlauf();
    verlaufSetzen(besitzerId, verlaufEintragHinzufuegen(bisher, eintrag));
  }

  function verlaufLesen(besitzerId: string): TabVerlauf | undefined {
    return verlaufRef.current[besitzerId];
  }

  function verlaufSetzen(besitzerId: string, verlauf: TabVerlauf) {
    verlaufNavigationEntwerten(besitzerId);
    verlaufRef.current[besitzerId] = verlauf;
    setVerlaufVersion((v) => v + 1);
  }

  function verlaufGesetzeEntfernen(referenzen: readonly Gesetzesreferenz[]) {
    for (const [besitzer, bisher] of Object.entries(verlaufRef.current)) {
      const verlauf = verlaufNachGesetzesloeschung(bisher, referenzen);
      if (verlauf === bisher) continue;
      verlaufSetzen(besitzer, verlauf);
      fristStarten(besitzer);
    }
  }

  function verlaufEntfernen(besitzerId: string) {
    verlaufNavigationEntwerten(besitzerId);
    delete verlaufRef.current[besitzerId];
    setVerlaufVersion((v) => v + 1);
  }

  return {
    verlaufAktivierung,
    verlaufSichtbarkeit,
    verlaufNavigieren,
    verlaufBedienung,
    verlaufHinzufuegen,
    sprung,
    verlaufLesen,
    verlaufPfeile: (besitzerId: string | null) =>
      verlaufPfeilzustaende(besitzerId ? verlaufLesen(besitzerId) : undefined),
    verlaufSetzen,
    verlaufEntfernen,
    verlaufGesetzeEntfernen,
  };
}

function gleich(a: VerlaufEintrag | undefined, b: VerlaufEintrag | undefined) {
  return (
    !!a && !!b && a.xmlId === b.xmlId && istGleichesGesetz(a.gesetzesreferenz, b.gesetzesreferenz)
  );
}
