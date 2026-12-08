// Desktop-Anbindung der gemeinsamen Linkannahme (useTiefenlinkEmpfang): Start-URL
// nur im Fenster main, Öffnung über den Tabweg, Öffnen-Links an den nativen Empfänger.
//
// Das zuständige Fenster eines Links bei laufender App wählt Rust (lib.rs,
// tiefenlink_zielfenster_vordergrund, inkl. macOS-Fullscreen-Space-Sonderfall)
// und stellt das Ereignis nur diesem Fenster zu; würde jedes Fenster das
// App-weite Plugin-Ereignis abonnieren, konkurrierten alle um den Vordergrund.
import { getCurrentWindow } from '@tauri-apps/api/window';
import { useRef } from 'react';
import { useTiefenlinkEmpfang } from '@/hooks/useTiefenlinkEmpfang';
import type { Navigationsziel, OeffnenModus } from '@/lib/domain/app/appTypes';
import type { OeffnenLinkZiel } from '@/lib/domain/app/tiefenLink';

interface TiefenLinkOptionen {
  gesetzesreferenzOeffnen: (ziel: Navigationsziel, modus?: OeffnenModus) => void;
  /** Verwirft ausstehende Öffnungen des Fensters (ungültiger Link). */
  entwerte: () => void;
  oeffnenLinkEmpfangen: (ziel: OeffnenLinkZiel, beimAppStart: boolean) => Promise<void>;
}

/** Bis zum Ende des Fensterstarts ersetzt ein nach der Startzielermittlung zugestellter
 * Link das Startziel (null: ein ungültiger Link hat es entwertet). */
interface Startphase {
  abgeschlossen: boolean;
  neueresZiel?: Navigationsziel | null;
}

export function useTiefenLinks({
  gesetzesreferenzOeffnen,
  entwerte,
  oeffnenLinkEmpfangen,
}: TiefenLinkOptionen) {
  const start = useRef<Startphase>({ abgeschlossen: false });
  const { leseStartziel, startAbschliessen } = useTiefenlinkEmpfang({
    oeffne: (ziel) => {
      // Während der Tab-Wiederherstellung öffnet der jüngste Link erst am Startende
      // mit der Tabwahl des Fensterstarts.
      if (start.current.abgeschlossen) gesetzesreferenzOeffnen(ziel);
      else start.current.neueresZiel = ziel;
    },
    entwerte: () => {
      if (!start.current.abgeschlossen) start.current.neueresZiel = null;
      entwerte();
    },
    oeffnenLinkEmpfangen: (ziel, beimAppStart) => oeffnenLinkEmpfangen(ziel, beimAppStart),
    // Weitere Fenster lesen den app-globalen Plugin-Wert nicht: getCurrent
    // behält auch einen bereits bei laufender App zugestellten Link.
    startUrlLesen: () => getCurrentWindow().label === 'main',
  });
  return {
    /** Startziel des Fensters (nur `main` liest die Start-URL); siehe `leseStartziel`. */
    leseAppStartZiel: leseStartziel,
    /** Öffnet das Startziel mit der Tabwahl des Fensterstarts; ein danach zugestellter
     * Link hat Vorrang. */
    oeffneTiefenLinkZiel: (startziel: Navigationsziel | null, modus: OeffnenModus) => {
      const { neueresZiel } = start.current;
      start.current.neueresZiel = undefined;
      const ziel = neueresZiel === undefined ? startziel : neueresZiel;
      if (ziel) gesetzesreferenzOeffnen(ziel, modus);
    },
    /** Ende des Fensterstarts: Links derselben URL werden wieder geöffnet; ein noch
     * zurückgehaltener Link (Start ohne Startzielöffnung) öffnet jetzt. */
    appStartAbschliessen: () => {
      const { neueresZiel } = start.current;
      start.current = { abgeschlossen: true };
      if (neueresZiel) gesetzesreferenzOeffnen(neueresZiel);
      startAbschliessen();
    },
  };
}
