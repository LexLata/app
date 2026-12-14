// Gleichartige Fassungen eines installierten Gesetzes anhand eines Indexsnapshots abgleichen.
import { parseGesetzesXML } from '@/lib/darstellung/darstellung.index';
import {
  erzeugeAktionsMeldungsSammlung,
  type AktionsMeldungEmpfaenger,
} from '@/lib/domain/app/aktionsMeldung';
import type { EuFassung } from '@/lib/domain/gesetz/euFassungsvertrag';
import {
  installierteEuFassung,
  waehleEuFassung,
  type EuFassungsblockade,
} from '@/lib/domain/gesetz/euFassungswahl';
import { leseEuFassung } from '@/lib/einstellungen/einstellungen.index';
import { istVorAktualisierungGeschuetzt } from '@/lib/domain/gesetz/gesetzInfos';
import type { GesetzDarstellung, Gesetzesreferenz } from '@/lib/domain/gesetz/gesetzTypes';
import {
  gesetzesXMLOhneVeraenderlicheFelder,
  mitGesetzesXMLImportmetadaten,
} from '@/lib/domain/gesetz/gesetzesXMLReferenz';
import { NORMGEBER_EU } from '@/lib/domain/gesetz/normgeber';
import {
  EU_FASSUNGEN,
  vergleicheDatenbankzeiten,
  type Datenbankindex,
} from '@/lib/import/intern/datenbankvertrag/datenbankvertrag.index';
import {
  datenbankabruffehlerErgebnis,
  findeDatenbankGesetzesangebot,
  istDatenbankFreigegeben,
  ladeDatenbankGesetz,
} from '@/lib/import/intern/datenbankzugriff/datenbankzugriff.index';
import { speichereImportGesetz } from '@/lib/import/intern/importabschluss/importabschluss.index';
import type { ImportFehler } from '@/lib/import/intern/importvertrag.types';
import { pruefeGesetzDatei } from '@/lib/persistenz/gesetz/gesetz.index';
import { dateiBasis, meldePersistenzBefund } from '@/lib/persistenz/kern/kern.index';
import { versucheGesetzSperreZuErhalten } from '@/lib/plattform/gesetz-vorgangssperre/gesetz-vorgangssperre.index';
import { isoZeitstempel } from '@/lib/utils/xmlVerarbeitung';

/** `blockade`: Eine verfügbare reine Konsolidierung bleibt mangels gewünschter kombinierter
 * Fassung unübernommen (`EuFassungsblockade`); Q/N beziehen sich nur auf den übernommenen
 * bzw. bestätigten Stand. `blockiert`: keine Übernahme oder Bestätigung. */
type DatenbankabgleichErgebnis =
  | { art: 'aktualisiert'; gesetz: GesetzDarstellung; blockade?: Abgleichblockade }
  | { art: 'bestaetigt'; gesetz: GesetzDarstellung; blockade?: Abgleichblockade }
  | { art: 'nichtErforderlich'; blockade?: Abgleichblockade }
  | { art: 'blockiert'; blockade: Abgleichblockade }
  | { art: 'abgebrochen' }
  | { art: 'nichtVerfuegbar'; grund: 'fehlt' | 'geschuetzt' | 'keinAngebot' | 'fassung' }
  | { art: 'fehler'; fehler: ImportFehler };

/** `bereitsErkennbar`: Der vorherige gültige Index zeigte für den aktuellen lokalen Stand
 * dieselbe Blockade; nur gesetzt, wenn ein Vergleichsstand übergeben wurde. */
export type Abgleichblockade = EuFassungsblockade & { bereitsErkennbar?: true };

interface Abgleichoptionen {
  signal?: AbortSignal;
  meldungEmpfangen?: AktionsMeldungEmpfaenger;
  /** Vorheriger gültiger Index zum Erkennen bereits bestehender EU-Blockaden; null: keiner. */
  vorherigerIndex?: Datenbankindex | null;
}

/** Prüft den installierten Bestand unter der appweiten Gesetzesvorgangssperre.
 * Bestätigt oder ersetzt ausschließlich aus dem geeigneten Datenbankangebot; ist ein
 * EU-Angebot technisch nicht beschaffbar, ersatzweise aus dem der installierten Fassungsart.
 * Nie ein Abruf aus der Originalquelle. */
