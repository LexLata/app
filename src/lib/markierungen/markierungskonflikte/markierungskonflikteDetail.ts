// Detailprüfung: gezielte Prüfung einer ausgewählten Markierung oder eines gesetzesweiten
// Markierungskonflikts anhand aktueller Quellen, mit Erklärung und konkretem Aktionsangebot.

import type { AktionsMeldung, AktionsMeldungEmpfaenger } from '@/lib/domain/app/aktionsMeldung';
import {
  gesetzesreferenzSchluessel,
  istGleichesGesetz,
} from '@/lib/domain/gesetz/gesetzesreferenz';
import type { Gesetzesreferenz } from '@/lib/domain/gesetz/gesetzTypes';
import type { GespeicherteGesetzKonflikte } from '@/lib/markierungen/intern/markierungs-xml/markierungs-xml.index';
import { erstelleGespeicherteGesetzKonflikte } from '@/lib/markierungen/intern/markierungs-xml/markierungs-xml.index';
import {
  findeElementZuBezeichnung,
  identitaetsSchluessel,
  pruefeNichtamtlicheTitelXmlFehlt,
} from '@/lib/markierungen/intern/markierungskonfliktpruefung/markierungskonfliktpruefung.index';
import { ladeEintraegeFuerPruefung } from '@/lib/markierungen/intern/markierungsspeicher/markierungsspeicher.index';
import type { MarkierungsEintrag } from '@/lib/markierungen/intern/markierungstypen/markierungstypen.index';
import {
  existierenNichtamtlicheTitelFuerPruefung,
  ladeGesetzeFuerPruefung,
} from '@/lib/persistenz/gesetz/gesetz.index';
import {
  ermittleVerknuepfungsangebote,
  type Verknuepfungsangebote,
} from './konfliktaktionen/konfliktaktionen.verknuepfen';
import {
  ladePruefstand,
  pruefvorgangsAktion,
  schreibePruefergebnis,
  type GeladenerPruefstand,
} from './konfliktspeicher/markierungskonflikteSpeicher.dateiZugriff';
import { berechneNeueKonflikte } from './konfliktspeicher/markierungskonflikteSpeicher.entscheidung';
import { planeFensterOeffnen } from './konfliktspeicher/markierungskonflikteSpeicher.fensterOeffnen';
import {
  fuehrePruefungAus,
  fuehrePruefungMitFehlerabschluss,
  fuehreVollpruefungAus,
  istVollpruefungErforderlich,
} from './konfliktspeicher/markierungskonflikteSpeicher.pruefdurchlauf';
import { reiheInPruefungsKetteEin } from './konfliktspeicher/markierungskonflikteSpeicher.pruefkette';
import { pruefeEinmaligeVollwiederholung } from './konfliktspeicher/markierungskonflikteSpeicher.pruefsteuerung';
import {
  pruefeEinzelmarkierung,
  uebernimmEinzelbefund,
} from './konfliktspeicher/markierungskonflikteSpeicher.selektiv';
import { liesQuellenOhneKonfliktsperre } from './konfliktspeicher/markierungskonflikteSpeicher.ungesperrtesLesen';
import { liesPruefungsKette } from './konfliktspeicher/markierungskonflikteSpeicher.zustand';
import {
  baueAnzeigeEintrag,
  type AnzeigeKonfliktEintrag,
} from './markierungskonflikteAufbereitung';

/** Gesetzweiter Datensatz, Einzelmarkierung oder alle nichtamtlichen Titelmarkierungen. */
export type MarkierungsAuswahl =
  | { art: 'datensatz'; gesetz: Gesetzesreferenz }
  | { art: 'markierung'; gesetz: Gesetzesreferenz; schluessel: string }
  | { art: 'nichtamtlicheTitelXmlFehlt'; gesetz: Gesetzesreferenz };

/** Ergebnis einer Detailprüfung; konkrete Angebote sind keine Mutationserlaubnis. */
export type KonfliktDetailErgebnis =
  | {
      art: 'datensatz' | 'nichtamtlicheTitelXmlFehlt';
      gesetz: Gesetzesreferenz;
      /** false: der gesetzesweite Konflikt besteht nicht mehr. */
      besteht: boolean;
    }
  | {
      art: 'markierung';
      gesetz: Gesetzesreferenz;
      schluessel: string;
      /** Aktuelle Markierung; undefined, wenn sie nicht mehr vorhanden ist. */
      markierung?: MarkierungsEintrag;
      /** Vollständige Vorschau mit Detailangaben; undefined, wenn kein Konflikt mehr besteht oder das Gesetz fehlt. */
      eintrag?: AnzeigeKonfliktEintrag;
      angebote: Verknuepfungsangebote;
      ausgangXmlId?: string;
    };

const KEINE_ANGEBOTE: Verknuepfungsangebote = { ausgang: false, ziele: [] };

