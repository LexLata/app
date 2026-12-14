// Fachliche Belegung der beiden automatischen Wege für den appweiten Koordinator:
// Datenbankweg zuerst, danach Direktkandidaten aus den dann aktuellen lokalen Q.
import type { LesbarerSuchverzeichniseintrag } from '@/lib/domain/app/oeffnen/oeffnen.index';
import { gesetzesreferenzSchluessel } from '@/lib/domain/gesetz/gesetzesreferenz';
import type {
  AutomatischeAktualisierungErgebnis,
  AutomatischeDatenbankaktualisierungErgebnis,
  GesetzAktualisierungsErgebnis,
} from './aktualisierung.types';
import {
  ermittleDirektkandidaten,
  ermittleUngeschuetzteGesetze,
  istQuellabrufFaellig,
} from './aktualisierungsKandidaten';
import {
  fuehreAutomatischenLaufAus,
  type AutomatischerLauf,
  type Wegabschluss,
} from './automatischeLaufkoordination';

interface Wegeauftrag {
  gesetze: readonly LesbarerSuchverzeichniseintrag[];
  datenbankintervallMs: number | null;
  direktintervallMs: number | null;
  datenbankweg: Wegausfuehrung;
  direktweg: Wegausfuehrung;
  signal: AbortSignal;
  jetzt?: () => number;
}

/** Abschluss eines ausgeführten Wegs; neue Q gehen in die Auswertung des nächsten Wegs ein. */
export interface AutomatischerWegbericht {
  abschluss: Wegabschluss;
  neueQuellabrufzeiten?: GesetzAktualisierungsErgebnis['neueQuellabrufzeiten'];
}

type Wegergebnis =
  AutomatischeAktualisierungErgebnis | AutomatischeDatenbankaktualisierungErgebnis | undefined;

/** Bericht eines automatischen Wegs: Abschluss und die neuen Q eines ausgeführten Laufs. */
export function automatischerWegbericht(ergebnis: Wegergebnis): AutomatischerWegbericht {
  const abschluss = automatischerWegabschluss(ergebnis);
  return ergebnis?.art === 'ausgefuehrt'
    ? { abschluss, neueQuellabrufzeiten: ergebnis.ergebnis.neueQuellabrufzeiten }
    : { abschluss };
}

type Wegausfuehrung = (
  gesetze: LesbarerSuchverzeichniseintrag[],
  signal: AbortSignal,
) => Promise<AutomatischerWegbericht>;

/** Ordnet ein Ergebnis eines automatischen Wegs der Fortschreibungsregel zu.
 * Nicht gestartet, zurückgestellt, ohne Verbindung oder Index: Fehlschlag.
 * Unerreichbare Quellen und fehlgeschlagene Importindizes zählen als Fehler. Abgebrochene
 * und nicht angebotene Importindizes zählen weder als Versuch noch als Fehler. */
function automatischerWegabschluss(ergebnis: Wegergebnis): Wegabschluss {
  if (!ergebnis) return 'fehlschlag';
  if (ergebnis.art === 'abgebrochen') return 'abgebrochen';
  if (ergebnis.art !== 'ausgefuehrt') return 'fehlschlag';
  const { ergebnis: lauf } = ergebnis;
  if (lauf.art === 'abgebrochen') return 'abgebrochen';
  const weitere =
    'importindizes' in ergebnis
      ? importindexzaehlung(ergebnis.importindizes)
      : { versuche: ergebnis.nichtErreichbar, fehler: ergebnis.nichtErreichbar };
  const versuche = lauf.gepruefteReferenzen.length + weitere.versuche;
  const fehler = lauf.fehlgeschlagene.length + weitere.fehler;
  if (versuche === 0) return 'keineKandidaten';
  if (fehler === 0) return 'erfolg';
  return fehler >= versuche ? 'fehlschlag' : 'teilfehler';
}

function importindexzaehlung(
  importindizes: Extract<
    AutomatischeDatenbankaktualisierungErgebnis,
    { art: 'ausgefuehrt' }
  >['importindizes'],
) {
  const versucht = importindizes.filter(
    (teil) => teil.art !== 'nichtVerfuegbar' && teil.art !== 'abgebrochen',
  );
  return {
    versuche: versucht.length,
    fehler: versucht.filter((teil) => teil.art === 'fehler').length,
  };
}

