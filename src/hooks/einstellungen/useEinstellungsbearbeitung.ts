// useEinstellungsbearbeitung.ts
//
// Gemeinsamer Bearbeitungszustand der Einstellungen für das Desktop-Einstellungsfenster
// und das mobile Einstellungsoverlay. Beim Einhängen übernimmt er einmal die
// bestätigten Werte als Ausgangsstand; bestätigte Änderungen von außen (anderes
// Fenster, Import, Zurücksetzen) führen unangetastete Werte nach.
//
// Der Übernahmezeitpunkt ist plattformbedingt:
// - 'sofort' (Desktop-Fenster, Wirkung im Hauptfenster sichtbar): jede Änderung wird
//   sofort als ausdrückliche Wahl gespeichert; scheitert das, zeigt der Zustand
//   wieder den gespeicherten Wert und meldet den Fehler. Das Zurücksetzen läuft
//   direkt nach der Rückfrage.
// - 'beimSchliessen' (mobiles Vollbildoverlay): Controls ändern nur diesen Zustand;
//   vorgemerkt werden nur Abweichungen vom Ausgangsstand. `abschliessen` ist der
//   Abschluss für den Schließvertrag der Overlay-Ebene: Er übernimmt die
//   Vormerkungen gebündelt und meldet bei Fehlern false; bereits bestätigte Werte
//   werden nicht erneut geschrieben. Ein bestätigtes Zurücksetzen wird nur
//   vorgemerkt: Standards gelten sofort im Overlay, spätere Änderungen werden ihnen
//   gegenüber vorgemerkt; beim Abschluss läuft das gemeinsame Zurücksetzen mit
//   diesen Folgeänderungen genau einmal. Kein Speichern bei Unmount,
//   Hintergrundwechsel oder bloßer Überdeckung.
//
// Gemeinsam für beide: die native Rückfrage vor dem Zurücksetzen (Dialogfehler gilt
// als Abbruch, keine zweite Rückfrage, solange eine offen ist), die Sperre während
// des laufenden Zurücksetzens und die Fehlertexte; der Wiederholungshinweis folgt
// dem Übernahmezeitpunkt.

import { useCallback, useEffect, useRef, useState } from 'react';
import {
  einstellungen,
  setzeEinstellungenZurueck,
  standardwert,
  uebernehmeEinstellungen,
  type Einstellungsuebernahme,
  type Einstellungswerte,
} from '@/lib/einstellungen/einstellungen.index';
import { nativeBestaetigung } from '@/lib/plattform/tauriHelpers';

/** Plattformbedingter Zeitpunkt, zu dem Änderungen gespeichert werden. */
export type Uebernahmezeitpunkt = 'sofort' | 'beimSchliessen';

/** In Einstellungsfenster bzw. -overlay bearbeitbare Einstellungen beider Apps. */
const BEARBEITBARE_EINSTELLUNGEN = [
  'uiGroesse',
  'schriftgroesse',
  'leistenSchriftgroesse',
  'schriftart',
  'zeilenabstand',
  'satzNeuZeile',
  'blocksatz',
  'silbentrennung',
  'lesbareZeilenlaenge',
  'lesbareZeilenlaengeBreite',
  'strukturKontextLeisteGroesse',
  'randbreite',
  'seitenleistenGroesse',
  'seitenleisteLinks',
  'leistenTauschen',
  'seitenleistenTastenkuerzel',
  'tastaturModus',
  'euDurchfuehrungsaktSuche',
  'euFassung',
  'nachbereitungBeiImport',
  'direktAktualisierungsintervall',
  'datenbankVerwenden',
  'datenbankAktualisierungsintervall',
  'appUpdatesAutomatischSuchen',
  'markierungenDeaktiviert',
  'markierungsfarbe',
  'farbschema',
  'appAkzentfarbe',
  'gesetzestextAkzentfarbe',
  'abkuerzungenAktiv',
  'ohnePunkt',
  'roemischeAbsaetze',
  'minimalistischerModus',
  'linuxTitelleistenPraeferenz',
  'plattformfremdeUiAnzeigen',
] as const;
type Name = (typeof BEARBEITBARE_EINSTELLUNGEN)[number];
type Werte = Pick<Einstellungswerte, Name>;

interface Bearbeitungsstand {
  /** Zuletzt bestätigte Werte. */
  ausgang: Werte;
  /** Vom Ausgangsstand (bei vorgemerktem Zurücksetzen: von den Standards)
   *  abweichende Nutzeränderungen; bei sofortiger Übernahme stets leer. */
  vorgemerkt: Partial<Werte>;
  /** Bestätigtes, beim Abschluss auszuführendes Zurücksetzen aller Einstellungen. */
  zuruecksetzen: boolean;
  fehler?: string;
}

