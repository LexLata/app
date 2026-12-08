// Konfliktaktionen: verknuepfen; nutzt gemeinsame Helfer ohne eigenen Zustand.
import type { AktionsMeldungEmpfaenger } from '@/lib/domain/app/aktionsMeldung';
import { loeseNormEindeutigAuf } from '@/lib/domain/norm/norm.index';
import type { GesetzDarstellung, Gesetzesreferenz } from '@/lib/domain/gesetz/gesetzTypes';
import {
  gesetzesreferenzSchluessel,
  istGleichesGesetz,
} from '@/lib/domain/gesetz/gesetzesreferenz';
import type { MarkierungsSchreibErgebnis } from '@/lib/markierungen/intern/markierungsspeicher/markierungsspeicher.index';
import { aendereEintraegeMitGesetzquellen } from '@/lib/markierungen/intern/markierungsspeicher/markierungsspeicher.index';
import {
  identitaetsSchluessel,
  klassifiziereZielnorm,
} from '@/lib/markierungen/intern/markierungskonfliktpruefung/markierungskonfliktpruefung.index';
import {
  aktuellerElementstand,
  berechneAktuelleVerknuepfungen,
  berechneZielelementstaende,
  ermittleVerknuepfungsQuellen,
} from '@/lib/markierungen/markierungskonflikte/konfliktaktionen/markierungskonflikteAktionen';
import type { AnzeigeGesetzKonflikte } from '@/lib/markierungen/markierungskonflikte/markierungskonflikteAnzeige';
import {
  pruefeEineMarkierungSelektiv,
  pruefeMarkierungenSelektiv,
} from '@/lib/markierungen/markierungskonflikte/konfliktspeicher/markierungskonflikteSpeicher.selektiv';
import { reiheInPruefungsKetteEin } from '@/lib/markierungen/markierungskonflikte/konfliktspeicher/markierungskonflikteSpeicher.pruefkette';
import { meldePersistenzBefund } from '@/lib/persistenz/kern/kern.index';
import type { MarkierungsEintrag } from '@/lib/markierungen/markierungsmodell.types';
import type { VerknuepfungsUmfang, VerknuepfungsZahlen } from './markierungskonflikteAktionen';

import { synceMarkierungsAenderung } from './konfliktaktionen';
/** Die angezeigten Identitäten begrenzen Einzelaktionen auch nach zwischenzeitlichen Änderungen. */
interface ZielnormZeilenUmfang {
  zeilenart: 'zielNormUnpassend' | 'zielNormNichtEindeutig' | 'zielNormFehlt';
  verweisziele: readonly { bezeichnung: string }[];
}

/** Bearbeitet nur angezeigte Zielnormen mit einem weiterhin passenden Konfliktbefund. */
export async function aktualisiereVerknuepfungMitErgebnis(
  gesetz: Gesetzesreferenz,
  schluessel: string,
  zielgesetzReferenz: Gesetzesreferenz,
  modus: 'verknuepfen' | 'entfernen',
  umfang: ZielnormZeilenUmfang,
  meldungEmpfangen?: AktionsMeldungEmpfaenger,
): Promise<MarkierungsSchreibErgebnis<VerknuepfungsZahlen>> {
  const ergebnis = await aendereEintraegeMitGesetzquellen(
    gesetz,
    (alle) =>
      alle.filter((e) => identitaetsSchluessel(e) === schluessel).length === 1 &&
      alle.some(
        (e) =>
          identitaetsSchluessel(e) === schluessel &&
          e.typ === 'verweismarkierung' &&
          e.verweisinhalt?.verweisziele.some(
            (z) =>
              z.typ === 'zielnorm' && istGleichesGesetz(z.gesetz ?? gesetz, zielgesetzReferenz),
          ),
      )
        ? [zielgesetzReferenz]
        : [],
    (alle, quellen) => {
      const zielgesetz = quellen.get(gesetzesreferenzSchluessel(zielgesetzReferenz));
      const zahlen: VerknuepfungsZahlen = {
        markierungen: 0,
        verweisziele: 0,
        elementstaende: 0,
      };
      // Fehlende oder mehrdeutige Identität: keine Mutation.
      const eindeutig = alle.filter((e) => identitaetsSchluessel(e) === schluessel).length === 1;
      const eintraege = alle.map((e) => {
        if (!eindeutig || identitaetsSchluessel(e) !== schluessel) return e;
        const neu = berechneZielnormVerknuepfung(
          gesetz,
          e,
          zielgesetzReferenz,
          zielgesetz,
          umfang,
          modus,
          () => zahlen.verweisziele++,
        );
        if (neu !== e) zahlen.markierungen++;
        return neu;
      });
      return zahlen.markierungen === 0
        ? { art: 'unveraendert', ergebnis: zahlen }
        : { art: 'geaendert', eintraege, ergebnis: zahlen };
    },
    meldungEmpfangen,
  );
  return schliesseVerknuepfungAb(gesetz, ergebnis, [schluessel], meldungEmpfangen);
}

