// gesetzAktualisierung.ts
// Koordiniert Start, Quellenprüfung und Teilabschlüsse aller Aktualisierungen.

import { versucheGesetzSperreZuErhalten } from '@/lib/plattform/gesetz-vorgangssperre/gesetz-vorgangssperre.index';
import type {
  GesetzAktualisierungsBestand,
  Gesetzesreferenz,
} from '@/lib/domain/gesetz/gesetzTypes';
import type { LesbarerSuchverzeichniseintrag } from '@/lib/domain/app/oeffnen/oeffnen.index';
import {
  IMPORTINDEX_KATEGORIEN,
  NORMGEBER_DE_BUND,
  NORMGEBER_DE_BW,
  NORMGEBER_EU,
} from '@/lib/domain/gesetz/normgeber';
import { gesetzesreferenzSchluessel, referenzVon } from '@/lib/domain/gesetz/gesetzesreferenz';
import {
  mitReferenzKontext,
  type ReferenzKontext,
} from '@/lib/import/intern/importabschluss/importabschluss.index';
import {
  erzeugeAktionsMeldungsSammlung,
  erzeugeAktionsMeldungsWeiterleitung,
  type AktionsMeldungEmpfaenger,
  type MeldungsGrund,
} from '@/lib/domain/app/aktionsMeldung';
import {
  mitManuellerAktualisierung,
  mitAutomatischemImportVorgang,
} from '@/lib/import/gesetzesimport/importvorgang/importvorgang.index';
import {
  AktualisierungAbgebrochen,
  parallelMitLimit,
  pruefeAktualisierungsabbruch,
  pruefeQuelleErreichbar,
} from '@/lib/import/intern/quellenabruf/quellenabruf.index';
import { baueAktualisierungsNachricht } from './aktualisierungsNachricht';
import { ermittleAktualisierbareGesetze } from './aktualisierungsKandidaten';
import { erstelleFehlersicherenFortschritt } from '@/lib/import/gesetzesimport/fortschritt';
import type {
  AktualisierungsErgebnis,
  AktualisierungsKategorie,
  ImportFehler,
  ImportFehlerGrund,
} from '@/lib/import/intern/importvertrag.types';
import type {
  AutomatischeAktualisierungErgebnis,
  EinzelaktualisierungsErgebnis,
  ManuellerEinzelabschluss,
  GesetzAktualisierungsErgebnis,
} from './aktualisierung.types';
import { pruefeGesetzExistenz } from '@/lib/persistenz/gesetz/gesetz.index';
import { meldePersistenzBefund } from '@/lib/persistenz/kern/kern.index';

type Einzelstatus = 'laden' | 'ok' | 'fehler';
type EinzelFortschritt = (status: Einzelstatus) => void;
type SammelFortschritt = (
  gesetz: Gesetzesreferenz,
  status: Einzelstatus | 'uebersprungen' | 'abgebrochen',
  ergebnis?: { kategorie: AktualisierungsKategorie } | ImportFehler,
) => void;

function fehlerBeimStart(grund: 'beschaeftigt' | 'nichtBestaetigt'): ImportFehler {
  return grund === 'beschaeftigt'
    ? { grund, meldung: 'An anderer Stelle läuft bereits eine Aktualisierung.' }
    : {
        grund: 'sonstiger',
        meldung: 'Der Start der Aktualisierung konnte nicht bestätigt werden.',
      };
}

export function aktualisiereGesetz(
  gesetz: GesetzAktualisierungsBestand,
  fortschritt: EinzelFortschritt | undefined,
  meldungEmpfangen: AktionsMeldungEmpfaenger | undefined,
  signal: AbortSignal,
): Promise<ManuellerEinzelabschluss>;
export function aktualisiereGesetz(
  gesetz: GesetzAktualisierungsBestand,
  fortschritt?: EinzelFortschritt,
  meldungEmpfangen?: AktionsMeldungEmpfaenger,
): Promise<AktualisierungsErgebnis>;
export async function aktualisiereGesetz(
  gesetz: GesetzAktualisierungsBestand,
  fortschritt?: EinzelFortschritt,
  meldungEmpfangen?: AktionsMeldungEmpfaenger,
  signal?: AbortSignal,
): Promise<ManuellerEinzelabschluss> {
  if (signal?.aborted) return { art: 'abgebrochen' };
  const start = await mitManuellerAktualisierung(
    () =>
      mitReferenzKontext(
        (kontext) =>
          pruefeGesetz(gesetz, kontext, () => fortschritt?.('laden'), meldungEmpfangen, signal),
        meldungEmpfangen,
      ),
    gesetz,
  );
  if (!start.gestartet && signal) {
    return { art: 'startAbgelehnt', fehler: fehlerBeimStart(start.grund) };
  }
  const ergebnis: EinzelaktualisierungsErgebnis = start.gestartet
    ? start.ergebnis
    : { art: 'fehler', fehler: fehlerBeimStart(start.grund) };
  if (ergebnis.art === 'abgebrochen') return ergebnis;
  if (signal && (ergebnis.art === 'fehler' || ergebnis.art === 'uebersprungen')) {
    if (ergebnis.fehler) meldeAktualisierungsfehler(gesetz, ergebnis.fehler, meldungEmpfangen);
    if (ergebnis.art === 'uebersprungen') return ergebnis;
  }
  fortschritt?.(ergebnis.art === 'erfolg' ? 'ok' : 'fehler');
  return ergebnis.art === 'uebersprungen'
    ? {
        art: 'fehler',
        fehler: ergebnis.fehler ?? {
          grund: 'nichtVerfuegbar',
          meldung: 'Das Gesetz ist nicht mehr installiert.',
        },
      }
    : ergebnis;
}