/** Werte aller bearbeitbaren Einstellungen aus einer Quelle. */
function liesAlle(lies: <N extends Name>(name: N) => Werte[N]): Werte {
  return {
    uiGroesse: lies('uiGroesse'),
    schriftgroesse: lies('schriftgroesse'),
    leistenSchriftgroesse: lies('leistenSchriftgroesse'),
    schriftart: lies('schriftart'),
    zeilenabstand: lies('zeilenabstand'),
    satzNeuZeile: lies('satzNeuZeile'),
    blocksatz: lies('blocksatz'),
    silbentrennung: lies('silbentrennung'),
    lesbareZeilenlaenge: lies('lesbareZeilenlaenge'),
    lesbareZeilenlaengeBreite: lies('lesbareZeilenlaengeBreite'),
    strukturKontextLeisteGroesse: lies('strukturKontextLeisteGroesse'),
    randbreite: lies('randbreite'),
    seitenleistenGroesse: lies('seitenleistenGroesse'),
    seitenleisteLinks: lies('seitenleisteLinks'),
    leistenTauschen: lies('leistenTauschen'),
    seitenleistenTastenkuerzel: lies('seitenleistenTastenkuerzel'),
    tastaturModus: lies('tastaturModus'),
    euDurchfuehrungsaktSuche: lies('euDurchfuehrungsaktSuche'),
    euFassung: lies('euFassung'),
    nachbereitungBeiImport: lies('nachbereitungBeiImport'),
    direktAktualisierungsintervall: lies('direktAktualisierungsintervall'),
    datenbankVerwenden: lies('datenbankVerwenden'),
    datenbankAktualisierungsintervall: lies('datenbankAktualisierungsintervall'),
    appUpdatesAutomatischSuchen: lies('appUpdatesAutomatischSuchen'),
    markierungenDeaktiviert: lies('markierungenDeaktiviert'),
    markierungsfarbe: lies('markierungsfarbe'),
    farbschema: lies('farbschema'),
    appAkzentfarbe: lies('appAkzentfarbe'),
    gesetzestextAkzentfarbe: lies('gesetzestextAkzentfarbe'),
    abkuerzungenAktiv: lies('abkuerzungenAktiv'),
    ohnePunkt: lies('ohnePunkt'),
    roemischeAbsaetze: lies('roemischeAbsaetze'),
    minimalistischerModus: lies('minimalistischerModus'),
    linuxTitelleistenPraeferenz: lies('linuxTitelleistenPraeferenz'),
    plattformfremdeUiAnzeigen: lies('plattformfremdeUiAnzeigen'),
  };
}

const liesBestaetigt = () => liesAlle((name) => einstellungen[name].lese());
const liesStandards = () => liesAlle(standardwert);

function ohne<N extends Name>(vorgemerkt: Partial<Werte>, name: N): Partial<Werte> {
  const { [name]: _entfernt, ...rest } = vorgemerkt;
  return rest;
}

/** Grundlage der Vormerkungen: bestätigte Werte oder, bei vorgemerktem Zurücksetzen, Standards. */
function grundlage(stand: Bearbeitungsstand): Werte {
  return stand.zuruecksetzen ? liesStandards() : stand.ausgang;
}

/** Setzt einen Wert; die Rückkehr zur Grundlage hebt die Vormerkung auf. */
function merkeVor<N extends Name>(stand: Bearbeitungsstand, name: N, wert: Werte[N]) {
  const vorgemerkt = Object.is(wert, grundlage(stand)[name])
    ? ohne(stand.vorgemerkt, name)
    : { ...stand.vorgemerkt, [name]: wert };
  return { ...stand, vorgemerkt };
}

/** Bestätigter Wert von außen: Ausgangsstand nachführen, eigene Vormerkung behalten. */
function fuehreNach<N extends Name>(stand: Bearbeitungsstand, name: N, wert: Werte[N]) {
  const ausgang = { ...stand.ausgang, [name]: wert };
  if (stand.zuruecksetzen) return { ...stand, ausgang };
  const vorgemerkt = Object.is(stand.vorgemerkt[name], wert)
    ? ohne(stand.vorgemerkt, name)
    : stand.vorgemerkt;
  return { ...stand, ausgang, vorgemerkt };
}

function beobachte<N extends Name>(name: N, empfangen: (name: N, wert: Werte[N]) => void) {
  return einstellungen[name].beobachte((wert) => empfangen(name, wert));
}