/** Gezielte Nachprüfung nach unveränderter Aktion: eine Markierung einzeln,
 * mehrere über die eigenen Markierungen des Gesetzes. */
function pruefeUnveraenderteGezielt(
  gesetz: Gesetzesreferenz,
  schluessel: readonly string[],
  meldungEmpfangen?: AktionsMeldungEmpfaenger,
): Promise<void> {
  const [einziger, ...weitere] = schluessel;
  if (einziger === undefined) return Promise.resolve();
  if (weitere.length === 0)
    return pruefeEineMarkierungSelektiv(gesetz, einziger, undefined, meldungEmpfangen);
  return pruefeMarkierungenSelektiv([gesetz], {
    nurEigeneMarkierungen: true,
    ...(meldungEmpfangen ? { meldungEmpfangen } : {}),
  });
}

/**
 * Nachprüfung und Synchronisierung nach einer Verknüpfungsaktion. Blieb der
 * Bestand unverändert, ist der gespeicherte Befund womöglich überholt: dann nur
 * die betroffenen Markierungen gezielt nachprüfen (eine Markierung einzeln,
 * mehrere über die eigenen Markierungen des Gesetzes); keine globale Verifikation.
 */
async function schliesseVerknuepfungAb<T>(
  gesetz: Gesetzesreferenz,
  ergebnis: MarkierungsSchreibErgebnis<T>,
  schluessel: readonly string[],
  meldungEmpfangen?: AktionsMeldungEmpfaenger,
): Promise<MarkierungsSchreibErgebnis<T>> {
  if (ergebnis.status === 'fehlgeschlagen') return ergebnis;
  let nachgelagerterFehler = ergebnis.nachgelagerterFehler;
  // Ein unbestätigter Quellabschluss kann die vorhandene Prüfqueue blockieren.
  // Ein bereits gemeldeter Nachfehler darf deshalb kein erneutes Warten auslösen.
  if (nachgelagerterFehler === undefined) {
    try {
      if (ergebnis.status === 'unveraendert')
        await pruefeUnveraenderteGezielt(gesetz, schluessel, meldungEmpfangen);
      await reiheInPruefungsKetteEin(async () => {}, true, false, false, false, meldungEmpfangen);
    } catch (fehler) {
      nachgelagerterFehler = fehler;
    }
  }
  // Fenster dürfen den gespeicherten Bestand auch bei offenem Prüfbefund nachladen.
  try {
    await synceMarkierungsAenderung(gesetz, meldungEmpfangen, ergebnis.status === 'geaendert');
  } catch (fehler) {
    nachgelagerterFehler =
      nachgelagerterFehler === undefined
        ? fehler
        : new AggregateError(
            [nachgelagerterFehler, fehler],
            'Die Änderung konnte nicht vollständig nachgeprüft oder synchronisiert werden.',
          );
  }
  if (nachgelagerterFehler !== undefined && ergebnis.status === 'geaendert' && meldungEmpfangen)
    meldePersistenzBefund(
      {
        text: 'Die Verknüpfung wurde geändert. Die anschließende Prüfung oder Synchronisierung konnte nicht zuverlässig abgeschlossen werden.',
        typ: 'warnung',
        art: 'hinweis',
        anlass: 'pruefabschluss',
        aenderungsstand: 'vollstaendig',
      },
      meldungEmpfangen,
    );
  return nachgelagerterFehler === undefined ? ergebnis : { ...ergebnis, nachgelagerterFehler };
}

