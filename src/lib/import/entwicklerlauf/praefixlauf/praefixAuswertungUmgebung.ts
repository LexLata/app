// praefixAuswertungUmgebung.ts
// Ausschließlich lesender GesetzesXML-Zugriff und atomare Präfixlistenschreibung.
import { rufeBefehl } from '@/lib/plattform/tauri-befehle/tauri-befehle.index';
import { leseArbeitsGesetzesXML } from '@/lib/import/entwicklerlauf/arbeitsdateienLesen';
import type { PraefixstrukturenUmgebung } from './praefixAuswertung';

/** Aktion `praefixstrukturen`: liest nur zugeordnetes GesetzesXML, schreibt nur die Liste. */
export function erzeugePraefixstrukturenEntwickleradapter(): PraefixstrukturenUmgebung {
  return {
    leseListe: () => rufeBefehl('entwicklerlauf_datei_lesen'),
    schreibeListe: (xml) => rufeBefehl('entwicklerlauf_datei_schreiben', { xml }),
    leseGesetzesXML: leseArbeitsGesetzesXML,
    ausgabe: (zeile) => rufeBefehl('entwicklerlauf_ausgabe', { zeile }),
  };
}