const WIEDERHOLUNG: Record<Uebernahmezeitpunkt, string> = {
  sofort: 'Bitte erneut versuchen.',
  beimSchliessen: 'Zum erneuten Versuch die Einstellungen erneut schließen.',
};
const AENDERUNGSFEHLER = `Die Änderung konnte nicht gespeichert werden. ${WIEDERHOLUNG.sofort}`;
const SPEICHERFEHLER = `Die Einstellungen konnten nicht gespeichert werden. ${WIEDERHOLUNG.beimSchliessen}`;
const TEILWEISER_SPEICHERFEHLER = `Ein Teil der Einstellungen wurde gespeichert, die übrigen nicht. ${WIEDERHOLUNG.beimSchliessen}`;
const ZURUECKSETZ_FEHLER: Record<'backup' | 'speicher', string> = {
  backup:
    'Die Einstellungen konnten nicht zurückgesetzt werden, weil das Backup nicht gelöscht werden konnte.',
  speicher:
    'Das Backup wurde gelöscht, aber die gespeicherten Einstellungen konnten nicht vollständig entfernt werden.',
};

/** Native Rückfrage vor „Alle Einstellungen zurücksetzen“; ein Dialogfehler gilt als Abbruch. */
function bestaetigeZuruecksetzen(): Promise<boolean> {
  return nativeBestaetigung('Wirklich alle Einstellungen auf die Standardwerte zurücksetzen?', {
    title: 'Einstellungen zurücksetzen',
    kind: 'warning',
    okLabel: 'Zurücksetzen',
    cancelLabel: 'Abbrechen',
  }).catch(() => false);
}

/**
 * Bearbeitungszustand der Einstellungen mit plattformbedingtem Übernahmezeitpunkt.
 * Liefert die wirksamen Werte, die Änderungsaktion, das Zurücksetzen (mit Rückfrage)
 * samt Sperrzuständen, die lesbare Meldung des letzten Fehlers und den Abschluss für
 * den Schließvertrag ('beimSchliessen'; bei 'sofort' ist nichts ausstehend). Wirft nicht.
 */
