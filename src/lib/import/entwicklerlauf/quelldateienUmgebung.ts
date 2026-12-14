// quelldateienUmgebung.ts
// Tauri-Anbindung der reinen Bund- und BW-Quellenbeschaffung eines Dateiauftrags: Erreichbarkeit,
// Abruf (BW über das Hintergrundfenster) und Speicherung der Quelle. Kein GesetzesXML, kein
// Referenzkontext; die physischen Dateinamen ordnet der native Teil anhand des Auftrags zu.
import { NORMGEBER_DE_BUND, NORMGEBER_DE_BW } from '@/lib/domain/gesetz/normgeber';
import { rufeBefehl } from '@/lib/plattform/tauri-befehle/tauri-befehle.index';
import { ladeUndEntpackeVonGesetzeImInternet } from '@/lib/import/intern/bundquelle/bundquelle.index';
import { pruefeQuelleErreichbar } from '@/lib/import/intern/quellenabruf/quellenabruf.index';
import { ladeGesetzHTMLBW } from '@/lib/import/intern/bw/bw.index';
import { beobachteEntwicklerlauf } from './entwicklerlaufDiagnose';
import { beschaffeBundQuelle, beschaffeBWQuelle, type QuellenUmgebung } from './beschaffung';
import type { QuelldateienUmgebung } from './quelldateienLauf';
import type { ImportindexSucheEintrag } from '@/lib/import/intern/importindexbestand/importindexbestand.index';
import type { ImportErgebnis } from '@/lib/import/intern/gesetzesxml-erzeugung/gesetzesxml-erzeugung.index';

/** Lädt die Quelle eines Bundes- oder BW-Gesetzes (BW über das Hintergrundfenster). */
async function ladeQuelleAusDemNetz(
  normgeber: typeof NORMGEBER_DE_BUND | typeof NORMGEBER_DE_BW,
  e: ImportindexSucheEintrag,
  ausgabe: (zeile: string) => void | Promise<void>,
): Promise<ImportErgebnis> {
  if (normgeber === NORMGEBER_DE_BW) {
    await ausgabe(`${e.kurztitel}: Abruf (BW-Hintergrundfenster)`);
    const geladen = await ladeGesetzHTMLBW(e);
    return 'fehler' in geladen
      ? { fehler: geladen.fehler.meldung }
      : { xmlString: geladen.gesamtausgabeHTML };
  }
  return ladeUndEntpackeVonGesetzeImInternet(
    e.abrufkennung,
    e.kurztitel,
    `Gesetz „${e.kurztitel}“ konnte nicht geladen werden.`,
  );
}

export function erzeugeTauriQuelldateienUmgebung(
  normgeber: typeof NORMGEBER_DE_BUND | typeof NORMGEBER_DE_BW,
): QuelldateienUmgebung {
  const umgebung: QuelldateienUmgebung = {
    async pruefeErreichbarkeit() {
      return (await pruefeQuelleErreichbar(normgeber)).fehler ?? null;
    },
    async beschaffe(eintrag) {
      if (normgeber === NORMGEBER_DE_BUND) return beschaffeBundQuelle(eintrag, quellen);
      const diagnose = beobachteEntwicklerlauf(eintrag.kurztitel, (zeile) =>
        umgebung.ausgabe(zeile),
      );
      try {
        return await beschaffeBW(eintrag, diagnose.schritt);
      } finally {
        diagnose.beenden();
      }
    },
    ausgabe: (zeile) => rufeBefehl('entwicklerlauf_ausgabe', { zeile }),
  };
  const quellen: QuellenUmgebung = {
    laden: (e) => ladeQuelleAusDemNetz(normgeber, e, (z) => umgebung.ausgabe(z)),
    schreibeQuelle: (kurztitel, inhalt) =>
      rufeBefehl('entwicklerlauf_arbeitsdatei_schreiben', { art: 'quelle', kurztitel, inhalt }),
    pause: (ms) => new Promise((resolve) => setTimeout(resolve, ms)),
    zufall: Math.random,
  };
  const beschaffeBW = beschaffeBWQuelle(quellen);
  return umgebung;
}
