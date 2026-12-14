// Herkunft des Bundes-Gesetzestexts für den Cloud-Lauf: amtliche Quelle, QuantLaw-Archiv und Auswahl.

/** Öffnet die Bundesquelle der konfigurierten Datenquelle (`gesetze-im-internet` oder `quantlaw`).
 * Eingaben: Datenquelle und Kontext (Abruffunktion, optionales Abbruchsignal, Uhr).
 * Ergebnis: geöffnete Quelle mit Herkunftsnachweis. Quellenfehler beim Öffnen werfen
 * `CloudBundQuellenfehler`; Benutzerabbruch wirft den Abbruchgrund. Kein automatischer Fallback. */
export { oeffneCloudBundQuelle } from './bundQuellenauswahl';

/** Öffnet direkt das QuantLaw-Archiv (mit Archiv-URL); Fehlerverhalten wie `oeffneCloudBundQuelle`.
 * Für Tests mit lokalem Archiv. */
export { oeffneQuantlawBundQuelle } from './bundQuelleQuantlaw';

/** Quelle eines Laufs: Herkunftsnachweis, Importindex, Original-XML je Abrufkennung, `schliessen()`
 * (auch nach Fehlern aufzurufen). */
export type { CloudBundQuelle } from './bundQuelle';

/** Fehler beim Öffnen der Quelle; trägt den bis dahin erreichten Herkunftsnachweis. */
export { CloudBundQuellenfehler } from './bundQuelle';

/** Herkunftsnachweis, Archivnachweis, Quellenfehler, Datenquelle und Öffnungskontext. */
export type {
  BundArchivnachweis,
  BundDatenquelle,
  BundHerkunft,
  BundQuellenfehler,
  BundQuellenkontext,
} from './bundQuelle';

/** Zulässige Arten von Quellenfehlern beim Öffnen. */
export { BUND_QUELLENFEHLERARTEN } from './bundQuelle';

/** Gesetzbezogener Archivfehler (Original fehlt, Identität, Metadaten usw.) samt Arten. */
export {
  QuantlawOriginalfehler,
  QUANTLAW_ORIGINALFEHLERARTEN,
  type QuantlawOriginalfehlerArt,
} from './bundQuelleQuantlaw';
