// Koordiniert Aktualisierungsaufträge und ihre Anzeige für die Lebensdauer des Hauptfensters.
import { useLayoutEffect, useRef, useState } from 'react';
import { erzeugeBannerMeldungsSammlung, zeigeBanner } from '@/lib/banner/banner.index';
import type { LesbarerSuchverzeichniseintrag } from '@/lib/domain/app/oeffnen/oeffnen.index';
import { gesetzesreferenzSchluessel } from '@/lib/domain/gesetz/gesetzesreferenz';
import type { GesetzDarstellung } from '@/lib/domain/gesetz/gesetzTypes';
import {
  aktualisiereGesetz,
  aktualisiereGesetze,
  aktualisiereGesetzeAutomatisch,
  aktualisiereGesetzeUeberDatenbankAutomatisch,
  automatischerWegbericht,
  baueAktualisierungsNachricht,
  type AktualisierungsKategorie,
  type AutomatischerWeg,
  type AutomatischerWegbericht,
} from '@/lib/import/gesetzesimport/gesetzesimport.index';

import {
  zeigeAktualisierungsabschluss,
  einzelabschlussText,
  unerwarteterFehler,
  type Aktualisierungsabschluss,
} from './aktualisierungsabschluss';
import { erzeugeMenuefortschritt } from './menuefortschritt';
import {
  zeilenstandNachFortschritt,
  type Abbruch,
  type Aktualisierungszeilenstand,
} from './aktualisierungszeile';

const HAKENHINWEIS =
  'Es wurden keine Gesetze aktualisiert. Um die Gesetze stattdessen direkt aus den Originalquellen zu aktualisieren, entfernen Sie den Haken bei „Wenn möglich über die LexLata-Datenbank aktualisieren“.';
/** Hinweis je Fehlerart des Indexabrufs einer manuellen Sammelaktualisierung. */
const DATENBANKINDEXFEHLER = {
  nichtErreichbar: `Die LexLata-Datenbank ist derzeit nicht erreichbar. ${HAKENHINWEIS}`,
  fehlerhaft: `Der Index der LexLata-Datenbank ist fehlerhaft. ${HAKENHINWEIS}`,
} as const;

interface Steuerungsparameter {
  /** Liest den aktuellen Sichtbarkeitsstand synchron. Eigene Teiloverlays zählen zur Ansicht. */
  istAnsichtSichtbar: () => boolean;
  /** Übernimmt reine Prüfzeitänderungen. Inhaltsänderungen laufen über das Speicherereignis. */
  onInfoAktualisiert: (gesetze: GesetzDarstellung[]) => void;
}

interface Auftrag {
  kennung: number;
  art: 'einzeln' | 'gesammelt' | 'automatisch';
  kandidatenFest: boolean;
  gesetze: Map<string, LesbarerSuchverzeichniseintrag>;
  controller: AbortController;
  geprueft: number;
  menuefortschritt?: ReturnType<typeof erzeugeMenuefortschritt>;
}

interface Ansichtszustand {
  zeilen: Record<string, Aktualisierungszeilenstand>;
  sammelauftrag?: Abbruch & { geprueft: number; gesamt?: number };
  laeuft: boolean;
  abschluss: string | null;
}