export async function aktualisiereAusgangsVerknuepfungMitErgebnis(
  gesetz: Gesetzesreferenz,
  schluessel: string,
  meldungEmpfangen?: AktionsMeldungEmpfaenger,
): Promise<MarkierungsSchreibErgebnis<VerknuepfungsZahlen>> {
  const umfang = new Map([[schluessel, { ausgang: true, zielgesetze: [] }]]);
  return schliesseVerknuepfungAb(
    gesetz,
    await bearbeiteAktuelleVerknuepfungen(gesetz, umfang, meldungEmpfangen),
    [schluessel],
    meldungEmpfangen,
  );
}

function berechneZielnormVerknuepfung(
  gesetz: Gesetzesreferenz,
  eintrag: MarkierungsEintrag,
  zielgesetzReferenz: Gesetzesreferenz,
  zielgesetz: GesetzDarstellung | null | undefined,
  umfang: ZielnormZeilenUmfang,
  modus: 'verknuepfen' | 'entfernen',
  zaehleVerweisziel: () => void = () => {},
) {
  const erwartet = {
    zielNormUnpassend: 'unpassend',
    zielNormNichtEindeutig: 'nichtEindeutig',
    zielNormFehlt: 'fehlt',
  }[umfang.zeilenart];
  if (!zielgesetz || (modus === 'verknuepfen' && erwartet !== 'unpassend')) return eintrag;
  return berechneZielelementstaende(gesetz, eintrag, zielgesetzReferenz, (ziel) => {
    if (
      !umfang.verweisziele.some((angezeigt) => angezeigt.bezeichnung === ziel.bezeichnung) ||
      klassifiziereZielnorm(ziel, zielgesetz) !== erwartet
    )
      return 'unveraendert';
    zaehleVerweisziel();
    return modus === 'entfernen' ? undefined : aktuellerElementstand(ziel, zielgesetz);
  });
}

/** Konkrete Einzelaktionen einer Markierung nach Detailprüfung; unverbindlich bis zur Ausführung. */
export interface Verknuepfungsangebote {
  /** Pauschaler Ausgangsbezug lässt sich mit der aktuellen Norm verknüpfen. */
  ausgang: boolean;
  /** Je Zielgesetz, Zielzeilenart und Zielbezeichnung mögliche Aktionen. */
  ziele: {
    gesetz: Gesetzesreferenz;
    zeilenart: ZielnormZeilenUmfang['zeilenart'];
    bezeichnung: string;
    verknuepfen: boolean;
    entfernen: boolean;
    xmlId?: string;
  }[];
}

const ZIELZEILENARTEN = ['zielNormUnpassend', 'zielNormNichtEindeutig', 'zielNormFehlt'] as const;

function zielnormOeffnungsangebot(
  gesetz: GesetzDarstellung | undefined,
  zeilenart: ZielnormZeilenUmfang['zeilenart'],
  bezeichnung: string,
): { xmlId?: string } {
  if (zeilenart !== 'zielNormUnpassend' || !gesetz) return {};
  const xmlId = loeseNormEindeutigAuf(gesetz, bezeichnung).norm?.xmlId;
  return xmlId && gesetz.elemente.filter((element) => element.data.xmlId === xmlId).length === 1
    ? { xmlId }
    : {};
}