/**
 * Prüft die ausgewählte Markierung vollständig (Ausgangsbezug und alle
 * Verweisziele, keine anderen Markierungen) bzw. den ausgewählten
 * gesetzesweiten Konflikt nach der Existenz-/Titeldateiregel. Läuft über die
 * gemeinsame Prüfkette; ein tatsächlich erforderlicher Vollbedarf wird zuvor
 * nach dem bestehenden Wiederherstellungsvertrag abgearbeitet. Ein geänderter
 * Teilstand wird gespeichert (Änderungsereignis, bei neuen Konflikten
 * Fensteröffnung wie bei anderen Prüfungen); der gezielte Abschluss hebt weder
 * Vollbedarf noch Fehlerstatus auf. Wirft bei Quell- oder Schreibfehlern
 * (Fehlerstatus und Meldungen wie bei anderen Prüfungen).
 * `nur-lesen` bestätigt eine Einzelmarkierung im aktuellen Prüfstand für
 * die Navigation, ohne Teilstand zu speichern oder eine Vollprüfung zu starten.
 */
export async function pruefeKonfliktDetail(
  auswahl: MarkierungsAuswahl,
  meldungEmpfangen?: AktionsMeldungEmpfaenger,
  nurLesen?: 'nur-lesen',
): Promise<KonfliktDetailErgebnis> {
  const fehlerMeldungen: AktionsMeldung[] = [];
  const einreihen = () =>
    reiheInPruefungsKetteEin(
      async (token, empfangen) => {
        if (nurLesen) {
          const stand = await ladePruefstand(token, empfangen);
          if (auswahl.art !== 'markierung' || stand.pruefstatus !== 'aktuell')
            throw new Error('Das Konfliktdetail ist nicht mehr aktuell.');
          return pruefeMarkierungsdetail(token, stand, auswahl, empfangen, nurLesen);
        }
        return fuehrePruefungMitFehlerabschluss(
          token,
          async (stand) => {
            if (await istVollpruefungErforderlich(token, stand)) {
              await fuehreVollpruefungAus(token, stand, empfangen);
              Object.assign(stand, await ladePruefstand(token, empfangen));
            }
            return pruefeDetail(token, stand, auswahl, empfangen);
          },
          empfangen,
        );
      },
      true,
      nurLesen ? false : 'bei-vollbedarf',
      false,
      false,
      meldungEmpfangen,
      fehlerMeldungen,
    );
  try {
    // undefined nach Quellheilung: einmal frisch nachladen.
    const ergebnis = (await einreihen()) ?? (await einreihen());
    if (!ergebnis) throw new Error('Die Detailprüfung konnte nicht abgeschlossen werden.');
    return ergebnis;
  } catch (fehler) {
    if (!nurLesen) await pruefeEinmaligeVollwiederholung(fehler, meldungEmpfangen, fehlerMeldungen);
    throw fehler;
  }
}

async function pruefeDetail(
  token: string,
  stand: GeladenerPruefstand,
  auswahl: MarkierungsAuswahl,
  meldungEmpfangen?: AktionsMeldungEmpfaenger,
): Promise<KonfliktDetailErgebnis> {
  switch (auswahl.art) {
    case 'markierung':
      return pruefeMarkierungsdetail(token, stand, auswahl, meldungEmpfangen);
    case 'datensatz':
      return pruefeFehlendesGesetz(token, stand, auswahl.gesetz, meldungEmpfangen);
    case 'nichtamtlicheTitelXmlFehlt':
      return pruefeFehlendeTiteldatei(token, stand, auswahl.gesetz, meldungEmpfangen);
  }
}

async function pruefeMarkierungsdetail(
  token: string,
  stand: GeladenerPruefstand,
  auswahl: Extract<MarkierungsAuswahl, { art: 'markierung' }>,
  meldungEmpfangen?: AktionsMeldungEmpfaenger,
  nurLesen?: 'nur-lesen',
): Promise<KonfliktDetailErgebnis> {
  const { gesetz, schluessel } = auswahl;
  const befund = await pruefeEinzelmarkierung(token, stand, gesetz, schluessel, meldungEmpfangen);
  // Fehlt das Gesetz inzwischen, bestätigt die Detailprüfung den Konflikt
  // nicht; den Befund „Gesetz fehlt“ ermittelt die Prüfung nach der Löschung.
  if (!befund.eigenesGesetz)
    return { art: 'markierung', gesetz, schluessel, angebote: KEINE_ANGEBOTE };
  if (!nurLesen && befund.geaendert)
    await speichereTeilstand(token, stand, gesetz, befund.nachher, meldungEmpfangen);
  if (nurLesen) {
    const { offeneQuellen, offenePruefungen, vollbedarf } = await pruefvorgangsAktion(
      'abfragen',
      token,
    );
    if (stand.pruefstatus !== 'aktuell' || offeneQuellen || offenePruefungen || vollbedarf)
      throw new Error('Das Konfliktdetail ist nicht mehr aktuell.');
  }
  const markierungen = befund.eintraege.filter((e) => identitaetsSchluessel(e) === schluessel);
  const markierung = markierungen[0];
  const ausgangXmlId =
    markierung && markierungen.length === 1
      ? findeElementZuBezeichnung(befund.eigenesGesetz, markierung.ausgangsstelle)?.xmlId
      : undefined;
  const gespeichert = befund.nachher?.eintraege.find((e) => e.schluessel === schluessel);
  const eintrag =
    markierung && gespeichert
      ? baueAnzeigeEintrag(
          gespeichert,
          new Map([[schluessel, markierung]]),
          befund.eigenesGesetz,
          befund.alleGesetze,
        )
      : undefined;
  return {
    art: 'markierung',
    gesetz,
    schluessel,
    ...(markierung ? { markierung } : {}),
    ...(eintrag ? { eintrag } : {}),
    ...(ausgangXmlId ? { ausgangXmlId } : {}),
    angebote:
      markierung && eintrag
        ? ermittleVerknuepfungsangebote(gesetz, markierung, befund.alleGesetze)
        : KEINE_ANGEBOTE,
  };
}

