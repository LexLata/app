// Versendet Markierungsänderungen und empfängt sie für das angezeigte Gesetz.
import type { Gesetzesreferenz } from '@/lib/domain/gesetz/gesetzTypes';
import { istGleichesGesetz } from '@/lib/domain/gesetz/gesetzesreferenz';

const EREIGNIS = 'markierungen-geaendert';

/** Lädt den Versand vorab, wenn der Aufrufer nur Fehler der eigentlichen Sendung behandelt. */
export async function ladeMarkierungsAnzeigeVersand() {
  const { emitTo } = await import('@tauri-apps/api/event');
  return (gesetz: Gesetzesreferenz) => emitTo({ kind: 'Any' }, EREIGNIS, { gesetz });
}

/** Meldet geänderte Markierungen eines Gesetzes an die offenen Fenster. Versandfehler gehen weiter. */
export async function sendeMarkierungsAnzeigeAenderung(gesetz: Gesetzesreferenz): Promise<void> {
  const senden = await ladeMarkierungsAnzeigeVersand();
  await senden(gesetz);
}

/** Meldet einen gespeicherten Bearbeitungsstand. Protokolliert Versandfehler ohne erneute Ablehnung. */
export async function meldeMarkierungsaenderungNachBearbeitung(
  gesetz: Gesetzesreferenz,
): Promise<void> {
  try {
    await sendeMarkierungsAnzeigeAenderung(gesetz);
  } catch (fehler) {
    console.error('Änderung der Markierungen konnte nicht gemeldet werden:', fehler);
  }
}

/** Ruft bei einer Markierungsänderung für das angegebene Gesetz die Aktualisierung auf.
 * Die Rückgabe beendet den Empfang sofort, auch bei noch laufender Anmeldung.
 * Fehler der Anmeldung werden protokolliert. */
export function empfangeMarkierungsAnzeigeAenderungen(
  gesetz: Gesetzesreferenz,
  aktualisieren: () => void,
): () => void {
  let beendet = false;
  let unlisten: (() => void) | undefined;
  void (async () => {
    try {
      const { listen } = await import('@tauri-apps/api/event');
      if (beendet) return;
      const abmelden = await listen<{ gesetz: Gesetzesreferenz }>(EREIGNIS, ({ payload }) => {
        if (!beendet && payload?.gesetz && istGleichesGesetz(payload.gesetz, gesetz)) {
          aktualisieren();
        }
      });
      if (beendet) abmelden();
      else unlisten = abmelden;
    } catch (fehler) {
      console.error('Listener für Markierungs-Updates konnte nicht eingerichtet werden:', fehler);
    }
  })();
  return () => {
    beendet = true;
    unlisten?.();
    unlisten = undefined;
  };
}
