// quelldateienLauf.ts
// Reine Quellenbeschaffung genau für die von `npm run gesetze` geplanten Gesetze eines Dateiauftrags;
// Auswahl, Vorrang vorhandener Quellen und Archivierung liegen bei der Planung. Kein GesetzesXML.
import { NORMGEBER_EU } from '@/lib/domain/gesetz/normgeber';
import { meldeLaufErgebnis, meldeLaufFortschritt } from './laufMeldung';
import type { LaufAusgabe } from './laufMeldung';
import type { ImportindexSucheEintrag } from '@/lib/import/intern/importindexbestand/importindexbestand.index';
import type { EntwicklerlaufAuftrag } from '@/lib/plattform/entwicklerlaufAuftrag';
import { berechneImportParallelitaet } from '@/lib/import/intern/quellenabruf/quellenabruf.index';
import { fuehreWellenlaufAus } from './wellenlauf';
import type { LaufBericht } from './laufBericht';
import type { EuBeschaffungsErgebnis } from './euBeschaffung';

const EU_QUELLDATEIEN_PARALLELITAET = 10;

/** Ergebnis einer Beschaffung; Erfolg heißt: Quelle bzw. Quellgruppe bestätigt gespeichert. */
type QuellenErgebnis = Pick<
  EuBeschaffungsErgebnis,
  'fehler' | 'fehlerart' | 'teilerfolg' | 'hinweis' | 'rueckfall'
>;
export interface QuelldateienUmgebung extends LaufAusgabe {
  pruefeErreichbarkeit(): Promise<string | null>;
  beschaffe(eintrag: ImportindexSucheEintrag): Promise<QuellenErgebnis>;
  ausgabe(zeile: string): void | Promise<void>;
}

/**
 * Beschafft jedes geplante Gesetz genau einmal (keine Nachfüllung nach Fehlschlägen). Nicht
 * erreichbare Quelle und Speicherfehler brechen den Lauf ab; Abruffehler sind Gesetzfehler.
 */
export async function fuehreQuelldateienLaufAus(
  auftrag: Extract<EntwicklerlaufAuftrag, { modus: 'quelldateien' }>,
  umgebung: QuelldateienUmgebung,
  meldeBericht?: (bericht: LaufBericht) => void,
): Promise<LaufBericht> {
  const bericht: LaufBericht = {
    gespeichert: 0,
    gespeicherteGesetze: [],
    teilerfolge: [],
    fehlgeschlagen: [],
  };
  const eu = auftrag.normgeber === NORMGEBER_EU;
  let rueckfaelle = 0;
  const fehlerarten = { 'nicht-verfuegbar': 0, download: 0, format: 0 };
  const kandidaten: ImportindexSucheEintrag[] = auftrag.gesetze.map((g) => ({
    ...g,
    normgeber: auftrag.normgeber,
  }));
  try {
    const fehler = await umgebung.pruefeErreichbarkeit();
    if (fehler) throw new Error(fehler);
    await fuehreWellenlaufAus(
      kandidaten,
      kandidaten.length,
      eu ? EU_QUELLDATEIEN_PARALLELITAET : berechneImportParallelitaet(auftrag.normgeber),
      async (e) => {
        const ergebnis = await umgebung.beschaffe(e);
        const celex = eu ? ` (CELEX ${e.abrufkennung})` : '';
        if (ergebnis.fehler !== undefined) {
          if (ergebnis.fehlerart) fehlerarten[ergebnis.fehlerart]++;
          bericht.fehlgeschlagen.push({ kurztitel: e.kurztitel, meldung: ergebnis.fehler + celex });
          await meldeLaufErgebnis(umgebung, `${e.kurztitel}: ${ergebnis.fehler}`);
          return 'fehler';
        }
        if (ergebnis.rueckfall) rueckfaelle++;
        if (ergebnis.hinweis)
          (bericht.zusatzzeilen ??= []).push(`${e.kurztitel}${celex}: ${ergebnis.hinweis}`);
        if (ergebnis.teilerfolg) {
          bericht.teilerfolge.push({
            kurztitel: e.kurztitel,
            meldung: ergebnis.teilerfolg + celex,
          });
          await meldeLaufErgebnis(umgebung, `${e.kurztitel}: Teilerfolg – ${ergebnis.teilerfolg}`);
          return 'teilerfolg';
        }
        bericht.gespeichert++;
        bericht.gespeicherteGesetze?.push(e.kurztitel);
        await meldeLaufErgebnis(umgebung, `${e.kurztitel}: Quelldatei gespeichert`);
        return 'erfolg';
      },
      meldeLaufFortschritt(umgebung, 0),
    );
    return bericht;
  } finally {
    if (eu)
      (bericht.zusatzzeilen ??= []).push(
        `Rückfall auf Originaltext: ${rueckfaelle}`,
        `Fehler nach Art: nicht verfügbar: ${fehlerarten['nicht-verfuegbar']} / Download: ${fehlerarten.download} / Format: ${fehlerarten.format}`,
      );
    meldeBericht?.(bericht);
  }
}