function mitNeuenQuellabrufzeiten(
  gesetze: LesbarerSuchverzeichniseintrag[],
  neu: AutomatischerWegbericht['neueQuellabrufzeiten'] = [],
): LesbarerSuchverzeichniseintrag[] {
  if (!neu.length) return gesetze;
  const zeiten = new Map(
    neu.map(({ gesetz, quellabrufzeit }) => [gesetzesreferenzSchluessel(gesetz), quellabrufzeit]),
  );
  return gesetze.map((gesetz) => {
    const quellabrufzeit = zeiten.get(gesetzesreferenzSchluessel(gesetz));
    return quellabrufzeit ? { ...gesetz, quellabrufzeit } : gesetz;
  });
}

/** Regulärer automatischer Lauf über den appweiten Koordinator. Intervalle null = Nie.
 * Der Datenbankweg erhält den ganzen Bestand; der Direktweg nur Direktkandidaten nach
 * G = min(I/2, 72 h) aus den nach dem Datenbankweg aktuellen lokalen Q, ohne Index.
 * Ohne Direktkandidaten wird der Direktweg nicht ausgeführt (keine Kandidaten). */
export function fuehreRegulaerenAutomatischenLaufAus({
  gesetze,
  datenbankintervallMs,
  direktintervallMs,
  datenbankweg,
  direktweg,
  signal,
  jetzt = Date.now,
}: Wegeauftrag): Promise<AutomatischerLauf> {
  let bestand = [...gesetze];
  return fuehreAutomatischenLaufAus({
    signal,
    jetzt,
    wege: {
      datenbank: {
        intervallMs: datenbankintervallMs,
        async fuehreAus(wegsignal) {
          const bericht = await datenbankweg(bestand, wegsignal);
          bestand = mitNeuenQuellabrufzeiten(bestand, bericht.neueQuellabrufzeiten);
          return bericht.abschluss;
        },
      },
      direkt: {
        intervallMs: direktintervallMs,
        async fuehreAus(wegsignal) {
          if (direktintervallMs === null) return 'keineKandidaten';
          const kandidaten = ermittleDirektkandidaten(bestand, direktintervallMs, jetzt());
          if (!kandidaten.length) return 'keineKandidaten';
          return (await direktweg(kandidaten, wegsignal)).abschluss;
        },
      },
    },
  });
}

/** Ergebnis der gezielten Prüfung je ausgeführtem Weg; nicht ausgeführte Wege fehlen. */
export interface GezieltePruefung {
  datenbank?: Wegabschluss;
  direkt?: Wegabschluss;
}

/** Gezielte Prüfung übernommener Gesetze nach Datei-Import. Kein Koordinator, keine
 * Betriebszeitpunkte. Datenbankweg (aktiv) für ungeschützte Gesetze mit fehlender,
 * ungültiger oder zukünftiger Q bzw. Q mindestens ein Datenbankintervall alt; danach
 * Direktweg (aktiv) nur für Direktkandidaten nach G aus den dann aktuellen Q. Ein
 * Fehlschlag des Datenbankwegs erweitert die Direktauswahl nicht. */
export async function fuehreGezieltePruefungAus({
  gesetze,
  datenbankintervallMs,
  direktintervallMs,
  datenbankweg,
  direktweg,
  signal,
  jetzt = Date.now,
}: Wegeauftrag): Promise<GezieltePruefung> {
  const ergebnis: GezieltePruefung = {};
  let bestand = [...gesetze];
  if (datenbankintervallMs !== null && !signal.aborted) {
    const zeit = jetzt();
    const auswahl = ermittleUngeschuetzteGesetze(bestand).filter((gesetz) =>
      istQuellabrufFaellig(gesetz, datenbankintervallMs, zeit),
    );
    if (auswahl.length) {
      const bericht = await datenbankweg(auswahl, signal);
      ergebnis.datenbank = bericht.abschluss;
      bestand = mitNeuenQuellabrufzeiten(bestand, bericht.neueQuellabrufzeiten);
    }
  }
  if (direktintervallMs !== null && !signal.aborted) {
    const kandidaten = ermittleDirektkandidaten(bestand, direktintervallMs, jetzt());
    if (kandidaten.length) ergebnis.direkt = (await direktweg(kandidaten, signal)).abschluss;
  }
  return ergebnis;
}
