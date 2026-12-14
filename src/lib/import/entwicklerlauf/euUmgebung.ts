// euUmgebung.ts
// Tauri-Anbindung der reinen EU-Quellenbeschaffung eines Dateiauftrags: Erreichbarkeit, Abruf und
// Speicherung der Quellgruppe. Kein GesetzesXML, kein Referenzkontext, keine App-Einstellungen;
// die physischen Dateinamen ordnet der native Teil anhand des Auftrags zu.
import { NORMGEBER_EU } from '@/lib/domain/gesetz/normgeber';
import { rufeBefehl } from '@/lib/plattform/tauri-befehle/tauri-befehle.index';
import { ladeEuQuelle } from '@/lib/import/intern/eu/eu.index';
import { pruefeQuelleErreichbar } from '@/lib/import/intern/quellenabruf/quellenabruf.index';
import { beschaffeEuQuelldatei, type EuBeschaffungsUmgebung } from './euBeschaffung';
import type { QuelldateienUmgebung } from './quelldateienLauf';

export function erzeugeTauriEuQuelldateienUmgebung(): QuelldateienUmgebung {
  const beschaffung: EuBeschaffungsUmgebung = {
    laden: ladeEuQuelle,
    leseHerkunft: (kurztitel) =>
      rufeBefehl('entwicklerlauf_arbeitsdatei_lesen', { art: 'herkunft', kurztitel }),
    async leseOriginal(kurztitel) {
      const bytes = await rufeBefehl('entwicklerlauf_archiv_lesen', { art: 'original', kurztitel });
      return bytes === null ? null : new Uint8Array(bytes);
    },
    loescheHerkunft: (kurztitel) =>
      rufeBefehl('entwicklerlauf_arbeitsdatei_loeschen', { art: 'herkunft', kurztitel }),
    schreibeArchiv: (art, kurztitel, inhalt) =>
      rufeBefehl('entwicklerlauf_archiv_schreiben', {
        art,
        kurztitel,
        inhalt: Array.from(inhalt),
      }),
    schreibeHerkunft: (kurztitel, herkunft) =>
      rufeBefehl('entwicklerlauf_arbeitsdatei_schreiben', {
        art: 'herkunft',
        kurztitel,
        inhalt: JSON.stringify(herkunft),
      }),
    pause: (ms) => new Promise((resolve) => setTimeout(resolve, ms)),
    zufall: Math.random,
  };
  return {
    async pruefeErreichbarkeit() {
      return (await pruefeQuelleErreichbar(NORMGEBER_EU)).fehler ?? null;
    },
    beschaffe: (eintrag) => beschaffeEuQuelldatei(eintrag, beschaffung),
    ausgabe: (zeile) => rufeBefehl('entwicklerlauf_ausgabe', { zeile }),
  };
}
