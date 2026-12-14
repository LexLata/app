// gesetzAktualisierung.ts
// Koordiniert Start, Quellenprüfung und Teilabschlüsse aller Aktualisierungen.

import { versucheGesetzSperreZuErhalten } from '@/lib/plattform/gesetz-vorgangssperre/gesetz-vorgangssperre.index';
import { istVorAktualisierungGeschuetzt } from '@/lib/domain/gesetz/gesetzInfos';
import type {
  GesetzAktualisierungsBestand,
  GesetzDarstellung,
  Gesetzesreferenz,
} from '@/lib/domain/gesetz/gesetzTypes';
import { NORMGEBER_DE_BUND, NORMGEBER_DE_BW, NORMGEBER_EU } from '@/lib/domain/gesetz/normgeber';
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
import { mitManuellerAktualisierung } from '@/lib/import/gesetzesimport/importvorgang/importvorgang.index';
import {
  AktualisierungAbgebrochen,
  parallelMitLimit,
  pruefeAktualisierungsabbruch,
} from '@/lib/import/intern/quellenabruf/quellenabruf.index';
import { baueAktualisierungsNachricht } from './aktualisierungsNachricht';
import { erstelleFehlersicherenFortschritt } from '@/lib/import/gesetzesimport/fortschritt';
import type {
  AktualisierungsErgebnis,
  AktualisierungsKategorie,
  ImportFehler,
  ImportFehlerGrund,
} from '@/lib/import/intern/importvertrag.types';
import type {
  EinzelaktualisierungsErgebnis,
  ManuellerEinzelabschluss,
  GesetzAktualisierungsErgebnis,
} from './aktualisierung.types';
import { leseGesetz } from '@/lib/persistenz/gesetz/gesetz.index';
import type { Datenbankindex } from '@/lib/import/intern/datenbankvertrag/datenbankvertrag.index';
import {
  istDatenbankFreigegeben,
  rufeDatenbankindexAb,
} from '@/lib/import/intern/datenbankzugriff/datenbankzugriff.index';
import { pruefeUeberDatenbank } from './sammelDatenbankweg';
import { meldePersistenzBefund } from '@/lib/persistenz/kern/kern.index';

type Einzelstatus = 'laden' | 'ok' | 'fehler';
type EinzelFortschritt = (status: Einzelstatus) => void;
export type SammelFortschritt = (
  gesetz: Gesetzesreferenz,
  status: Einzelstatus | 'uebersprungen' | 'geschuetzt' | 'abgebrochen',
  ergebnis?: { kategorie: AktualisierungsKategorie } | { keineUebernahme: true } | ImportFehler,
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
          pruefeGesetz(
            gesetz,
            kontext,
            () => fortschritt?.('laden'),
            meldungEmpfangen,
            signal,
            true,
          ),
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
  fortschritt?.(ergebnis.art === 'erfolg' || ergebnis.art === 'keineUebernahme' ? 'ok' : 'fehler');
  return ergebnis.art === 'uebersprungen'
    ? {
        art: 'fehler',
        fehler: ergebnis.fehler ?? {
          grund: 'nichtVerfuegbar',
          meldung: 'Das Gesetz ist nicht mehr auf dem Gerät.',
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
  einzeln = false,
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
    const bestand = await pruefeBestandVorAktualisierung(gesetz, einzeln, abschlussMeldung);
    if (bestand.art !== 'geladen') return bestand;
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
      return await quelle(bestand.gesetz, undefined, kontext, sammlung.meldungEmpfangen, signal);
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
          text: `${gesetz.kurztitel}: Es ist unklar, ob die Sperre für die Bearbeitung des Gesetzes aufgehoben wurde.`,
        },
        abschlussMeldung,
      );
    }
  }
}

async function pruefeBestandVorAktualisierung(
  gesetz: Gesetzesreferenz,
  einzeln: boolean,
  abschlussMeldung?: AktionsMeldungEmpfaenger,
): Promise<
  | Extract<EinzelaktualisierungsErgebnis, { art: 'fehler' | 'uebersprungen' }>
  | { art: 'geladen'; gesetz: GesetzDarstellung }
