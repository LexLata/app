// Intervalle beider automatischer Aktualisierungswege: liest sie, liefert die Wartezeiten
// und bewertet ihre Kombination für den Hinweis in den Einstellungen.
// Bearbeitet werden sie über useEinstellungsbearbeitung.
import {
  einstellungen,
  type DirektAktualisierungsintervall,
  type DatenbankAktualisierungsintervall,
} from '@/lib/einstellungen/einstellungen.index';
import { aktualitaetsgrenzeMs } from './aktualisierungsKandidaten';

const STUNDE_MS = 60 * 60 * 1000;
const TAG_MS = 24 * STUNDE_MS;
/** Täglicher Rhythmus der Datenbankpflege; kein Verfügbarkeitsversprechen. */
const DATENBANKPFLEGE_MS = TAG_MS;

/** Millisekunden je Direktintervall; 'nie' ergibt null. */
const DIREKTINTERVALL_MS: Record<DirektAktualisierungsintervall, number | null> = {
  nie: null,
  taeglich: TAG_MS,
  woechentlich: 7 * TAG_MS,
  zweiwoechentlich: 14 * TAG_MS,
};

/** Millisekunden je Datenbankintervall; 'nie' ergibt null. */
const DATENBANKINTERVALL_MS: Record<DatenbankAktualisierungsintervall, number | null> = {
  nie: null,
  stuendlich: STUNDE_MS,
  sechsstuendlich: 6 * STUNDE_MS,
  taeglich: TAG_MS,
  woechentlich: 7 * TAG_MS,
};

/** Nutzerwerte beider automatischer Wege. */
export interface Aktualisierungsintervalle {
  datenbankVerwenden: boolean;
  datenbankIntervall: DatenbankAktualisierungsintervall;
  direktIntervall: DirektAktualisierungsintervall;
}

/** Wirksame Intervalle; null = Nie. Ohne Freigabe der LexLata-Datenbank ist der
 * Datenbankweg Nie, das gespeicherte Datenbankintervall bleibt unverändert. */
function wirksameIntervalle(werte: Aktualisierungsintervalle) {
  return {
    datenbankMs: werte.datenbankVerwenden ? DATENBANKINTERVALL_MS[werte.datenbankIntervall] : null,
    direktMs: DIREKTINTERVALL_MS[werte.direktIntervall],
  };
}

/** Wirksame Intervalle beider automatischer Wege zum Lesezeitpunkt; null = Nie. */
export function leseAutomatischeIntervalle(): {
  datenbankMs: number | null;
  direktMs: number | null;
} {
  return wirksameIntervalle({
    datenbankVerwenden: einstellungen.datenbankVerwenden.lese(),
    datenbankIntervall: einstellungen.datenbankAktualisierungsintervall.lese(),
    direktIntervall: einstellungen.direktAktualisierungsintervall.lese(),
  });
}

/** Rein informativer Hinweis zur Kombination der Intervalle:
 * - 'ohneDatenbankautomatik': Direktweg aktiv, Datenbankweg aus (Checkbox aus oder Nie);
 * - 'haeufigeDirektabrufe': beide aktiv und G <= 24 h + Datenbankintervall;
 * - 'keineAutomatik': beide Wege aus;
 * - null: kein Hinweis. */
export type Intervallhinweis = 'ohneDatenbankautomatik' | 'haeufigeDirektabrufe' | 'keineAutomatik';

export function bewerteIntervalle(werte: Aktualisierungsintervalle): Intervallhinweis | null {
  const { datenbankMs, direktMs } = wirksameIntervalle(werte);
  if (direktMs === null) return datenbankMs === null ? 'keineAutomatik' : null;
  if (datenbankMs === null) return 'ohneDatenbankautomatik';
  return aktualitaetsgrenzeMs(direktMs) <= DATENBANKPFLEGE_MS + datenbankMs
    ? 'haeufigeDirektabrufe'
    : null;
}
