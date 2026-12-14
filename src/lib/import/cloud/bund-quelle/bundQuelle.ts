// Cloud-Bundesquellenvertrag: Lauflebenszyklus und zwei Operationen (Importindexerstellung über
// den gemeinsamen TOC-Kern, Original-XML je Abrufkennung) samt laufbezogenem Herkunftsnachweis.
// Die Datenquelle wählt allein die Cloud-Konfiguration; kein automatischer Fallback.
import type { verarbeiteBundImportindex } from '@/lib/import/intern/importindex-erstellung/importindex-erstellung.index';

/** Kennungen der implementierten Bundes-Datenquellen. */
export type BundDatenquelle = 'gesetze-im-internet' | 'quantlaw';

/** Bestätigter Archivstand; nur bei Archivquellen (QuantLaw). */
export interface BundArchivnachweis {
  commit: string;
  /** Sekundengenauer UTC-Zeitstempel; gilt als Q aller Gesetze dieses Laufs. */
  archivierungsbeginn: string;
}

export const BUND_QUELLENFEHLERARTEN = ['git', 'archiv', 'zeit', 'toc'] as const;

/** Fehler beim Öffnen der Quelle; die Beschreibung enthält keine Quelltexte oder Secrets. */
export interface BundQuellenfehler {
  art: (typeof BUND_QUELLENFEHLERARTEN)[number];
  beschreibung: string;
}

/** Herkunftsnachweis eines Bundeslaufs (einmal je Lauf, nicht je Gesetz). */
export type BundHerkunft =
  | { datenquelle: BundDatenquelle; status: 'ausgewaehlt' }
  | { datenquelle: 'quantlaw'; status: 'bestaetigt'; archiv: BundArchivnachweis }
  | {
      datenquelle: BundDatenquelle;
      status: 'quellenfehler';
      archiv?: BundArchivnachweis;
      fehler: BundQuellenfehler;
    };

/** Erwartete Zuordnung laut geprüftem Bundes-Importindex. */
interface BundOriginalauftrag {
  abrufkennung: string;
  kurztitel: string;
  langtitel: string;
}

type ImportindexAuftrag<Ergebnis> = Omit<
  Parameters<typeof verarbeiteBundImportindex<Ergebnis>>[0],
  'abrufen' | 'signal'
>;

export interface CloudBundQuelle {
  readonly herkunft: BundHerkunft;
  /** Erstellt den Bundes-Importindex über den gemeinsamen TOC-Kern. */
  importindex<Ergebnis>(
    auftrag: ImportindexAuftrag<Ergebnis>,
  ): ReturnType<typeof verarbeiteBundImportindex<Ergebnis>>;
  /** Original-XML samt bestätigtem Quellabrufbeginn; Quellenfehler werfen ein Error mit
   * bereinigbarer Meldung, Benutzerabbruch wirft den Abbruchgrund. */
  original(auftrag: BundOriginalauftrag): Promise<{ xml: string; abrufbeginn: Date }>;
  /** Gibt temporäre Ressourcen frei; auch nach Fehlern aufzurufen. */
  schliessen(): Promise<void>;
}

/** Quellenfehler beim Öffnen mit dem bis dahin erreichten Herkunftsnachweis. */
export class CloudBundQuellenfehler extends Error {
  constructor(readonly herkunft: Extract<BundHerkunft, { status: 'quellenfehler' }>) {
    super(`Bundesquelle (${herkunft.datenquelle}): ${herkunft.fehler.beschreibung}`);
  }
}

export interface BundQuellenkontext {
  abrufen: typeof fetch;
  signal?: AbortSignal;
  jetzt: () => Date;
}
