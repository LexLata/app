// useNutzerdatenBestand.ts
//
// Gemeinsames Muster eines geladenen Nutzerdatenbestands aus einer einzigen
// Datei (Lesezeichen, Ausgewählte Gesetze): lädt über die übergebene
// Persistenzfunktion und lädt bei jeder gemeldeten Änderung (auch aus anderen
// Fenstern) neu. Kein eigener Bestand neben der Datei; Ladefehler liefern eine
// leere Liste. Bis zum ersten Laden ist `geladen` falsch.

import { useEffect, useState } from 'react';
import { hoereGlobal } from '@/lib/plattform/fensterkommunikation/fensterkommunikation.index';

type Aenderungsereignis = 'lesezeichen-geaendert' | 'ausgewaehlte-gesetze-geaendert';

/** `laden` muss stabil sein (Modulfunktion). */
export function useNutzerdatenBestand<T>(
  ereignis: Aenderungsereignis,
  laden: () => Promise<T[]>,
  leer: T[],
): { eintraege: T[]; geladen: boolean } {
  const [version, setVersion] = useState(0);
  const [geladene, setGeladene] = useState<T[] | null>(null);

  useEffect(() => {
    let abgebrochen = false;
    laden()
      .then((liste) => {
        if (!abgebrochen) setGeladene(liste);
      })
      .catch(() => {
        if (!abgebrochen) setGeladene([]);
      });
    return () => {
      abgebrochen = true;
    };
  }, [laden, version]);

  useEffect(() => {
    const anmeldung = hoereGlobal(ereignis, () => setVersion((v) => v + 1));
    void anmeldung.bereit.catch((fehler) =>
      console.error(`Synchronisation (${ereignis}) konnte nicht eingerichtet werden:`, fehler),
    );
    return () => anmeldung.abmelden();
  }, [ereignis]);

  return { eintraege: geladene ?? leer, geladen: geladene !== null };
}
