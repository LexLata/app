// Öffentlicher Einstieg für gesetzesbezogene Dateien und ihre gemeinsamen Abläufe.

/** Speichern koordiniert die Gesetzesdatei mit Suchverzeichnis und Titelergänzung.
 * Löschen meldet den Transportstatus nach bestätigter Entfernung. */
export { speichereGesetz, loescheGesetz } from './gesetzSchreibablauf';

/** Zugriff auf Gesetzesdateien, Ladebefunde und abgeschlossene Speicherbatches. */
export {
  leseGesetzInfos,
  type GesetzLadeBefund,
  LANDESRECHT_BW_QUELLE,
  BeschaedigteGesetzdateiFehler,
  GesetzSpeicherFolgefehler,
  type GesetzLoeschErgebnis,
  ladeGesetzesXML,
  ladeAlleGesetzeFuerPruefung,
  ladeGesetzeFuerPruefung,
  ladeGesetzFuerVerknuepfung,
  ladeGesetzquelleUnterSperre,
  pruefeGesetzDatei,
  sichereUngueltigeGesetzDatei,
  beiSpeicherBatchAbgeschlossen,
  istSpeicherBatchRuhig,
  mitSpeicherSammelbatch,
  type SpeicherSammelbatch,
  warteAufSpeicherBatchAbschluss,
  beendenVorbereiten,
  leseGesetz,
  leseGesetzesreferenzen,
  pruefeGesetzExistenz,
  type GesetzLeseErgebnis,
  istSuchverzeichniseintragAktuell,
  type GesetzLadeabschluss,
  gesetzBefundAlsMeldung,
  meldeGesetzBefundeAnEmpfaenger,
  type GesetzZustandsBefund,
} from './gesetzspeicher/gesetzspeicher.index';

/** Zugriff auf nichtamtliche Titel und Meldungen über bestätigte Dateiänderungen. */
export {
  beiNichtamtlicheTitelGeschrieben,
  pruefeNichtamtlicheTitelXML,
  existierenNichtamtlicheTitelFuerPruefung,
  ladeNichtamtlicheTitelFuerPruefung,
  BeschaedigteTiteldateiFehler,
  ladeNichtamtlicheTitel,
  ergaenzeMitgelieferteNichtamtlicheTitel,
  synchronisiereEinNichtamtlicheTitel,
  ersetzeNichtamtlicheTitelDatei,
  leseNichtamtlicheTitelRohtext,
  leseNichtamtlicheTitelFuerExport,
} from './nichtamtliche-titel/nichtamtliche-titel.index';

/** Zugriff auf das abgeleitete Suchverzeichnis. Ohne Abgleich bestätigt es kein Fehlen. */
export {
  leseSuchverzeichnis,
  mitSuchverzeichnisFuerKurzbefehlsbereinigung,
  type Suchverzeichnis,
  gleicheSuchverzeichnisAb,
  leseAbgeglichenesSuchverzeichnis,
  type SuchverzeichnisAbgleichErgebnis,
  type SuchverzeichnisFortschritt,
  vergleicheSuchverzeichnisDateistempel,
} from './suchverzeichnis/suchverzeichnis.index';
