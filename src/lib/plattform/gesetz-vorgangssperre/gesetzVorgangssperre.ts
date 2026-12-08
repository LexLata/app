// Gemeinsamer Zugang zur appweiten nativen Sperre pro Gesetzesreferenz.
import type { Gesetzesreferenz } from '@/lib/domain/gesetz/gesetzTypes';
import { gesetzesreferenzSchluessel } from '@/lib/domain/gesetz/gesetzesreferenz';
import { rufeBefehl } from '@/lib/plattform/tauri-befehle/tauri-befehle.index';

const IPC_ANTWORTFRIST_MS = 5_000;
// Jede WebView beginnt einen eigenen Nummernkreis. Rust fasst erledigte Nummern zusammen.
const sitzung = crypto.randomUUID();
let letzteNummer = 0;

async function mitAntwortfrist<T>(aufruf: () => Promise<T>, bis: number): Promise<T> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  const frist = new Promise<never>((_, verwerfen) => {
    timer = setTimeout(
      () => verwerfen(new Error('Die Gesetzesvorgangssperre wurde nativ nicht bestätigt.')),
      Math.min(IPC_ANTWORTFRIST_MS, bis - Date.now()),
    );
  });
  try {
    return await Promise.race([aufruf(), frist]);
  } finally {
    clearTimeout(timer);
  }
}

async function bestaetigeBefehl<T>(aufruf: () => Promise<T>, bis = Infinity): Promise<T> {
  try {
    return await mitAntwortfrist(aufruf, bis);
  } catch (ursache) {
    if (Date.now() >= bis) throw ursache;
    return mitAntwortfrist(aufruf, bis);
  }
}

async function erwirbSperre(gesetz: Gesetzesreferenz, bis?: number) {
  const argumente = {
    gesetzesreferenzSchluessel: gesetzesreferenzSchluessel(gesetz),
    besitznachweis: `${sitzung}:${++letzteNummer}`,
  };
  const erwerben = () => rufeBefehl('gesetz_vorgangs_sperre_versuchen_zu_erhalten', argumente);
  const freigeben = () => rufeBefehl('gesetz_vorgangs_sperre_freigeben', argumente);
  try {
    return (await bestaetigeBefehl(erwerben, bis)) ? freigeben : null;
  } catch (ursache) {
    // Rust kann die Sperre bereits halten oder den Erwerbsbefehl noch ausführen.
    const ruecknahme = bestaetigeBefehl(freigeben).catch((freigabefehler: unknown) => {
      console.error(
        'Die Rücknahme der Gesetzesvorgangssperre wurde nicht bestätigt.',
        freigabefehler,
      );
    });
    // Beim befristeten Warten soll die Rücknahme die Meldung des IPC-Fehlers nicht verzögern.
    if (bis === undefined) await ruecknahme;
    throw ursache;
  }
}

/** Erwirbt die appweite Sperre für diese Referenz und liefert ihre Freigabe.
 * Bei belegter Sperre kommt null zurück. Ein unbestätigter Erwerb wird
 * wiederholt und bei erneutem IPC-Fehler vor dem Weiterreichen zurückgenommen. */
export function versucheGesetzSperreZuErhalten(
  gesetz: Gesetzesreferenz,
): Promise<(() => Promise<void>) | null> {
  return erwirbSperre(gesetz);
}

/** Nach einem beschaeftigt-Ergebnis auf die bestehende native Sperre warten.
 * Die kurz erworbene Sperre bestätigt den Abschluss; hier startet kein Import.
 * Nach der Höchstdauer endet das Warten mit false und eine offene Anfrage wird zurückgenommen.
 * IPC-Fehler werden durchgereicht, niemals als freie Sperre gewertet.
 */
export async function warteAufGesetzVorgang(
  gesetz: Gesetzesreferenz,
  hoechstdauerMs: number,
): Promise<boolean> {
  const bis = Date.now() + hoechstdauerMs;
  let fristAbgelaufen = false;
  let frist: ReturnType<typeof setTimeout> | undefined;
  async function pruefeSperre() {
    while (!fristAbgelaufen) {
      const freigeben = await erwirbSperre(gesetz, bis);
      if (freigeben) {
        // Auch nach Ablauf kann der letzte native Aufruf noch eine Sperre erhalten.
        await freigeben();
        return !fristAbgelaufen;
      }
      if (!fristAbgelaufen) await new Promise((fertig) => setTimeout(fertig, 100));
    }
    return false;
  }
  const ablauf = new Promise<false>((fertig) => {
    frist = setTimeout(() => {
      fristAbgelaufen = true;
      fertig(false);
    }, hoechstdauerMs);
  });
  try {
    return await Promise.race([pruefeSperre(), ablauf]);
  } finally {
    clearTimeout(frist);
  }
}