async function pruefeGesetz(
  gesetz: GesetzAktualisierungsBestand,
  kontext: ReferenzKontext,
  ladebeginn: () => void,
  abschlussMeldung?: AktionsMeldungEmpfaenger,
  signal?: AbortSignal,
): Promise<EinzelaktualisierungsErgebnis> {
  if (signal?.aborted) return { art: 'abgebrochen' };
  const normgeber = gesetz.normgeber;
  if (
    normgeber !== NORMGEBER_DE_BUND &&
    normgeber !== NORMGEBER_DE_BW &&
    normgeber !== NORMGEBER_EU
  )
    return {
      art: 'fehler',
      fehler: { grund: 'format', meldung: 'Ungültiger oder fehlender Normgeber im Gesetz-XML.' },
    };

  const freigeben = await versucheGesetzSperreZuErhalten(gesetz);
  if (!freigeben) {
    if (signal?.aborted) return { art: 'abgebrochen' };
    return {
      art: 'uebersprungen',
      fehler: {
        grund: 'beschaeftigt',
        meldung: 'Gesetz wird bereits bearbeitet.',
      },
    };
  }

  const sammlung = erzeugeAktionsMeldungsSammlung();
  try {
    if (signal?.aborted) return { art: 'abgebrochen' };
    const existenz = await pruefeGesetzExistenz(gesetz);
    if (existenz === 'fehlt') return { art: 'uebersprungen' };
    if (existenz === 'unbekannt')
      throw new Error('Der Gesetzesbestand konnte nicht geprüft werden.');
    if (signal?.aborted) return { art: 'abgebrochen' };
    ladebeginn();

    let weitergereicht = 0;
    const abmelden = sammlung.abonnieren(() => {
      for (const meldung of sammlung.meldungen().slice(weitergereicht)) {
        weitergereicht++;
        meldePersistenzBefund(meldung, abschlussMeldung);
      }
    });
    try {
      const quelle = await ladeAktualisierungsquelle(normgeber);
      pruefeAktualisierungsabbruch(signal);
      return await quelle(gesetz, undefined, kontext, sammlung.meldungEmpfangen, signal);
    } catch (ursache) {
      return ursache instanceof AktualisierungAbgebrochen
        ? { art: 'abgebrochen' }
        : { art: 'fehler', fehler: fehlerAusUrsache(ursache) };
    } finally {
      try {
        await sammlung.warteAufAbschluss();
      } finally {
        abmelden();
      }
    }
  } finally {
    try {
      await freigeben();
    } catch (ursache) {
      meldePersistenzBefund(
        {
          typ: 'fehler',
          art: 'hinweis',
          anlass: 'dateisperre',
          aenderungsstand: 'keine',
          detail: String(ursache),
          text: `${gesetz.kurztitel}: Die Freigabe der Gesetzesvorgangssperre konnte nicht bestätigt werden.`,
        },
        abschlussMeldung,
      );
    }
  }
}

async function ladeAktualisierungsquelle(
  normgeber: typeof NORMGEBER_DE_BUND | typeof NORMGEBER_DE_BW | typeof NORMGEBER_EU,
) {
  if (normgeber === NORMGEBER_DE_BW)
    return (await import('@/lib/import/intern/bw/bw.index')).aktualisierungGesetzVomInternetBW;
  if (normgeber === NORMGEBER_EU)
    return (await import('@/lib/import/intern/eu/eu.index')).aktualisierungVomInternetEU;
  return (await import('@/lib/import/intern/bund/bund.index')).aktualisierungVomInternet;
}

function fehlerAusUrsache(ursache: unknown): ImportFehler {
  return {
    grund: 'sonstiger',
    meldung: ursache instanceof Error ? ursache.message : String(ursache),
  };
}