export async function gleicheGesetzMitDatenbankAb(
  referenz: Gesetzesreferenz,
  index: Datenbankindex,
  { signal, meldungEmpfangen, vorherigerIndex }: Abgleichoptionen = {},
): Promise<DatenbankabgleichErgebnis> {
  if (signal?.aborted) return { art: 'abgebrochen' };

  const sammlung = erzeugeAktionsMeldungsSammlung();
  let weitergereicht = 0;
  const abmelden = sammlung.abonnieren(() => {
    for (const meldung of sammlung.meldungen().slice(weitergereicht)) {
      weitergereicht++;
      meldePersistenzBefund(meldung, meldungEmpfangen);
    }
  });

  try {
    const freigeben = await versucheGesetzSperreZuErhalten(referenz);
    if (!freigeben) return fehler('beschaeftigt', 'Gesetz wird bereits bearbeitet.');
    try {
      return await abgleichen(referenz, index, {
        signal,
        meldungEmpfangen: sammlung.meldungEmpfangen,
        vorherigerIndex,
      });
    } finally {
      try {
        await sammlung.warteAufAbschluss();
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
              text: `${referenz.kurztitel}: Es ist unklar, ob die Sperre für die Bearbeitung des Gesetzes aufgehoben wurde.`,
            },
            meldungEmpfangen,
          );
        }
      }
    }
  } catch (ursache) {
    return fehler('sonstiger', String(ursache));
  } finally {
    abmelden();
  }
}

async function abgleichen(
  referenz: Gesetzesreferenz,
  index: Datenbankindex,
  { signal, meldungEmpfangen, vorherigerIndex }: Abgleichoptionen,
): Promise<DatenbankabgleichErgebnis> {
  if (signal?.aborted) return { art: 'abgebrochen' };
  const gelesen = await pruefeGesetzDatei(dateiBasis(referenz), meldungEmpfangen);
  if (gelesen.status === 'fehlt') return { art: 'nichtVerfuegbar', grund: 'fehlt' };
  if (gelesen.status !== 'gueltig')
    return fehler('laden', 'Das vorhandene Gesetz konnte nicht verlässlich geprüft werden.');

  const { gesetz: bestand, inhalt: altesXML } = gelesen;
  if (istVorAktualisierungGeschuetzt(bestand))
    return { art: 'nichtVerfuegbar', grund: 'geschuetzt' };

  const optionen = { signal, meldungEmpfangen };
  const wahl = waehleAngebot(bestand, referenz, index);
  let versuch = await gleicheAngebotAb(bestand, altesXML, referenz, index, wahl, optionen);
  let abschluss = wahl;
  // Technisch nicht beschaffbares EU-Angebot: einmal ein geeignetes Angebot der installierten
  // Art aus demselben Snapshot prüfen. Abbruch und Speicherfehler lösen keinen Versuch aus.
  if (versuch.art === 'beschaffungsfehler' && wahl.art === 'angebot' && wahl.fassung) {
    const ersatz = waehleAngebot(bestand, referenz, index, [wahl.fassung]);
    if (ersatz.art === 'angebot') {
      abschluss = ersatz;
      versuch = await gleicheAngebotAb(bestand, altesXML, referenz, index, ersatz, optionen);
    }
  }
  const ergebnis: DatenbankabgleichErgebnis =
    versuch.art === 'beschaffungsfehler' ? { art: 'fehler', fehler: versuch.fehler } : versuch;
  const blockade =
    abschluss.blockade &&
    vergleicheBlockade(abschluss.blockade, bestand, referenz, vorherigerIndex);
  return blockade ? mitBlockade(ergebnis, blockade) : ergebnis;
}

/** Technischer Fehler vor Speicherbeginn beim Beschaffen oder Lesen des gewählten Angebots. */
type Abgleichversuch =
  DatenbankabgleichErgebnis | { art: 'beschaffungsfehler'; fehler: ImportFehler };