export interface Aktualisierungssteuerung extends Ansichtszustand {
  /** Leert die Befunde bei einem tatsächlich geschlossenen Overlay ohne laufenden Auftrag. */
  ansichtGeschlossen: () => void;
  /** Startet genau diese Referenz, sofern lokal frei und nativ bestätigt.
   * Der Menüeinstieg übergibt den festgeschriebenen Anzeigenamen für seine Rückmeldungen. */
  einzelnStarten: (
    gesetz: LesbarerSuchverzeichniseintrag,
    menue?: { menueGesetzesname: string },
  ) => void;
  /** Schreibt die übergebene Auswahl beim Auslösen fest. Leere Auswahl startet keinen Auftrag.
   * `ueberDatenbank` ruft einmal den Datenbankindex ab und gleicht geeignete Angebote zuerst ab. */
  gesammeltStarten: (
    gesetze: readonly LesbarerSuchverzeichniseintrag[],
    optionen?: { ueberDatenbank: boolean },
  ) => void;
  /** Führt einen automatischen Weg im gemeinsamen Sammelablauf aus: `direkt` prüft Quellen und
   * die übergebenen Direktkandidaten, `datenbank` gleicht Importindizes und alle übergebenen
   * Gesetze mit einem Datenbankindex ab (auch bei leerem Bestand). Das Signal bricht den Auftrag ab.
   * `anzeige` nur, wenn der Abschluss etwas mitzuteilen hat. `gezielt` (Prüfung nach
   * Datei-Import) lässt im Datenbankweg den Importindexabgleich aus. */
  automatischStarten: (
    weg: 'datenbank' | 'direkt',
    gesetze: readonly LesbarerSuchverzeichniseintrag[],
    signal: AbortSignal,
    optionen?: { gezielt?: boolean },
  ) => Promise<{ bericht: AutomatischerWegbericht; anzeige?: Aktualisierungsabschluss }>;
  /** Stellt den Abschluss eines anderen Hauptfensters gemäß lokaler Sichtbarkeit dar. */
  automatischenAbschlussAnzeigen: (abschluss: Aktualisierungsabschluss) => void;
}

interface Auftragsablage {
  naechsteKennung: number;
  auftraege: Map<number, Auftrag>;
  zeilen: Record<string, Aktualisierungszeilenstand>;
  abschluesse: Map<number | null, { schluessel: Set<string>; text: string }>;
}