/**
 * Bestätigtes Nichtvorhandensein hält den Befund. Ist das Gesetz wieder
 * vorhanden, bleibt eine noch offene Nachprüfung zuständig; sonst wird das
 * Gesetz wie nach einer Gesetzesänderung geprüft, statt den Block ungeprüft
 * zu entfernen.
 */
async function pruefeFehlendesGesetz(
  token: string,
  stand: GeladenerPruefstand,
  gesetz: Gesetzesreferenz,
  meldungEmpfangen?: AktionsMeldungEmpfaenger,
): Promise<KonfliktDetailErgebnis> {
  const gesetze = await liesQuellenOhneKonfliktsperre(
    token,
    stand,
    false,
    (empfangen) => ladeGesetzeFuerPruefung([gesetz], empfangen),
    meldungEmpfangen,
  );
  const vorhanden = gesetze.some((g) => istGleichesGesetz(g, gesetz));
  const gespeichert = stand.gesetzKonflikte.get(gesetzesreferenzSchluessel(gesetz));
  if (!vorhanden) return { art: 'datensatz', gesetz, besteht: true };
  if (gespeichert?.fehlendesGesetz) {
    const nativ = await pruefvorgangsAktion('abfragen', token);
    if (nativ.offeneQuellen === 0 && nativ.offenePruefungen === 0)
      await fuehrePruefungAus(token, [gesetz], false, false, [], stand, [], meldungEmpfangen);
  }
  return { art: 'datensatz', gesetz, besteht: false };
}

async function pruefeFehlendeTiteldatei(
  token: string,
  stand: GeladenerPruefstand,
  gesetz: Gesetzesreferenz,
  meldungEmpfangen?: AktionsMeldungEmpfaenger,
): Promise<KonfliktDetailErgebnis> {
  const { eintraege, titelVorhanden } = await liesQuellenOhneKonfliktsperre(
    token,
    stand,
    false,
    async (empfangen) => ({
      eintraege: await ladeEintraegeFuerPruefung(gesetz, empfangen),
      titelVorhanden: await existierenNichtamtlicheTitelFuerPruefung([gesetz], empfangen),
    }),
    meldungEmpfangen,
  );
  const besteht = pruefeNichtamtlicheTitelXmlFehlt(eintraege, gesetz, titelVorhanden);
  const gespeichert = stand.gesetzKonflikte.get(gesetzesreferenzSchluessel(gesetz));
  if (
    gespeichert &&
    !gespeichert.fehlendesGesetz &&
    besteht !== !!gespeichert.nichtamtlicheTitelXmlFehlt
  ) {
    // Nur der gesetzesweite Befund ändert sich; Markierungsbefunde bleiben wie gespeichert.
    const nachher =
      gespeichert.eintraege.length === 0 && !besteht
        ? undefined
        : erstelleGespeicherteGesetzKonflikte({
            gesetz,
            nichtamtlicheTitelXmlFehlt: besteht || undefined,
            eintraege: [...gespeichert.eintraege],
          });
    await speichereTeilstand(token, stand, gesetz, nachher, meldungEmpfangen);
  }
  return { art: 'nichtamtlicheTitelXmlFehlt', gesetz, besteht };
}

/** Speichert einen gezielt geprüften Gesetzesblock nach dem bestehenden Ereignisvertrag. */
async function speichereTeilstand(
  token: string,
  stand: GeladenerPruefstand,
  gesetz: Gesetzesreferenz,
  nachher: GespeicherteGesetzKonflikte | undefined,
  meldungEmpfangen?: AktionsMeldungEmpfaenger,
): Promise<void> {
  const vorher = new Map(stand.gesetzKonflikte);
  uebernimmEinzelbefund(stand, gesetz, { nachher });
  const neueKonflikte = berechneNeueKonflikte(
    new Set([gesetzesreferenzSchluessel(gesetz)]),
    vorher,
    stand.gesetzKonflikte,
  );
  await schreibePruefergebnis(token, stand, false, [], meldungEmpfangen);
  if (neueKonflikte) planeFensterOeffnen(liesPruefungsKette);
}