/**
 * Ermittelt die konkreten Einzelaktionen EINER live geladenen Markierung aus
 * bereits geladenen Gesetzen (Ausgangs- und Zielgesetze); kein Quellenzugriff.
 * Nach denselben Regeln wie die Ausführung (aktualisiere…MitErgebnis).
 */
export function ermittleVerknuepfungsangebote(
  gesetz: Gesetzesreferenz,
  eintrag: MarkierungsEintrag,
  geladeneGesetze: readonly GesetzDarstellung[],
): Verknuepfungsangebote {
  const quellen = new Map<string, GesetzDarstellung>(
    geladeneGesetze.map((g) => [gesetzesreferenzSchluessel(g), g]),
  );
  const ausgang =
    berechneAktuelleVerknuepfungen(
      gesetz,
      [eintrag],
      new Map([[identitaetsSchluessel(eintrag), { ausgang: true, zielgesetze: [] }]]),
      quellen,
    ).zahlen.markierungen > 0;
  const ziele: Verknuepfungsangebote['ziele'] = [];
  for (const ziel of eintrag.verweisinhalt?.verweisziele ?? []) {
    if (ziel.typ !== 'zielnorm') continue;
    const zielgesetzReferenz = ziel.gesetz ?? gesetz;
    const zielgesetz = quellen.get(gesetzesreferenzSchluessel(zielgesetzReferenz));
    for (const zeilenart of ZIELZEILENARTEN) {
      const umfang = { zeilenart, verweisziele: [{ bezeichnung: ziel.bezeichnung }] };
      const moeglich = (modus: 'verknuepfen' | 'entfernen') =>
        berechneZielnormVerknuepfung(
          gesetz,
          eintrag,
          zielgesetzReferenz,
          zielgesetz,
          umfang,
          modus,
        ) !== eintrag;
      const verknuepfen = moeglich('verknuepfen');
      const entfernen = moeglich('entfernen');
      if (verknuepfen || entfernen)
        ziele.push({
          gesetz: zielgesetzReferenz,
          zeilenart,
          bezeichnung: ziel.bezeichnung,
          verknuepfen,
          entfernen,
          ...zielnormOeffnungsangebot(zielgesetz, zeilenart, ziel.bezeichnung),
        });
    }
  }
  return { ausgang, ziele };
}

async function bearbeiteAktuelleVerknuepfungen(
  gesetz: Gesetzesreferenz,
  umfang: ReadonlyMap<string, VerknuepfungsUmfang>,
  meldungEmpfangen?: AktionsMeldungEmpfaenger,
): Promise<MarkierungsSchreibErgebnis<VerknuepfungsZahlen>> {
  return aendereEintraegeMitGesetzquellen(
    gesetz,
    (alle) => ermittleVerknuepfungsQuellen(gesetz, alle, umfang),
    (alle, quellen) => {
      const { eintraege, zahlen } = berechneAktuelleVerknuepfungen(gesetz, alle, umfang, quellen);
      return zahlen.markierungen === 0
        ? { art: 'unveraendert', ergebnis: zahlen }
        : { art: 'geaendert', eintraege, ergebnis: zahlen };
    },
    meldungEmpfangen,
  );
}

export interface VerknuepfungsBericht {
  zahlen: VerknuepfungsZahlen;
  gesetze: {
    gesetz: Gesetzesreferenz;
    ergebnis: MarkierungsSchreibErgebnis<VerknuepfungsZahlen>;
  }[];
  fehler: { gesetz: Gesetzesreferenz; fehler: unknown }[];
  /** Nach einem unbestätigten Prüfabschluss wird die blockierbare Queue nicht erneut betreten. */
  unbearbeiteteGesetze: Gesetzesreferenz[];
}

/** Allgemeines Angebot der Sammelverknüpfung allein aus gespeicherten Befunden:
 * potenziell verknüpfbar sind unpassende pauschale Bezüge und unpassende
 * Zielnormen in vorhandenen Gesetzen. Ohne Quellenzugriff; keine Zusage,
 * dass die Ausführung tatsächlich Änderungen bewirkt. */