function aktualisierungsfehlerGrund(grund: ImportFehlerGrund): MeldungsGrund {
  if (grund === 'keineVerbindung' || grund === 'beschaeftigt') return grund;
  return grund === 'download' ? 'downloadFehlgeschlagen' : 'aktualisierungFehlgeschlagen';
}

function meldeAktualisierungsfehler(
  gesetz: Gesetzesreferenz,
  fehler: ImportFehler,
  empfaenger?: AktionsMeldungEmpfaenger,
): void {
  if (!empfaenger) return;
  meldePersistenzBefund(
    {
      grund: aktualisierungsfehlerGrund(fehler.grund),
      betroffen: gesetz.kurztitel,
      detail: fehler.meldung,
      text: `${gesetz.kurztitel} (${gesetz.normgeber}): ${fehler.meldung}`,
      typ: fehler.grund === 'beschaeftigt' ? 'info' : 'fehler',
      art: fehler.grund === 'beschaeftigt' ? 'hinweis' : 'fehler',
      anlass: 'import',
      aenderungsstand: 'keine',
    },
    empfaenger,
  );
}

export async function aktualisiereGesetze(
  kandidaten: GesetzAktualisierungsBestand[],
  fortschritt?: SammelFortschritt,
  meldungEmpfangen?: AktionsMeldungEmpfaenger,
  signal?: AbortSignal,
): Promise<GesetzAktualisierungsErgebnis> {
  const auftrag = neueSammelaktualisierung(kandidaten);
  if (signal?.aborted) return auftrag.abschliessen({ art: 'abgebrochen' });
  const start = await mitManuellerAktualisierung(() =>
    mitReferenzKontext(
      (kontext) => auftrag.ausfuehren(kontext, fortschritt, meldungEmpfangen, signal),
      meldungEmpfangen,
    ),
  );
  return start.gestartet
    ? start.ergebnis
    : auftrag.abschliessen({ art: 'startAbgelehnt', fehler: fehlerBeimStart(start.grund) });
}

function neueSammelaktualisierung(kandidaten: GesetzAktualisierungsBestand[]) {
  const wartend = new Map(
    kandidaten.map((gesetz) => [gesetzesreferenzSchluessel(gesetz), { ...gesetz }]),
  );
  const ergebnisse: Pick<
    GesetzAktualisierungsErgebnis,
    | 'gepruefteReferenzen'
    | 'uebersprungeneReferenzen'
    | 'abgebrocheneReferenzen'
    | 'aktualisierteReferenzen'
    | 'unveraenderteGesetze'
    | 'fehlgeschlagene'
  > = {
    gepruefteReferenzen: [],
    uebersprungeneReferenzen: [],
    abgebrocheneReferenzen: [],
    aktualisierteReferenzen: [],
    unveraenderteGesetze: [],
    fehlgeschlagene: [],
  };
  const erfolge: { kurztitel: string; kategorie: AktualisierungsKategorie }[] = [];

  function abschliessen(
    ende:
      | Pick<Extract<GesetzAktualisierungsErgebnis, { art: 'startAbgelehnt' }>, 'art' | 'fehler'>
      | { art: 'abgeschlossen' | 'abgebrochen' },
  ): GesetzAktualisierungsErgebnis {
    return {
      ...ergebnisse,
      ...ende,
      nichtBegonneneReferenzen: [...wartend.values()].map(referenzVon),
      nachricht: baueAktualisierungsNachricht(erfolge, {
        abgebrochen: ende.art === 'abgebrochen',
        geprueft: ergebnisse.gepruefteReferenzen.length,
      }),
    };
  }

  return {
    abschliessen,
    async ausfuehren(
      kontext: ReferenzKontext,
      fortschritt?: SammelFortschritt,
      meldungEmpfangen?: AktionsMeldungEmpfaenger,
      signal?: AbortSignal,
    ): Promise<GesetzAktualisierungsErgebnis> {
      const { melden, wirfErstenFehler } =
        erstelleFehlersicherenFortschritt<Parameters<SammelFortschritt>>(fortschritt);

      async function bearbeiten(gesetz: GesetzAktualisierungsBestand) {
        const referenz = referenzVon(gesetz);
        wartend.delete(gesetzesreferenzSchluessel(referenz));
        melden(gesetz, 'laden');
        let ergebnis: EinzelaktualisierungsErgebnis;
        try {
          ergebnis = await pruefeGesetz(
            gesetz,
            kontext,
            () => {},
            erzeugeAktionsMeldungsWeiterleitung(meldungEmpfangen, (meldung) => {
              const praefix = `${gesetz.kurztitel}: `;
              const text = meldung.text.startsWith(praefix)
                ? meldung.text.slice(praefix.length)
                : meldung.text;
              meldungEmpfangen?.({
                ...meldung,
                betroffen: meldung.betroffen ?? (meldung.grund ? gesetz.kurztitel : undefined),
                text: `${gesetz.kurztitel} (${gesetz.normgeber}): ${text}`,
              });
            }),
            signal,
          );
        } catch (ursache) {
          ergebnis = { art: 'fehler', fehler: fehlerAusUrsache(ursache) };
        }

        if (ergebnis.art === 'abgebrochen' || ergebnis.art === 'uebersprungen') {
          const referenzen =
            ergebnis.art === 'abgebrochen'
              ? ergebnisse.abgebrocheneReferenzen
              : ergebnisse.uebersprungeneReferenzen;
          referenzen.push(referenz);
          if (ergebnis.art === 'uebersprungen' && ergebnis.fehler) {
            melden(gesetz, 'uebersprungen', ergebnis.fehler);
            meldeAktualisierungsfehler(gesetz, ergebnis.fehler, meldungEmpfangen);
          } else {
            melden(gesetz, ergebnis.art);
          }
          return;
        }

        ergebnisse.gepruefteReferenzen.push(referenz);
        if (ergebnis.art === 'fehler') {
          ergebnisse.fehlgeschlagene.push({ gesetz: referenz, fehler: ergebnis.fehler });
          melden(gesetz, 'fehler', ergebnis.fehler);
          meldeAktualisierungsfehler(gesetz, ergebnis.fehler, meldungEmpfangen);
          return;
        }

        erfolge.push({ kurztitel: gesetz.kurztitel, kategorie: ergebnis.kategorie });
        if (ergebnis.kategorie === 'unveraendert')
          ergebnisse.unveraenderteGesetze.push(ergebnis.gesetz);
        else ergebnisse.aktualisierteReferenzen.push(referenz);
        melden(gesetz, 'ok', { kategorie: ergebnis.kategorie });
      }

      await parallelMitLimit([...wartend.values()], 10, bearbeiten, signal);
      wirfErstenFehler();
      return abschliessen({ art: signal?.aborted ? 'abgebrochen' : 'abgeschlossen' });
    },
  };
}