export function useAktualisierungssteuerung(
  parameter: Steuerungsparameter,
): Aktualisierungssteuerung {
  const indexfehlerGemeldet = useRef(false);
  const aktuell = useRef(parameter);
  useLayoutEffect(() => {
    aktuell.current = parameter;
  }, [parameter]);

  // Die Auftragsablage entscheidet synchron, auch zwischen Klick und React-Render.
  const auftragsablage = useRef<Auftragsablage>({
    naechsteKennung: 0,
    auftraege: new Map(),
    zeilen: {},
    abschluesse: new Map(),
  }).current;
  const [zustand, setZustand] = useState<Ansichtszustand>({
    zeilen: {},
    laeuft: false,
    abschluss: null,
  });

  // Während des Auftrags wechseln Anzeige und Banner mit dem bestehenden Overlayzustand.
  useLayoutEffect(() => {
    function aktualisiereFortschritt() {
      const sichtbar = aktuell.current.istAnsichtSichtbar();
      for (const auftrag of auftragsablage.auftraege.values())
        auftrag.menuefortschritt?.synchronisieren(sichtbar);
    }
    aktualisiereFortschritt();
    document.addEventListener('visibilitychange', aktualisiereFortschritt);
    return () => document.removeEventListener('visibilitychange', aktualisiereFortschritt);
  }, [parameter, auftragsablage]);

  useLayoutEffect(
    () => () => {
      for (const auftrag of auftragsablage.auftraege.values())
        auftrag.menuefortschritt?.schliessen();
    },
    [auftragsablage],
  );

  function abbruchFuer(auftrag: Auftrag): Abbruch {
    return {
      angefordert: auftrag.controller.signal.aborted,
      abbrechen: () => {
        if (!auftragsablage.auftraege.has(auftrag.kennung) || auftrag.controller.signal.aborted)
          return;
        auftrag.controller.abort();
        melden();
      },
    };
  }

  function melden() {
    const auftraege = [...auftragsablage.auftraege.values()];
    const sammelauftrag = auftraege.find((auftrag) => auftrag.art !== 'einzeln');
    const zeilen = { ...auftragsablage.zeilen };
    for (const auftrag of auftraege) {
      if (auftrag.art !== 'einzeln') continue;
      for (const [schluessel, gesetz] of auftrag.gesetze)
        zeilen[schluessel] = { laedt: gesetz, abbruch: abbruchFuer(auftrag) };
    }
    setZustand({
      zeilen,
      abschluss: [...auftragsablage.abschluesse.values()].map(({ text }) => text).join(' ') || null,
      laeuft: auftraege.length > 0,
      ...(sammelauftrag && {
        sammelauftrag: {
          ...abbruchFuer(sammelauftrag),
          geprueft: sammelauftrag.geprueft,
          gesamt: sammelauftrag.kandidatenFest ? sammelauftrag.gesetze.size : undefined,
        },
      }),
    });
  }

  function abschliessen(auftrag: Auftrag, abschluss: Aktualisierungsabschluss) {
    if (!auftragsablage.auftraege.delete(auftrag.kennung)) return;
    auftrag.menuefortschritt?.schliessen();
    if (auftrag.kandidatenFest) {
      for (const schluessel of auftrag.gesetze.keys()) {
        const zeile = auftragsablage.zeilen[schluessel];
        if (zeile && 'laedt' in zeile) delete auftragsablage.zeilen[schluessel];
      }
    }
    const doppelteZeilenbefunde = new Set(
      [...auftrag.gesetze].flatMap(([schluessel, gesetz]) => {
        const zeile = auftragsablage.zeilen[schluessel];
        return zeile && 'fehler' in zeile
          ? [`${gesetz.kurztitel} (${gesetz.normgeber}): ${zeile.fehler}`]
          : [];
      }),
    );
    const sichtbar = aktuell.current.istAnsichtSichtbar();
    const text = zeigeAktualisierungsabschluss(abschluss, sichtbar, doppelteZeilenbefunde);
    if (text && (sichtbar || !auftrag.menuefortschritt)) {
      auftragsablage.abschluesse.set(auftrag.kennung, {
        schluessel: new Set(auftrag.gesetze.keys()),
        text,
      });
    }
    melden();
  }

  function starten(art: Auftrag['art'], kandidaten: readonly LesbarerSuchverzeichniseintrag[]) {
    const gesetze = new Map(
      kandidaten.map((gesetz) => [gesetzesreferenzSchluessel(gesetz), gesetz]),
    );
    if (
      (gesetze.size === 0 && art !== 'automatisch') ||
      [...auftragsablage.auftraege.values()].some(
        (laufend) =>
          art !== 'einzeln' ||
          laufend.art !== 'einzeln' ||
          [...gesetze.keys()].some((schluessel) => laufend.gesetze.has(schluessel)),
      )
    )
      return undefined;

    const auftrag: Auftrag = {
      kennung: ++auftragsablage.naechsteKennung,
      art,
      kandidatenFest: art !== 'automatisch',
      gesetze,
      controller: new AbortController(),
      geprueft: 0,
    };
    auftragsablage.auftraege.set(auftrag.kennung, auftrag);
    if (auftrag.kandidatenFest) ersetzeZeilenbefunde(auftrag);
    melden();
    return auftrag;
  }

  function ersetzeZeilenbefunde({ gesetze }: Auftrag) {
    auftragsablage.abschluesse.delete(null);
    for (const schluessel of gesetze.keys()) delete auftragsablage.zeilen[schluessel];
    for (const [kennung, abschluss] of auftragsablage.abschluesse) {
      for (const schluessel of gesetze.keys()) abschluss.schluessel.delete(schluessel);
      if (!abschluss.schluessel.size) auftragsablage.abschluesse.delete(kennung);
    }
  }

  function startAbgelehnt(grund: string, text: string) {
    const beschaeftigt = grund === 'beschaeftigt';
    zeigeBanner({
      art: beschaeftigt ? 'bedienhinweis' : 'systemfehler',
      typ: beschaeftigt ? 'info' : 'fehler',
      text,
    });
  }

  async function einzelnStarten(
    gesetz: LesbarerSuchverzeichniseintrag,
    menue?: { menueGesetzesname: string },
  ) {
    const schluessel = gesetzesreferenzSchluessel(gesetz);
    const auftrag = starten('einzeln', [gesetz]);
    const name = menue?.menueGesetzesname;
    if (!auftrag) {
      if (name) {
        const zielLaeuft = [...auftragsablage.auftraege.values()].some(
          (laufend) => laufend.kandidatenFest && laufend.gesetze.has(schluessel),
        );
        zeigeBanner({
          art: 'bedienhinweis',
          text: zielLaeuft
            ? `Für ${name} läuft bereits eine Aktualisierung.`
            : 'Es läuft bereits eine Aktualisierung.',
        });
      }
      return;
    }
    if (name) {
      auftrag.menuefortschritt = erzeugeMenuefortschritt(name);
      auftrag.menuefortschritt.synchronisieren(aktuell.current.istAnsichtSichtbar());
    }
    const sammlung = erzeugeBannerMeldungsSammlung();
    const erfolge: { kurztitel: string; kategorie: AktualisierungsKategorie }[] = [];
    let abgebrochen = false;
    let geprueft = 0;
    let hinweis: string | null = null;
    let startfehler: string | undefined;
    let fehlgeschlagen = false;
    let zeilenhinweis: string | undefined;
    const aktualisieren = () =>
      aktualisiereGesetz(gesetz, undefined, sammlung.meldungEmpfangen, auftrag.controller.signal);
    try {
      verarbeiteErgebnis(await aktualisieren());
    } catch (ursache) {
      fehlgeschlagen = true;
      if (name || !auftragsablage.zeilen[schluessel])
        auftragsablage.zeilen[schluessel] = {
          fehler: ursache instanceof Error ? ursache.message : String(ursache),
        };
      unerwarteterFehler(ursache, sammlung.meldungEmpfangen);
    } finally {
      abschliessen(auftrag, {
        ...einzelabschlussText(name, erfolge, { abgebrochen, geprueft, fehlgeschlagen }),
        startfehler,
        meldungen: sammlung.abschliessen().filter((meldung) => meldung.text !== zeilenhinweis),
        aktualisiert: erfolge.filter((e) => e.kategorie === 'aktualisiert').map((e) => e.kurztitel),
        hinweis,
        abgebrochen,
      });
    }
    function verarbeiteErgebnis(ergebnis: Awaited<ReturnType<typeof aktualisieren>>) {
      switch (ergebnis.art) {
        case 'startAbgelehnt':
          if (!name) startAbgelehnt(ergebnis.fehler.grund, ergebnis.fehler.meldung);
          else if (ergebnis.fehler.grund === 'beschaeftigt') hinweis = ergebnis.fehler.meldung;
          else startfehler = ergebnis.fehler.meldung;
          break;
        case 'abgebrochen':
          abgebrochen = true;
          auftragsablage.zeilen[schluessel] = { abgebrochen: true };
          break;
        case 'uebersprungen':
          uebersprungeneZeileMelden(ergebnis.fehler?.meldung);
          break;
        case 'fehler':
          fehlgeschlagen = true;
          geprueft = 1;
          auftragsablage.zeilen[schluessel] = { fehler: ergebnis.fehler.meldung };
          break;
        case 'keineUebernahme':
          geprueft = 1;
          auftragsablage.zeilen[schluessel] = { keineUebernahme: true };
          break;
        case 'erfolg':
          geprueft = 1;
          erfolge.push({ kurztitel: gesetz.kurztitel, kategorie: ergebnis.kategorie });
          auftragsablage.zeilen[schluessel] = { kategorie: ergebnis.kategorie };
          if (ergebnis.kategorie === 'unveraendert')
            aktuell.current.onInfoAktualisiert([ergebnis.gesetz]);
          break;
      }
    }

    function uebersprungeneZeileMelden(fehler?: string) {
      auftragsablage.zeilen[schluessel] = { uebersprungen: fehler ? 'beschaeftigt' : 'fehlt' };
      if (name) {
        hinweis = fehler
          ? `${name} wird bereits bearbeitet.`
          : `${name} ist nicht mehr auf dem Gerät.`;
        if (fehler) zeilenhinweis = `${gesetz.kurztitel} (${gesetz.normgeber}): ${fehler}`;
      } else if (!fehler && !aktuell.current.istAnsichtSichtbar()) {
        hinweis = 'Das Gesetz ist nicht mehr auf dem Gerät.';
      }
    }
  }

  async function sammelauftragAusfuehren(
    art: 'gesammelt' | 'automatisch',
    kandidaten: readonly LesbarerSuchverzeichniseintrag[],
    {
      ueberDatenbank = false,
      automatisch: automatik,
    }: {
      ueberDatenbank?: boolean;
      automatisch?: { weg: AutomatischerWeg; signal: AbortSignal; gezielt?: boolean };
    },
  ): Promise<{ bericht: AutomatischerWegbericht; anzeige?: Aktualisierungsabschluss }> {
    const gestarteterAuftrag = starten(art, kandidaten);
    // Ein laufender Sammelauftrag dieses Fensters stellt den automatischen Weg zurück.
    if (!gestarteterAuftrag) return { bericht: { abschluss: 'fehlschlag' } };
    const auftrag = gestarteterAuftrag;
    const automatisch = art === 'automatisch';
    let wegergebnis: Parameters<typeof automatischerWegbericht>[0];
    const aussenAbbrechen = () => auftrag.controller.abort();
    automatik?.signal.addEventListener('abort', aussenAbbrechen, { once: true });
    if (automatik?.signal.aborted) aussenAbbrechen();
    const sammlung = erzeugeBannerMeldungsSammlung();
    let nachricht: string | null = null;
    let hinweis: string | null = null;
    let aktualisiert: string[] = [];
    let abgebrochen = false;
    const { signal } = auftrag.controller;
    const fortschritt: NonNullable<Parameters<typeof aktualisiereGesetze>[1]> = (
      referenz,
      status,
      befund,
    ) => {
      const schluessel = gesetzesreferenzSchluessel(referenz);
      const gesetz = auftrag.gesetze.get(schluessel);
      if (!gesetz) return;
      if (status === 'ok' || status === 'fehler') auftrag.geprueft++;
      const zeile = zeilenstandNachFortschritt(gesetz, status, befund);
      if (zeile) auftragsablage.zeilen[schluessel] = zeile;
      else delete auftragsablage.zeilen[schluessel];
      melden();
    };

    let abschluss: Aktualisierungsabschluss;
    try {
      const auswahl = [...auftrag.gesetze.values()];
      const ergebnis = automatisch
        ? await automatischPruefen(auswahl)
        : await aktualisiereGesetze(auswahl, fortschritt, sammlung.meldungEmpfangen, signal, {
            ueberDatenbank,
          });
      if (ergebnis?.art === 'startAbgelehnt') {
        startAbgelehnt(ergebnis.fehler.grund, ergebnis.fehler.meldung);
      } else if (ergebnis?.art === 'datenbankindexFehler') {
        hinweis = DATENBANKINDEXFEHLER[ergebnis.indexfehler];
      } else if (ergebnis) {
        nachricht = ergebnis.nachricht;
        if (!automatisch && ergebnis.gepruefteReferenzen.length === 0 && !ergebnis.nachricht)
          hinweis = 'Keine Gesetze geprüft.';
        abgebrochen = ergebnis.art === 'abgebrochen';
        aktualisiert = ergebnis.aktualisierteReferenzen.map((gesetz) => gesetz.kurztitel);
        if (!automatisch || ergebnis.unveraenderteGesetze.length)
          aktuell.current.onInfoAktualisiert(ergebnis.unveraenderteGesetze);
      } else if (signal.aborted) {
        abgebrochen = true;
        nachricht = baueAktualisierungsNachricht([], { abgebrochen, geprueft: 0 });
      }
    } catch (ursache) {
      unerwarteterFehler(ursache, sammlung.meldungEmpfangen);
    } finally {
      abschluss = {
        meldungen: sammlung.abschliessen(),
        aktualisiert,
        nachricht,
        hinweis,
        abgebrochen,
        automatisch,
      };
      automatik?.signal.removeEventListener('abort', aussenAbbrechen);
      abschliessen(auftrag, abschluss);
    }
    const bericht = automatischerWegbericht(wegergebnis);
    const anzeigen = aktualisiert.length || abschluss.meldungen.length || abgebrochen;
    return automatisch && anzeigen ? { bericht, anzeige: abschluss } : { bericht };

    async function automatischPruefen(auswahl: LesbarerSuchverzeichniseintrag[]) {
      // Gezielte Prüfung nach Datei-Import: Datenbankweg ohne Importindexabgleich.
      const importindizes = !automatik?.gezielt;
      const aktualisieren =
        automatik?.weg === 'datenbank'
          ? (...a: Parameters<typeof aktualisiereGesetzeAutomatisch>) =>
              aktualisiereGesetzeUeberDatenbankAutomatisch(...a, { importindizes })
          : aktualisiereGesetzeAutomatisch;
      const vorgang = await aktualisieren(auswahl, sammlung.meldungEmpfangen, signal, {
        kandidatenFestgelegt(gesetze) {
          auftrag.kandidatenFest = true;
          auftrag.gesetze = new Map(
            gesetze.map((gesetz) => [gesetzesreferenzSchluessel(gesetz), gesetz]),
          );
          ersetzeZeilenbefunde(auftrag);
          melden();
        },
        fortschritt,
      });
      wegergebnis = vorgang;
      if (vorgang.art === 'ausgefuehrt') return vorgang.ergebnis;
      if (vorgang.art === 'importindexNichtLesbar') {
        const text =
          'Automatische Aktualisierung nicht möglich: Der Importindex konnte nicht gelesen werden.';
        console.error(text);
        if (!indexfehlerGemeldet.current) {
          indexfehlerGemeldet.current = true;
          zeigeBanner({ art: 'systemfehler', text, typ: 'fehler' });
        }
      }
    }
  }

  function automatischenAbschlussAnzeigen(abschluss: Aktualisierungsabschluss) {
    const sichtbar = aktuell.current.istAnsichtSichtbar();
    const text = zeigeAktualisierungsabschluss(abschluss, sichtbar, new Set());
    if (!text || !sichtbar) return;
    // Die Ansicht zeigt die letzte Meldung eines anderen Hauptfensters.
    auftragsablage.abschluesse.set(null, { schluessel: new Set(), text });
    melden();
  }

  function ansichtGeschlossen() {
    if (auftragsablage.auftraege.size > 0) return;
    if (!Object.keys(auftragsablage.zeilen).length && !auftragsablage.abschluesse.size) return;
    auftragsablage.zeilen = {};
    auftragsablage.abschluesse.clear();
    melden();
  }

  return {
    ...zustand,
    ansichtGeschlossen,
    einzelnStarten,
    gesammeltStarten: (gesetze, optionen) =>
      void sammelauftragAusfuehren('gesammelt', gesetze, {
        ueberDatenbank: optionen?.ueberDatenbank,
      }),
    automatischStarten: (weg, gesetze, signal, optionen) =>
      sammelauftragAusfuehren('automatisch', gesetze, {
        automatisch: { weg, signal, gezielt: optionen?.gezielt },
      }),
    automatischenAbschlussAnzeigen,
  };
}