export function bietetSammelverknuepfungAn(gesetze: readonly AnzeigeGesetzKonflikte[]): boolean {
  return gesetze.some(
    (g) =>
      !g.fehlendesGesetz &&
      g.eintraege.some(
        (e) =>
          e.eigenerKonflikt === 'pauschalerBezugUnpassend' ||
          e.zielKonflikte.some((z) => z.typ === 'zielNormUnpassend'),
      ),
  );
}

export async function verknuepfeMitAktuellenNormen(
  gesetze: AnzeigeGesetzKonflikte[],
  meldungEmpfangen?: AktionsMeldungEmpfaenger,
): Promise<VerknuepfungsBericht> {
  return verknuepfeAngezeigteNormen(gesetze, meldungEmpfangen);
}

function ermittleAngezeigtenVerknuepfungsUmfang(gesetze: AnzeigeGesetzKonflikte[]) {
  const gruppen = new Map<
    string,
    { gesetz: Gesetzesreferenz; umfang: Map<string, VerknuepfungsUmfang> }
  >();
  for (const g of gesetze) {
    if (g.fehlendesGesetz) continue;
    const gruppe = gruppen.get(gesetzesreferenzSchluessel(g.gesetz)) ?? {
      gesetz: g.gesetz,
      umfang: new Map<string, VerknuepfungsUmfang>(),
    };
    gruppen.set(gesetzesreferenzSchluessel(g.gesetz), gruppe);
    for (const e of g.eintraege) {
      const u = gruppe.umfang.get(e.schluessel) ?? {
        ausgang: false,
        zielgesetze: [],
      };
      u.ausgang ||= e.eigenerKonflikt === 'pauschalerBezugUnpassend';
      for (const z of e.zielKonflikte)
        if (!u.zielgesetze.some((g) => istGleichesGesetz(g, z.gesetz)))
          u.zielgesetze.push(z.gesetz);
      gruppe.umfang.set(e.schluessel, u);
    }
  }
  return gruppen;
}

async function verknuepfeAngezeigteNormen(
  gesetze: AnzeigeGesetzKonflikte[],
  meldungEmpfangen?: AktionsMeldungEmpfaenger,
): Promise<VerknuepfungsBericht> {
  const bericht: VerknuepfungsBericht = {
    zahlen: { elementstaende: 0, verweisziele: 0, markierungen: 0 },
    gesetze: [],
    fehler: [],
    unbearbeiteteGesetze: [],
  };
  const gruppen = ermittleAngezeigtenVerknuepfungsUmfang(gesetze);
  for (const g of gruppen.values()) {
    const gespeichert = await bearbeiteAktuelleVerknuepfungen(g.gesetz, g.umfang, meldungEmpfangen);
    const ergebnis = await schliesseVerknuepfungAb(
      g.gesetz,
      gespeichert,
      [...g.umfang.keys()],
      meldungEmpfangen,
    );
    bericht.gesetze.push({ gesetz: g.gesetz, ergebnis });
    if (ergebnis.status === 'fehlgeschlagen') {
      bericht.fehler.push({ gesetz: g.gesetz, fehler: ergebnis.fehler });
      continue;
    }
    if (ergebnis.status === 'geaendert')
      for (const key of ['elementstaende', 'verweisziele', 'markierungen'] as const)
        bericht.zahlen[key] += ergebnis.ergebnis[key];
    if (ergebnis.nachgelagerterFehler !== undefined) {
      bericht.fehler.push({
        gesetz: g.gesetz,
        fehler: ergebnis.nachgelagerterFehler,
      });
      // Weitere Schreibaufträge könnten auf denselben unbestätigten Abschluss warten.
      bericht.unbearbeiteteGesetze = [...gruppen.values()]
        .slice(bericht.gesetze.length)
        .map((g) => g.gesetz);
      break;
    }
  }
  return bericht;
}
