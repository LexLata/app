// LokalerFarbbereich.tsx
// Wendet Farbschema und Farbwahlen nur in einem Teilbaum an (mobile
// Einstellungsbearbeitung), ohne die globalen Datenattribute auf <html> zu
// verändern. design-tokens.css hängt alle Farbdefinitionen an [data-farbbereich]
// (auch <html> trägt das Attribut); der Bereich berechnet sie daher mit seinen
// eigenen Datenattributen neu. Das System-Farbschema wird wie global über die
// Medienabfrage nachgeführt.

import { useSyncExternalStore, type ReactElement } from 'react';
import type { Farbschema, Farbwahl } from '@/lib/einstellungen/einstellungen.index';
import { istDunkel, SYSTEM_DUNKEL_ABFRAGE } from '@/hooks/einstellungen/farbschemaAnwendung';

function abonniereSystemFarbschema(melden: () => void) {
  const abfrage = window.matchMedia(SYSTEM_DUNKEL_ABFRAGE);
  abfrage.addEventListener('change', melden);
  return () => abfrage.removeEventListener('change', melden);
}

export function LokalerFarbbereich({
  farbschema,
  appAkzentfarbe,
  gesetzestextAkzentfarbe,
  markierungsfarbe,
  children,
}: {
  farbschema: Farbschema;
  appAkzentfarbe: Farbwahl;
  gesetzestextAkzentfarbe: Farbwahl;
  markierungsfarbe: Farbwahl;
  children: ReactElement;
}) {
  const dunkel = useSyncExternalStore(
    abonniereSystemFarbschema,
    () => istDunkel(farbschema),
    () => farbschema === 'dunkel',
  );
  return (
    <div
      data-farbbereich=""
      data-farbschema={dunkel ? 'dunkel' : 'hell'}
      data-app-akzent={appAkzentfarbe}
      data-gesetzestext-akzent={gesetzestextAkzentfarbe}
      data-markierungsfarbe={markierungsfarbe}
      // Ohne eigene Box: nur die vererbten Farbdefinitionen ändern sich.
      style={{ display: 'contents' }}
    >
      {children}
    </div>
  );
}