/** Verbindungsausfälle sind still. Jede benötigte Quelle wird einmal geprüft. */
async function filtereErreichbareQuellen(
  gesetze: LesbarerSuchverzeichniseintrag[],
  signal?: AbortSignal,
): Promise<LesbarerSuchverzeichniseintrag[]> {
  const erreichbar = new Set<string>();
  for (const normgeber of IMPORTINDEX_KATEGORIEN) {
    if (!gesetze.some((gesetz) => gesetz.normgeber === normgeber)) continue;
    pruefeAktualisierungsabbruch(signal);
    if (!(await pruefeQuelleErreichbar(normgeber, signal)).fehler) erreichbar.add(normgeber);
  }
  return gesetze.filter((gesetz) => erreichbar.has(gesetz.normgeber));
}

export async function aktualisiereGesetzeAutomatisch(
  faelligeGesetze: LesbarerSuchverzeichniseintrag[],
  meldungEmpfangen?: AktionsMeldungEmpfaenger,
  signal?: AbortSignal,
  beobachtung?: {
    kandidatenFestgelegt: (kandidaten: LesbarerSuchverzeichniseintrag[]) => void;
    fortschritt: SammelFortschritt;
  },
): Promise<AutomatischeAktualisierungErgebnis> {
  if (signal?.aborted) return { art: 'abgebrochen' };
  const gesetze = [...faelligeGesetze];
  const vorgang = await mitAutomatischemImportVorgang<AutomatischeAktualisierungErgebnis>(
    async () => {
      try {
        const erreichbare = await filtereErreichbareQuellen(gesetze, signal);
        pruefeAktualisierungsabbruch(signal);
        if (erreichbare.length === 0) return { art: 'keineVerbindung' };
        const auswahl = await ermittleAktualisierbareGesetze(erreichbare);
        pruefeAktualisierungsabbruch(signal);
        if (auswahl.art === 'importindexNichtLesbar') return auswahl;
        beobachtung?.kandidatenFestgelegt(auswahl.kandidaten);
        const auftrag = neueSammelaktualisierung(auswahl.kandidaten);
        const ergebnis = await mitReferenzKontext(
          (kontext) =>
            auftrag.ausfuehren(kontext, beobachtung?.fortschritt, meldungEmpfangen, signal),
          meldungEmpfangen,
        );
        return { art: 'ausgefuehrt', ergebnis };
      } catch (ursache) {
        if (ursache instanceof AktualisierungAbgebrochen) return { art: 'abgebrochen' };
        throw ursache;
      }
    },
  );
  return vorgang.gestartet ? vorgang.ergebnis : { art: 'zurueckgestellt' };
}
