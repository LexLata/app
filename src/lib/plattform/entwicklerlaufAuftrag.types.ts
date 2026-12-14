// entwicklerlaufAuftrag.types.ts
// Auftragsvertrag ohne Rückabhängigkeit auf native Befehle: Dateiaufträge aus `npm run gesetze`
// mit konkret geplanten Gesetzen samt Abschlussantwort.
import type { ImportindexKategorie } from '@/lib/domain/gesetz/normgeber';

/** Aktionen, die `npm run gesetze` als Dateiauftrag an die App übergibt. */
export const DATEIAUFTRAG_MODI = ['gesetzesxml', 'quelldateien', 'praefixstrukturen'] as const;

/** Ein konkret geplantes Gesetz; Angaben aus dem mitgelieferten Indexstand der Planung. */
interface AuftragsGesetz {
  kurztitel: string;
  langtitel: string;
  abrufkennung: string;
}

/**
 * Abschlussantwort eines Dateiauftrags (`arbeitsdaten/auftraege/<kennung>-<normgeber>.antwort.json`):
 * schreibt die App über den nativen Teil, liest und prüft `npm run gesetze`. Die Auftragsdatei selbst
 * schreibt `npm run gesetze` und liest der native Teil.
 */
export interface LaufAntwort {
  kennung: string;
  normgeber: string;
  /** Regulärer Laufabschluss ohne schweren Fehler; sonst sind nicht genannte Gesetze unbestätigt. */
  abgeschlossen: boolean;
  bericht: {
    /** Einzeln bestätigt gespeicherte Gesetze (Kurztitel). */
    gespeicherteGesetze: string[];
    teilerfolge: { kurztitel: string; meldung: string }[];
    fehlgeschlagen: { kurztitel: string; meldung: string }[];
  };
}

/**
 * Dateiauftrag genau für die geplanten Gesetze: lokale GesetzesXML-Erzeugung (`gesetzesxml`),
 * reine Quellenbeschaffung (`quelldateien`) oder Präfixbefunde aus vorhandenem GesetzesXML
 * (`praefixstrukturen`, nur Bund/BW).
 */
export type EntwicklerlaufAuftrag =
  Dateiauftrag<'gesetzesxml'> | Dateiauftrag<'quelldateien'> | Dateiauftrag<'praefixstrukturen'>;

type Dateiauftrag<M extends (typeof DATEIAUFTRAG_MODI)[number]> = {
  modus: M;
  normgeber: ImportindexKategorie;
  kennung: string;
  gesetze: AuftragsGesetz[];
  debug?: boolean;
};
