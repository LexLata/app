// praefixAuswertungUmgebung.ts
// Ausschließlich lesender GesetzesXML-Zugriff und atomare Präfixlistenschreibung.
import { rufeBefehl } from '@/lib/plattform/tauri-befehle/tauri-befehle.index';
import { alleImportindexEintraege } from '@/lib/import/intern/importindexbestand/importindexbestand.index';
import {
  erzeugeArbeitsdateinamen,
  leseArbeitsdateistand,
  leseArbeitsGesetzesXML,
} from '@/lib/import/entwicklerlauf/arbeitsdateienLesen';
import type { PraefixAuswertungUmgebung } from './praefixAuswertung';

export function erzeugePraefixAuswertungEntwickleradapter(): PraefixAuswertungUmgebung {
  const dateinamen = erzeugeArbeitsdateinamen();
  return {
    leseListe: () => rufeBefehl('entwicklerlauf_datei_lesen'),
    schreibeListe: (xml) => rufeBefehl('entwicklerlauf_datei_schreiben', { xml }),
    async leseDateistand() {
      const stand = await leseArbeitsdateistand();
      dateinamen.uebernehme(stand);
      return stand;
    },
    leseGesetzesXML: (kurztitel) =>
      leseArbeitsGesetzesXML(dateinamen.fuer('gesetzesxml', kurztitel)),
    ladeKandidaten: alleImportindexEintraege,
    ausgabe: (zeile) => rufeBefehl('entwicklerlauf_ausgabe', { zeile }),
  };
}
