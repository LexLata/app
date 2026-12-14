// App-Abruf mit festem Repository, gemeinsamer Netzwerkfrist und Benutzerabbruch.
import { fetch } from '@tauri-apps/plugin-http';
import { datenbankUrlpfad } from '@/lib/import/intern/datenbankvertrag/datenbankvertrag.index';
import {
  AktualisierungAbgebrochen,
  formuliereVerbindungsFehler,
  istVerbindungsFehler,
  pruefeAktualisierungsabbruch,
  timeoutSignal,
} from '@/lib/import/intern/quellenabruf/quellenabruf.index';
import { istDatenbankFreigegeben } from './datenbankfreigabe';

const BASIS = 'https://raw.githubusercontent.com/lexlata/gesetze/main/';

export class DatenbankHttpFehler extends Error {
  constructor(readonly status: number) {
    super(`Datenbankdatei konnte nicht vollständig abgerufen werden (HTTP ${status}).`);
  }
}

export async function ladeDatenbankXML(
  pfad: string,
  benutzersignal?: AbortSignal,
): Promise<string> {
  pruefeAktualisierungsabbruch(benutzersignal);
  // Abschaltung wirkt auf einen laufenden Vorgang wie ein Abbruch vor dem nächsten Abruf.
  if (!istDatenbankFreigegeben()) throw new AktualisierungAbgebrochen();
  const url = BASIS + datenbankUrlpfad(pfad);
  const vorgang = new AbortController();
  const abbrechen = () => vorgang.abort();
  const fenster = typeof window === 'undefined' ? undefined : window;
  fenster?.addEventListener('pagehide', abbrechen, { once: true });
  benutzersignal?.addEventListener('abort', abbrechen, { once: true });
  const signal = timeoutSignal(undefined, vorgang.signal);
  try {
    const antwort = await fetch(url, { signal, maxRedirections: 0 });
    if (antwort.status !== 200) {
      await antwort.body?.cancel();
      throw new DatenbankHttpFehler(antwort.status);
    }
    const xml = await antwort.text();
    pruefeAktualisierungsabbruch(vorgang.signal);
    signal.throwIfAborted();
    return xml;
  } catch (ursache) {
    pruefeAktualisierungsabbruch(vorgang.signal);
    if (!(ursache instanceof DatenbankHttpFehler) && istVerbindungsFehler(ursache)) {
      throw new Error(formuliereVerbindungsFehler(url), { cause: ursache });
    }
    throw ursache;
  } finally {
    fenster?.removeEventListener('pagehide', abbrechen);
    benutzersignal?.removeEventListener('abort', abbrechen);
  }
}
