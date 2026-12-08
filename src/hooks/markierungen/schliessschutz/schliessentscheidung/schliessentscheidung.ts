// Gemeinsame Entscheidung bei geänderter Formulareingabe.
import { nativeMeldung } from '@/lib/plattform/tauriHelpers';

export type RueckfrageStellen = <T>(dialog: () => Promise<T>) => Promise<T>;

export async function pruefeMarkierungsSchliessentscheidung({
  istGeaendert,
  speichern,
  fehlerAnzeigen,
  frage = (dialog) => dialog(),
  signal,
}: {
  istGeaendert: boolean;
  speichern: () => Promise<boolean>;
  fehlerAnzeigen: (meldung: string) => void;
  frage?: RueckfrageStellen;
  signal?: AbortSignal;
}): Promise<boolean> {
  if (signal?.aborted) return false;
  if (!istGeaendert) return true;
  const auswahl = await frage(() =>
    nativeMeldung('Ungespeicherte Änderungen: Wie möchten Sie fortfahren?', {
      title: 'Änderungen speichern?',
      kind: 'warning',
      buttons: { yes: 'Speichern', no: 'Verwerfen', cancel: 'Abbrechen' },
    }),
  );
  if (signal?.aborted) return false;
  if (auswahl === 'Verwerfen' || auswahl === 'No') return true;
  if (auswahl !== 'Speichern' && auswahl !== 'Yes') return false;
  try {
    const gespeichert = await speichern();
    return gespeichert && !signal?.aborted;
  } catch (fehler) {
    console.error('Speichern beim Schließen fehlgeschlagen:', fehler);
    if (!signal?.aborted) fehlerAnzeigen('Die Änderungen konnten nicht gespeichert werden.');
    return false;
  }
}
