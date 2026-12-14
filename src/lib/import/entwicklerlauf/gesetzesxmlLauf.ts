// gesetzesxmlLauf.ts
// Lokale GesetzesXML-Erzeugung genau für die von `npm run gesetze` geplanten Gesetze eines
// Dateiauftrags; Auswahl, Vorrang vorhandener XML und Eingabeprüfung liegen bei der Planung.
import { meldeLaufErgebnis, meldeLaufFortschritt } from './laufMeldung';
import type { LaufAusgabe } from './laufMeldung';
import type { ImportindexSucheEintrag } from '@/lib/import/intern/importindexbestand/importindexbestand.index';
import type { EntwicklerlaufAuftrag } from '@/lib/plattform/entwicklerlaufAuftrag';
import { berechneImportParallelitaet } from '@/lib/import/intern/quellenabruf/quellenabruf.index';
import { fuehreWellenlaufAus } from './wellenlauf';
import type { LaufBericht } from './laufBericht';

type GesetzesXMLErgebnis = { fehler?: string; teilerfolg?: string };
export interface GesetzesXMLUmgebung extends LaufAusgabe {
  erzeuge(eintrag: ImportindexSucheEintrag): Promise<GesetzesXMLErgebnis>;
  ausgabe(zeile: string): void | Promise<void>;
}
export async function fuehreGesetzesXMLLaufAus(
  auftrag: Extract<EntwicklerlaufAuftrag, { modus: 'gesetzesxml' }>,
  umgebung: GesetzesXMLUmgebung,
  meldeBericht?: (bericht: LaufBericht) => void,
): Promise<LaufBericht> {
  const bericht: LaufBericht = {
    gespeichert: 0,
    gespeicherteGesetze: [],
    teilerfolge: [],
    fehlgeschlagen: [],
  };
  const kandidaten: ImportindexSucheEintrag[] = auftrag.gesetze.map((g) => ({
    ...g,
    normgeber: auftrag.normgeber,
  }));
  try {
    await fuehreWellenlaufAus(
      kandidaten,
      kandidaten.length,
      berechneImportParallelitaet(auftrag.normgeber),
      async (e) => {
        const ergebnis = await umgebung.erzeuge(e);
        if (ergebnis.fehler !== undefined) {
          bericht.fehlgeschlagen.push({ kurztitel: e.kurztitel, meldung: ergebnis.fehler });
          await meldeLaufErgebnis(umgebung, `${e.kurztitel}: ${ergebnis.fehler}`);
          return 'fehler';
        }
        if (ergebnis.teilerfolg) {
          bericht.teilerfolge.push({ kurztitel: e.kurztitel, meldung: ergebnis.teilerfolg });
          await meldeLaufErgebnis(umgebung, `${e.kurztitel}: ${ergebnis.teilerfolg}`);
          return 'teilerfolg';
        }
        bericht.gespeichert++;
        bericht.gespeicherteGesetze?.push(e.kurztitel);
        await meldeLaufErgebnis(umgebung, `${e.kurztitel}: GesetzesXML gespeichert`);
        return 'erfolg';
      },
      meldeLaufFortschritt(umgebung, 0),
    );
    return bericht;
  } finally {
    meldeBericht?.(bericht);
  }
}
