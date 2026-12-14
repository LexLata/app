// Offline-Lesen und atomar bestätigter Indexabruf unter nativer Koordination.
import type { AktionsMeldungEmpfaenger } from '@/lib/domain/app/aktionsMeldung';
import {
  appPruefzeitpunkt,
  DatenbankindexVersionFehler,
  leseDatenbankindex,
  type Datenbankindex,
} from '@/lib/import/intern/datenbankvertrag/datenbankvertrag.index';
import { pruefeSchemaversion } from '@/lib/persistenz/kern/kern.index';
import {
  rufeBefehl,
  type IndexAbrufFehler,
  type NativerIndexabschluss,
} from '@/lib/plattform/tauri-befehle/tauri-befehle.index';
import { AktualisierungAbgebrochen } from '@/lib/import/intern/quellenabruf/quellenabruf.index';
import { DatenbankHttpFehler, ladeDatenbankXML } from './datenbankHttp';
import { istDatenbankFreigegeben } from './datenbankfreigabe';

const DATEI = 'datenbankindex.xml';
const BEREICH = 'datenbankindex';

type IndexFehler = IndexAbrufFehler | { art: 'koordination'; meldung: string };
type OfflineStand =
  | { art: 'gueltig'; index: Datenbankindex }
  | { art: 'fehlend' | 'abgeschaltet' }
  | { art: 'ungueltig' | 'version' | 'lesen'; meldung: string };
type IndexAbruf =
  { art: 'gueltig'; index: Datenbankindex } | { art: 'fehler'; fehler: IndexFehler };

function validierungsfehler(ursache: unknown) {
  return {
    art: ursache instanceof DatenbankindexVersionFehler ? 'version' : 'ungueltig',
    meldung: String(ursache),
  } as const;
}

/** Liest den gespeicherten Stand ohne Netz. Nur ein gültiger Stand erlaubt Aussagen über Angebote.
 * Ohne Datenbankfreigabe wird der gespeicherte Index nicht verwendet ('abgeschaltet'). */
export async function liesGespeichertenDatenbankindex(
  meldungEmpfangen?: AktionsMeldungEmpfaenger,
): Promise<OfflineStand> {
  if (!istDatenbankFreigegeben()) return { art: 'abgeschaltet' };
  let xml;
  try {
    xml = await rufeBefehl('datenbankindex_lesen');
    if (xml === null) return { art: 'fehlend' };
  } catch (ursache) {
    return { art: 'lesen', meldung: String(ursache) };
  }
  try {
    return { art: 'gueltig', index: leseDatenbankindex(xml, appPruefzeitpunkt()) };
  } catch (ursache) {
    if (ursache instanceof DatenbankindexVersionFehler)
      await pruefeSchemaversion(xml, meldungEmpfangen);
    return validierungsfehler(ursache);
  }
}

async function beendeIndexabrufOhneSpeicherung(token: string): Promise<void> {
  try {
    await rufeBefehl('app_vorgang_abschliessen', { bereich: BEREICH, token });
  } catch {
    // Der ursprüngliche Abschluss kann bereits erfolgt oder das Fenster geschlossen sein.
  }
}

/** Ein Aufrufer kann sein Warten abbrechen. Ein verspätet erhaltener eigener Token wird freigegeben. */
async function beginneIndexabruf(signal?: AbortSignal) {
  if (signal?.aborted) throw new AktualisierungAbgebrochen();
  const beginn = rufeBefehl('app_vorgang_beginnen', { bereich: BEREICH });
  if (!signal) return beginn;
  let abbruch = () => {};
  try {
    return await new Promise<Awaited<typeof beginn>>((resolve, reject) => {
      abbruch = () => reject(new AktualisierungAbgebrochen());
      signal.addEventListener('abort', abbruch, { once: true });
      if (signal.aborted) abbruch();
      void beginn.then((antwort) => {
        if (signal.aborted) {
          if (antwort.art === 'erworben') void beendeIndexabrufOhneSpeicherung(antwort.token);
          return;
        }
        // Übergabe des Tokens im selben Schritt wie die Abbruchprüfung.
        resolve(antwort);
      }, reject);
    });
  } finally {
    signal.removeEventListener('abort', abbruch);
  }
}

async function ladeGeprueftenIndex(
  signal?: AbortSignal,
  meldungEmpfangen?: AktionsMeldungEmpfaenger,
): Promise<NativerIndexabschluss> {
  let xml;
  try {
    xml = await ladeDatenbankXML(DATEI, signal);
  } catch (ursache) {
    if (ursache instanceof AktualisierungAbgebrochen) return { Err: { art: 'abbruch' } };
    if (ursache instanceof DatenbankHttpFehler)
      return { Err: { art: 'http', status: ursache.status } };
    return { Err: { art: 'abruf', meldung: String(ursache) } };
  }
  try {
    leseDatenbankindex(xml, appPruefzeitpunkt());
  } catch (ursache) {
    if (ursache instanceof DatenbankindexVersionFehler)
      await pruefeSchemaversion(xml, meldungEmpfangen);
    return { Err: validierungsfehler(ursache) };
  }
  return signal?.aborted ? { Err: { art: 'abbruch' } } : { Ok: xml };
}

function gepruefterAbschluss(ergebnis: NativerIndexabschluss): IndexAbruf {
  if ('Err' in ergebnis) return { art: 'fehler', fehler: ergebnis.Err };
  return { art: 'gueltig', index: leseDatenbankindex(ergebnis.Ok, appPruefzeitpunkt()) };
}

async function fuehreIndexabrufAus(
  token: string,
  signal?: AbortSignal,
  meldungEmpfangen?: AktionsMeldungEmpfaenger,
): Promise<IndexAbruf> {
  let abschluss;
  try {
    const index = await ladeGeprueftenIndex(signal, meldungEmpfangen);
    abschluss = await rufeBefehl('app_vorgang_abschliessen', { bereich: BEREICH, token, index });
    if (!abschluss) throw new Error('Datenbankindex-Abruf ohne Abschluss.');
    return gepruefterAbschluss(abschluss);
  } finally {
    if (!abschluss) await beendeIndexabrufOhneSpeicherung(token);
  }
}

/** Lädt einen Index für den ganzen Vorgang. Gleichzeitig begonnene Abrufe teilen Erfolg oder Fehler.
 * Ohne Datenbankfreigabe endet der Abruf wie ein Abbruch, auch beim geteilten Ergebnis. */
export async function rufeDatenbankindexAb(
  signal?: AbortSignal,
  meldungEmpfangen?: AktionsMeldungEmpfaenger,
): Promise<IndexAbruf> {
  try {
    if (!istDatenbankFreigegeben()) throw new AktualisierungAbgebrochen();
    const beginn = await beginneIndexabruf(signal);
    if (beginn.art === 'index') {
      if (signal?.aborted || !istDatenbankFreigegeben()) throw new AktualisierungAbgebrochen();
      return gepruefterAbschluss(beginn.ergebnis);
    }
    if (beginn.art !== 'erworben') {
      throw new Error('Datenbankindex-Abruf konnte nicht koordiniert werden.');
    }
    return await fuehreIndexabrufAus(beginn.token, signal, meldungEmpfangen);
  } catch (ursache) {
    if (ursache instanceof AktualisierungAbgebrochen) {
      return { art: 'fehler', fehler: { art: 'abbruch' } };
    }
    return { art: 'fehler', fehler: { art: 'koordination', meldung: String(ursache) } };
  }
}
