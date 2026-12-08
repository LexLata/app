// importVorgang.ts
// Registriert und beendet Importvorgänge für die fensterübergreifende Koordination.
import { isTauri } from '@tauri-apps/api/core';
import type { Gesetzesreferenz } from '@/lib/domain/gesetz/gesetzTypes';
import { gesetzesreferenzSchluessel } from '@/lib/domain/gesetz/gesetzesreferenz';
import { rufeBefehl } from '@/lib/plattform/tauri-befehle/tauri-befehle.index';

type Startablehnung = { gestartet: false; grund: 'beschaeftigt' | 'nichtBestaetigt' };
type Start<T> = Startablehnung | { gestartet: true; ergebnis: T };
type ManuellerVorgang =
  | { art: 'importOderReparatur' }
  | { art: 'einzelaktualisierung'; gesetzesreferenzSchluessel: string }
  | { art: 'sammelaktualisierung' };

type Vorgang = ManuellerVorgang | { art: 'automatisch' };

const IPC_ANTWORTFRIST_MS = 5_000;
// Fortlaufende Nummern lassen Rust erledigte Kennungen als Intervalle merken.
// Jede neu geladene WebView erhält einen eigenen Nummernkreis.
const sitzung = crypto.randomUUID();
let letzteVorgangsnummer = 0;

async function mitRegistrierung<T>(vorgang: Vorgang, arbeit: () => Promise<T>): Promise<Start<T>> {
  const vorgangskennung = `${sitzung}:${++letzteVorgangsnummer}`;
  const argumente = { vorgangskennung, vorgang };
  const registrieren = () =>
    vorgang.art === 'automatisch'
      ? rufeBefehl('import_aktualisierung_automatisch_starten', { vorgangskennung })
      : rufeBefehl('import_aktualisierung_starten', { vorgangskennung, vorgang });
  const startBestaetigen = async () => {
    const antwort = await mitAntwortfrist(registrieren);
    if (antwort !== null && antwort !== vorgangskennung)
      throw new Error('Die native Antwort enthält eine abweichende Vorgangskennung.');
    return antwort;
  };
  let kennung: string | null;
  try {
    kennung = await startBestaetigen();
  } catch {
    // Die Web-Vorschau hat keine nativen Fenster und kennt keine Automatik.
    if (vorgang.art !== 'automatisch' && !isTauri())
      return { gestartet: true, ergebnis: await arbeit() };
    try {
      kennung = await startBestaetigen();
    } catch {
      await beendeVorgang(argumente);
      return { gestartet: false, grund: 'nichtBestaetigt' };
    }
  }

  if (kennung === null) return { gestartet: false, grund: 'beschaeftigt' };
  try {
    return { gestartet: true, ergebnis: await arbeit() };
  } finally {
    await beendeVorgang(argumente);
  }
}

// Die Frist betrifft nur die IPC-Antwort. Die fachliche Arbeit besitzt keine Frist.
async function mitAntwortfrist<T>(aufruf: () => Promise<T>): Promise<T> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  const frist = new Promise<never>((_, verwerfen) => {
    timer = setTimeout(
      () => verwerfen(new Error('Der native Befehl wurde nicht bestätigt.')),
      IPC_ANTWORTFRIST_MS,
    );
  });
  try {
    return await Promise.race([aufruf(), frist]);
  } finally {
    clearTimeout(timer);
  }
}

async function beendeVorgang(argumente: {
  vorgangskennung: string;
  vorgang: Vorgang;
}): Promise<void> {
  const freigeben = () =>
    mitAntwortfrist(() => rufeBefehl('import_aktualisierung_beenden', argumente));
  try {
    await freigeben();
  } catch {
    try {
      await freigeben();
    } catch (ursache) {
      console.error(
        'Die Freigabe des Import- oder Aktualisierungsvorgangs wurde nicht bestätigt.',
        ursache,
      );
    }
  }
}

export async function mitManuellemImportVorgang<T>(arbeit: () => Promise<T>): Promise<T> {
  const start = await mitRegistrierung({ art: 'importOderReparatur' }, arbeit);
  if (!start.gestartet) throw new Error('Der Importvorgang konnte nicht registriert werden.');
  return start.ergebnis;
}

export function mitManuellerAktualisierung<T>(
  arbeit: () => Promise<T>,
  gesetz?: Gesetzesreferenz,
): Promise<Start<T>> {
  return mitRegistrierung(
    gesetz
      ? {
          art: 'einzelaktualisierung',
          gesetzesreferenzSchluessel: gesetzesreferenzSchluessel(gesetz),
        }
      : { art: 'sammelaktualisierung' },
    arbeit,
  );
}

export function mitAutomatischemImportVorgang<T>(arbeit: () => Promise<T>): Promise<Start<T>> {
  return mitRegistrierung({ art: 'automatisch' }, arbeit);
}