> {
  const bestand = await leseGesetz(gesetz, abschlussMeldung);
  if (bestand.status !== 'geladen') {
    if (bestand.status === 'fehlt') return { art: 'uebersprungen' };
    const ordnerUnlesbar = bestand.befunde.some(({ status }) => status === 'ordner_unlesbar');
    return {
      art: 'fehler',
      fehler: {
        grund: 'laden',
        meldung: ordnerUnlesbar
          ? 'Der Gesetzesbestand konnte nicht geprüft werden.'
          : 'Das vorhandene Gesetz konnte nicht verlässlich geprüft werden.',
      },
    };
  }
  if (!einzeln && istVorAktualisierungGeschuetzt(bestand.gesetz))
    return { art: 'uebersprungen', geschuetzt: true };
  return { art: 'geladen', gesetz: bestand.gesetz };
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

export function aktualisierungsfehlerGrund(grund: ImportFehlerGrund): MeldungsGrund {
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

/** Manuelle Sammelaktualisierung. Mit `ueberDatenbank` wird genau ein Datenbankindex abgerufen;
 * Gesetze mit Eintrag im Index werden nur dort abgeglichen; ausschließlich im Index vollständig
 * fehlende Gesetze werden direkt geprüft.
 * Scheitert der Indexabruf, wird kein Gesetz geprüft. Geschützte Gesetze werden übersprungen.
 * Ohne Datenbankfreigabe werden alle Gesetze direkt geprüft. */
export async function aktualisiereGesetze(
  kandidaten: GesetzAktualisierungsBestand[],
  fortschritt?: SammelFortschritt,
  meldungEmpfangen?: AktionsMeldungEmpfaenger,
  signal?: AbortSignal,
  optionen: { ueberDatenbank?: boolean } = {},
): Promise<GesetzAktualisierungsErgebnis> {
  const auftrag = neueSammelaktualisierung(kandidaten);
  if (signal?.aborted) return auftrag.abschliessen({ art: 'abgebrochen' });
  const start = await mitManuellerAktualisierung(() =>
    mitReferenzKontext(async (kontext) => {
      let index: Datenbankindex | undefined;
      if (optionen.ueberDatenbank && istDatenbankFreigegeben()) {
        const abruf = await rufeDatenbankindexAb(signal, meldungEmpfangen);
        if (abruf.art === 'fehler') {
          if (abruf.fehler.art === 'abbruch' || signal?.aborted)
            return auftrag.abschliessen({ art: 'abgebrochen' });
          console.error('Datenbankindex nicht abrufbar:', abruf.fehler);
          const fehlerhaft = abruf.fehler.art === 'ungueltig' || abruf.fehler.art === 'version';
          return auftrag.abschliessen({
            art: 'datenbankindexFehler',
            indexfehler: fehlerhaft ? 'fehlerhaft' : 'nichtErreichbar',
          });
        }
        index = abruf.index;
      }
      return auftrag.ausfuehren(kontext, fortschritt, meldungEmpfangen, signal, index && { index });
    }, meldungEmpfangen),
  );
  return start.gestartet
    ? start.ergebnis
    : auftrag.abschliessen({ art: 'startAbgelehnt', fehler: fehlerBeimStart(start.grund) });
}

/** Sammelauftrag mit fester Kandidatenliste; auch von den automatischen Läufen genutzt. */
export function neueSammelaktualisierung(kandidaten: GesetzAktualisierungsBestand[]) {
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
    | 'neueQuellabrufzeiten'
  > = {
    gepruefteReferenzen: [],
    uebersprungeneReferenzen: [],
    abgebrocheneReferenzen: [],
    aktualisierteReferenzen: [],
    unveraenderteGesetze: [],
    fehlgeschlagene: [],
    neueQuellabrufzeiten: [],
  };
  const erfolge: { kurztitel: string; kategorie: AktualisierungsKategorie }[] = [];

  function abschliessen(
    ende:
      | Pick<Extract<GesetzAktualisierungsErgebnis, { art: 'startAbgelehnt' }>, 'art' | 'fehler'>
      | Pick<
          Extract<GesetzAktualisierungsErgebnis, { art: 'datenbankindexFehler' }>,
          'art' | 'indexfehler'
        >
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
      datenbank?: Datenbankweg,
    ): Promise<GesetzAktualisierungsErgebnis> {
      const { melden, wirfErstenFehler } =
        erstelleFehlersicherenFortschritt<Parameters<SammelFortschritt>>(fortschritt);

      async function bearbeiten(gesetz: GesetzAktualisierungsBestand) {
        const referenz = referenzVon(gesetz);
        wartend.delete(gesetzesreferenzSchluessel(referenz));
        melden(gesetz, 'laden');
        const ergebnis = await pruefeSammelkandidat(gesetz, kontext, meldungEmpfangen, {
          datenbank,
          signal,
        });

        if (ergebnis !== 'aktuell' && ergebnis.art === 'abgebrochen') {
          ergebnisse.abgebrocheneReferenzen.push(referenz);
          melden(gesetz, 'abgebrochen');
          return;
        }
        if (ergebnis !== 'aktuell' && ergebnis.art === 'uebersprungen') {
          ergebnisse.uebersprungeneReferenzen.push(referenz);
          if (ergebnis.fehler) {
            melden(gesetz, 'uebersprungen', ergebnis.fehler);
            meldeAktualisierungsfehler(gesetz, ergebnis.fehler, meldungEmpfangen);
          } else {
            melden(gesetz, ergebnis.geschuetzt ? 'geschuetzt' : 'uebersprungen');
          }
          return;
        }

        ergebnisse.gepruefteReferenzen.push(referenz);
        if (ergebnis === 'aktuell') {
          erfolge.push({ kurztitel: gesetz.kurztitel, kategorie: 'unveraendert' });
          melden(gesetz, 'ok', { kategorie: 'unveraendert' });
          return;
        }
        // Regulär geprüft ohne Übernahme: weder Erfolg noch Fehler, keine neue Q.
        if (ergebnis.art === 'keineUebernahme') {
          melden(gesetz, 'ok', { keineUebernahme: true });
          return;
        }
        if (ergebnis.art === 'fehler') {
          ergebnisse.fehlgeschlagene.push({ gesetz: referenz, fehler: ergebnis.fehler });
          melden(gesetz, 'fehler', ergebnis.fehler);
          meldeAktualisierungsfehler(gesetz, ergebnis.fehler, meldungEmpfangen);
          return;
        }

        verbucheErfolg(gesetz, referenz, ergebnis);
      }

      function verbucheErfolg(
        gesetz: GesetzAktualisierungsBestand,
        referenz: Gesetzesreferenz,
        ergebnis: Extract<AktualisierungsErgebnis, { art: 'erfolg' }>,
      ) {
        erfolge.push({ kurztitel: gesetz.kurztitel, kategorie: ergebnis.kategorie });
        const { quellabrufzeit } = ergebnis.gesetz;
        if (quellabrufzeit)
          ergebnisse.neueQuellabrufzeiten.push({ gesetz: referenz, quellabrufzeit });
        if (ergebnis.kategorie === 'unveraendert')
          ergebnisse.unveraenderteGesetze.push(ergebnis.gesetz);
        else ergebnisse.aktualisierteReferenzen.push(referenz);
        melden(gesetz, 'ok', { kategorie: ergebnis.kategorie });
      }

      await parallelMitLimit([...wartend.values()], 10, bearbeiten, signal);
      wirfErstenFehler();
      return abschliessen({
        art: signal?.aborted || datenbankAbgeschaltet(datenbank) ? 'abgebrochen' : 'abgeschlossen',
      });
    },
  };
}

/** Indexsnapshot eines Sammellaufs. `nurDatenbank`: automatischer Datenbanklauf ohne
 * Direktabruf; der vorherige gültige Index dient nur dem Erkennen neuer EU-Blockaden. */
interface Datenbankweg {
  index: Datenbankindex;
  nurDatenbank?: { vorherigerIndex: Datenbankindex | null };
}

/** Entfällt die Datenbankfreigabe während eines Laufs mit Index, bricht der ganze Lauf ab. */
function datenbankAbgeschaltet(datenbank: Datenbankweg | undefined): boolean {
  return datenbank !== undefined && !istDatenbankFreigegeben();
}

/** Datenbankweg, sofern ein Index vorliegt; nur ein im Index vollständig fehlendes Gesetz
 * direkt, im automatischen Datenbanklauf stattdessen ohne Übernahme abgeschlossen.
 * `aktuell`: Datenbankangebot nicht neuer als der Bestand (zählt als unverändert). */
async function pruefeSammelkandidat(
  gesetz: GesetzAktualisierungsBestand,
  kontext: ReferenzKontext,
  meldungEmpfangen: AktionsMeldungEmpfaenger | undefined,
  { datenbank, signal }: { datenbank?: Datenbankweg; signal?: AbortSignal },
): Promise<EinzelaktualisierungsErgebnis | 'aktuell'> {
  const weiterleitung = erzeugeAktionsMeldungsWeiterleitung(meldungEmpfangen, (meldung) => {
    const praefix = `${gesetz.kurztitel}: `;
    const text = meldung.text.startsWith(praefix)
      ? meldung.text.slice(praefix.length)
      : meldung.text;
    meldungEmpfangen?.({
      ...meldung,
      betroffen: meldung.betroffen ?? (meldung.grund ? gesetz.kurztitel : undefined),
      text: `${gesetz.kurztitel} (${gesetz.normgeber}): ${text}`,
    });
  });
  // Kein Wechsel auf den Direktweg, wenn die Datenbank während des Laufs abgeschaltet wurde
  // (vor und nach dem Datenbankabgleich geprüft).
  if (datenbankAbgeschaltet(datenbank)) return { art: 'abgebrochen' };
  try {
    const ueberDatenbank = datenbank
      ? await pruefeUeberDatenbank(
          gesetz,
          datenbank.index,
          weiterleitung,
          meldungEmpfangen,
          signal,
          datenbank.nurDatenbank,
        )
      : 'direkt';
    if (ueberDatenbank !== 'direkt') return ueberDatenbank;
    if (datenbank?.nurDatenbank) return { art: 'keineUebernahme' };
    if (datenbankAbgeschaltet(datenbank)) return { art: 'abgebrochen' };
    return await pruefeGesetz(gesetz, kontext, () => {}, weiterleitung, signal);
  } catch (ursache) {
    return { art: 'fehler', fehler: fehlerAusUrsache(ursache) };
  }
}