export function useEinstellungsbearbeitung(zeitpunkt: Uebernahmezeitpunkt) {
  const [stand, setStandState] = useState<Bearbeitungsstand>(() => ({
    ausgang: liesBestaetigt(),
    vorgemerkt: {},
    zuruecksetzen: false,
  }));
  const [rueckfrageOffen, setRueckfrageOffen] = useState(false);
  const [zuruecksetzenLaeuft, setZuruecksetzenLaeuft] = useState(false);
  const standRef = useRef(stand);
  // Synchron gesetzt, damit ein zweiter Auslöser im selben Takt nichts startet.
  const zuruecksetzenBelegt = useRef(false);
  const setStand = useCallback((aendern: (vorher: Bearbeitungsstand) => Bearbeitungsstand) => {
    standRef.current = aendern(standRef.current);
    setStandState(standRef.current);
  }, []);

  useEffect(() => {
    const nachfuehren = <N extends Name>(name: N, wert: Werte[N]) =>
      setStand((vorher) => fuehreNach(vorher, name, wert));
    const abmeldungen = BEARBEITBARE_EINSTELLUNGEN.map((name) => beobachte(name, nachfuehren));
    return () => abmeldungen.forEach((abmelden) => abmelden());
  }, [setStand]);

  const aendere = useCallback(
    <N extends Name>(name: N, wert: Werte[N]) => {
      if (zeitpunkt === 'beimSchliessen') {
        setStand((vorher) => merkeVor(vorher, name, wert));
        return;
      }
      // Wie bisher am Desktop auch bei unverändertem Wert gespeichert (ausdrückliche Wahl).
      const { fehlgeschlagen } = uebernehmeEinstellungen({ [name]: wert });
      setStand((vorher) =>
        fehlgeschlagen.length > 0
          ? { ...vorher, fehler: AENDERUNGSFEHLER }
          : {
              ...vorher,
              ausgang: { ...vorher.ausgang, [name]: wert },
              fehler: vorher.fehler === AENDERUNGSFEHLER ? undefined : vorher.fehler,
            },
      );
    },
    [setStand, zeitpunkt],
  );

  /** Führt das gemeinsame Zurücksetzen mit den Vormerkungen als Folgeänderungen aus. */
  const fuehreZuruecksetzenAus = useCallback(async (): Promise<
    Einstellungsuebernahme | undefined
  > => {
    setZuruecksetzenLaeuft(true);
    const { vorgemerkt } = standRef.current;
    const ergebnis = await (
      zeitpunkt === 'sofort' ? setzeEinstellungenZurueck() : setzeEinstellungenZurueck(vorgemerkt)
    ).finally(() => setZuruecksetzenLaeuft(false));
    if (!ergebnis.erfolgreich) {
      setStand((vorher) => ({
        ...vorher,
        ausgang: liesBestaetigt(),
        fehler: `${ZURUECKSETZ_FEHLER[ergebnis.grund]} ${WIEDERHOLUNG[zeitpunkt]}`,
      }));
      return undefined;
    }
    // Das Zurücksetzen ist bestätigt und wird bei einer Wiederholung nicht erneut ausgeführt.
    setStand((vorher) => ({
      ...vorher,
      ausgang: liesBestaetigt(),
      zuruecksetzen: false,
      fehler: zeitpunkt === 'sofort' ? undefined : vorher.fehler,
    }));
    return ergebnis.folge;
  }, [setStand, zeitpunkt]);

  /** Fragt nach; bei Zustimmung sofort ausgeführt bzw. für den Abschluss vorgemerkt
   *  (Standards sofort sichtbar, frühere Vormerkungen verworfen). */
  const zuruecksetzen = useCallback(async () => {
    if (zuruecksetzenBelegt.current) return;
    zuruecksetzenBelegt.current = true;
    try {
      setRueckfrageOffen(true);
      const bestaetigt = await bestaetigeZuruecksetzen().finally(() => setRueckfrageOffen(false));
      if (!bestaetigt) return;
      if (zeitpunkt === 'sofort') await fuehreZuruecksetzenAus();
      else setStand((vorher) => ({ ...vorher, vorgemerkt: {}, zuruecksetzen: true }));
    } finally {
      zuruecksetzenBelegt.current = false;
    }
  }, [fuehreZuruecksetzenAus, setStand, zeitpunkt]);

  const abschliessen = useCallback(
    async (signal: AbortSignal): Promise<boolean> => {
      if (signal.aborted) return false;
      const { vorgemerkt, zuruecksetzen: zuruecksetzenVorgemerkt } = standRef.current;
      if (!zuruecksetzenVorgemerkt && Object.keys(vorgemerkt).length === 0) return true;
      const ergebnis = zuruecksetzenVorgemerkt
        ? await fuehreZuruecksetzenAus()
        : uebernehmeEinstellungen(vorgemerkt);
      if (!ergebnis) return false;
      const { uebernommen, fehlgeschlagen } = ergebnis;
      if (fehlgeschlagen.length === 0) {
        setStand(() => ({ ausgang: liesBestaetigt(), vorgemerkt: {}, zuruecksetzen: false }));
        return true;
      }
      // Bestätigte Werte gehören zum Ausgangsstand; nur die übrigen bleiben vorgemerkt.
      setStand((vorher) => {
        let offen = vorher.vorgemerkt;
        for (const name of uebernommen) if (istBearbeitbar(name)) offen = ohne(offen, name);
        return {
          ausgang: liesBestaetigt(),
          vorgemerkt: offen,
          zuruecksetzen: false,
          // Ein früherer Teilfortschritt bleibt bei der Wiederholung erkennbar;
          // auch ein bestätigtes Zurücksetzen ist Teilfortschritt.
          fehler:
            zuruecksetzenVorgemerkt ||
            uebernommen.length > 0 ||
            vorher.fehler === TEILWEISER_SPEICHERFEHLER
              ? TEILWEISER_SPEICHERFEHLER
              : SPEICHERFEHLER,
        };
      });
      return false;
    },
    [setStand, fuehreZuruecksetzenAus],
  );

  return {
    /** Wirksame Werte: Ausgangsstand (bzw. Standards nach vorgemerktem Zurücksetzen) mit Vormerkungen. */
    werte: { ...grundlage(stand), ...stand.vorgemerkt },
    aendere,
    zuruecksetzen,
    /** Die Rückfrage vor dem Zurücksetzen ist offen. */
    rueckfrageOffen,
    /** Das Zurücksetzen läuft (bei 'beimSchliessen' innerhalb des Abschlusses). */
    zuruecksetzenLaeuft,
    /** Weder Rückfrage noch Zurücksetzen können gerade ausgelöst werden. */
    zuruecksetzenGesperrt: rueckfrageOffen || zuruecksetzenLaeuft,
    /** Ein bestätigtes Zurücksetzen ist zum Abschluss vorgemerkt. */
    zuruecksetzenVorgemerkt: stand.zuruecksetzen,
    /** Lesbare Meldung des letzten Fehlers. */
    fehler: stand.fehler,
    abschliessen,
  };
}

/** Bearbeitungszustand, wie ihn useEinstellungsbearbeitung liefert. */
export type Einstellungsbearbeitung = ReturnType<typeof useEinstellungsbearbeitung>;

function istBearbeitbar(name: string): name is Name {
  return BEARBEITBARE_EINSTELLUNGEN.some((kandidat) => kandidat === name);
}
