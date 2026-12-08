// useFavoritenVersion.ts
//
// Aktualisierungszähler der Favoriten beider Apps: Jede gemeldete Änderung
// (`favoriten-geaendert`, gemeinsame Persistenz, auch aus anderen Fenstern)
// zählt hoch und lässt Gesetzestextansicht (Favoritenstatus der speicherbaren
// Norm), Favoritenleiste bzw. Favoriten-Overlay neu laden. Kein eigener
// Favoritenbestand.

import { useEffect, useState } from 'react';
import { hoereGlobal } from '@/lib/plattform/fensterkommunikation/fensterkommunikation.index';

export function useFavoritenVersion(): number {
  const [version, setVersion] = useState(0);
  useEffect(() => {
    const anmeldung = hoereGlobal('favoriten-geaendert', () => setVersion((v) => v + 1));
    void anmeldung.bereit.catch((fehler) =>
      console.error('Favoriten-Aktualisierung konnte nicht eingerichtet werden:', fehler),
    );
    return () => anmeldung.abmelden();
  }, []);
  return version;
}