async function gleicheAngebotAb(
  bestand: GesetzDarstellung,
  altesXML: string,
  referenz: Gesetzesreferenz,
  index: Datenbankindex,
  wahl: Angebotswahl,
  { signal, meldungEmpfangen }: Pick<Abgleichoptionen, 'signal' | 'meldungEmpfangen'>,
): Promise<Abgleichversuch> {
  if (wahl.art === 'keine') return { art: 'nichtVerfuegbar', grund: wahl.grund };
  const { angebot, fassung, wechsel } = wahl;
  // Abschaltung der Datenbank wirkt wie Abbruch vor Übernahme oder Abruf.
  if (signal?.aborted || !istDatenbankFreigegeben()) return { art: 'abgebrochen' };
  // Ein gewünschter Fassungswechsel hängt nicht von den lokalen Zeiten ab.
  const lokaleZeiten = wechsel ? {} : bestand;
  switch (vergleicheDatenbankzeiten(lokaleZeiten, angebot)) {
    case 'keineUebernahme':
      return { art: 'nichtErforderlich' };
    case 'ungueltigesAngebot':
      return beschaffungsfehler('format', 'Die Zeitangaben des Datenbankangebots sind ungültig.');
    case 'bestaetigen':
      return await speichereStand(bestand, altesXML, angebot, { meldungEmpfangen });
    case 'herunterladen':
      return await gleicheHeruntergeladenesGesetzAb(
        bestand,
        altesXML,
        ladeDatenbankGesetz(index, referenz, fassung, signal),
        { signal, meldungEmpfangen, wechsel },
      );
  }
}

type Angebotswahl =
  | { art: 'keine'; grund: 'keinAngebot' | 'fassung'; blockade?: EuFassungsblockade }
  | {
      art: 'angebot';
      angebot: NonNullable<ReturnType<typeof findeDatenbankGesetzesangebot>>;
      fassung?: EuFassung;
      wechsel: boolean;
      blockade?: EuFassungsblockade;
    };

function waehleAngebot(
  bestand: GesetzDarstellung,
  referenz: Gesetzesreferenz,
  index: Datenbankindex,
  nichtBeschaffbar: readonly EuFassung[] = [],
): Angebotswahl {
  if (bestand.normgeber !== NORMGEBER_EU) {
    const angebot = findeDatenbankGesetzesangebot(index, referenz);
    return angebot
      ? { art: 'angebot', angebot, wechsel: false }
      : { art: 'keine', grund: 'keinAngebot' };
  }
  const angebote = EU_FASSUNGEN.flatMap((fassung) => {
    const angebot = findeDatenbankGesetzesangebot(index, referenz, fassung);
    return angebot ? [{ ...angebot, fassung }] : [];
  });
  const wahl = waehleEuFassung(
    installierteEuFassung(bestand),
    leseEuFassung(),
    angebote,
    nichtBeschaffbar,
  );
  const blockade = 'blockade' in wahl && wahl.blockade ? { blockade: wahl.blockade } : {};
  if (wahl.art === 'keine')
    return {
      art: 'keine',
      grund: wahl.grund === 'aelterStichtag' ? 'fassung' : 'keinAngebot',
      ...blockade,
    };
  return {
    art: 'angebot',
    angebot: wahl.angebot,
    fassung: wahl.angebot.fassung,
    wechsel: wahl.art === 'wechsel',
    ...blockade,
  };
}

/** Vergleicht mit dem vorherigen gültigen Index für die aktuelle lokale Situation und
 * Präferenz; keine Rekonstruktion früherer Präferenzen oder Meldungen. */
function vergleicheBlockade(
  blockade: EuFassungsblockade,
  bestand: GesetzDarstellung,
  referenz: Gesetzesreferenz,
  vorherigerIndex: Datenbankindex | null | undefined,
): Abgleichblockade {
  if (!vorherigerIndex) return blockade;
  const vorher = waehleAngebot(bestand, referenz, vorherigerIndex).blockade;
  return vorher?.stichtag === blockade.stichtag
    ? { ...blockade, bereitsErkennbar: true }
    : blockade;
}

/** Blockade nach dem tatsächlichen Abschluss ausweisen, auch bei Übernahme eines älteren
 * kombinierten Angebots; Fehler und Abbruch bleiben ohne Hinweis. */
function mitBlockade(
  ergebnis: DatenbankabgleichErgebnis,
  blockade: Abgleichblockade,
): DatenbankabgleichErgebnis {
  switch (ergebnis.art) {
    case 'nichtVerfuegbar':
      return ergebnis.grund === 'keinAngebot' || ergebnis.grund === 'fassung'
        ? { art: 'blockiert', blockade }
        : ergebnis;
    case 'aktualisiert':
    case 'bestaetigt':
    case 'nichtErforderlich':
      return { ...ergebnis, blockade };
    case 'blockiert':
    case 'abgebrochen':
    case 'fehler':
      return ergebnis;
  }
}

async function gleicheHeruntergeladenesGesetzAb(
  bestand: GesetzDarstellung,
  altesXML: string,
  abruf: ReturnType<typeof ladeDatenbankGesetz>,
  { signal, meldungEmpfangen, wechsel }: Abgleichoptionen & { wechsel: boolean },
): Promise<Abgleichversuch> {
  const datei = await abruf;
  if (datei.art === 'nicht_verfuegbar') return { art: 'nichtVerfuegbar', grund: 'keinAngebot' };
  if (datei.art === 'fehler') {
    const abruffehler = datenbankabruffehlerErgebnis(datei.fehler);
    return abruffehler.art === 'abgebrochen'
      ? abruffehler
      : { art: 'beschaffungsfehler', fehler: abruffehler.fehler };
  }

  // Nach einem Konsistenzabruf des Index kann ein anderes Angebot bestätigt worden sein.
  const nachAbruf = vergleicheDatenbankzeiten(wechsel ? {} : bestand, datei);
  if (nachAbruf === 'keineUebernahme') return { art: 'nichtErforderlich' };
  if (nachAbruf === 'ungueltigesAngebot')
    return beschaffungsfehler('format', 'Die Zeitangaben der Datenbankdatei sind ungültig.');
  const gesetz = parseGesetzesXML(datei.xml);
  if (!gesetz)
    return beschaffungsfehler('format', 'Das geladene GesetzesXML konnte nicht gelesen werden.');
  if (!wechsel && istAeltererStichtag(bestand, gesetz.fassung?.stichtag))
    return { art: 'nichtVerfuegbar', grund: 'fassung' };

  const gleicherInhalt =
    gesetzesXMLOhneVeraenderlicheFelder(altesXML, bestand) ===
    gesetzesXMLOhneVeraenderlicheFelder(datei.xml, bestand);
  if (signal?.aborted || !istDatenbankFreigegeben()) return { art: 'abgebrochen' };
  return await speichereStand(gleicherInhalt ? bestand : gesetz, altesXML, datei, {
    meldungEmpfangen,
    neuerInhalt: gleicherInhalt ? undefined : datei.xml,
  });
}

function istAeltererStichtag(gesetz: GesetzDarstellung, stichtag: string | undefined): boolean {
  const lokal = gesetz.fassung?.stichtag;
  return Boolean(lokal && stichtag && stichtag < lokal);
}

async function speichereStand(
  gesetz: GesetzDarstellung,
  altesXML: string,
  { quellabrufzeit, letzteNeuerung }: { quellabrufzeit: Date; letzteNeuerung: Date },
  {
    neuerInhalt,
    meldungEmpfangen,
  }: { neuerInhalt?: string; meldungEmpfangen?: AktionsMeldungEmpfaenger },
): Promise<DatenbankabgleichErgebnis> {
  const geaendert = neuerInhalt !== undefined;
  const stand: GesetzDarstellung = {
    ...gesetz,
    quellabrufzeit,
    letzteNeuerung,
    quellabrufzeitVorhanden: true,
    letzteNeuerungVorhanden: true,
    importweg: geaendert ? 'datenbank' : gesetz.importweg,
  };
  const xml = mitGesetzesXMLImportmetadaten(neuerInhalt ?? altesXML, {
    quellabrufzeit: isoZeitstempel(quellabrufzeit),
    letzteNeuerung: isoZeitstempel(letzteNeuerung),
    ...(geaendert ? { importweg: 'datenbank' } : {}),
  });
  const speicherfehler = await speichereImportGesetz(
    stand,
    xml,
    meldungEmpfangen,
    geaendert ? undefined : { erwartetesXML: altesXML, titelabgleich: false },
  );
  return speicherfehler
    ? { art: 'fehler', fehler: speicherfehler }
    : { art: geaendert ? 'aktualisiert' : 'bestaetigt', gesetz: stand };
}

function fehler(grund: ImportFehler['grund'], meldung: string): DatenbankabgleichErgebnis {
  return { art: 'fehler', fehler: { grund, meldung } };
}

function beschaffungsfehler(grund: ImportFehler['grund'], meldung: string): Abgleichversuch {
  return { art: 'beschaffungsfehler', fehler: { grund, meldung } };
}
