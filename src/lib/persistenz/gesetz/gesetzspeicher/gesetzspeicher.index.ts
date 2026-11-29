/** Liest Gesetzesdateien und ihre Kopfangaben. Ladebefunde beschreiben reparierbare
 * und nicht reparierbare Dateizustände. */
export { leseGesetzInfos } from './gesetzInfosLesen';
export { ladeGesetzesXML, leseGesetzdatei } from './gesetzSpeicher';
export {
  leseGesetz,
  leseGesetzAusOrdnerauflistung,
  leseGesetzesreferenzen,
  pruefeGesetzExistenz,
  type GesetzLeseErgebnis,
} from './gesetzSpeicher.einzelweg';

/** Strikte Lesezugriffe prüfen die vorhandenen Quellen ohne Bestandsänderung.
 * Eine Sicherung kann die bestätigte Entfernung einer ungültigen Datei auslösen. */
export {
  ladeAlleGesetzeFuerPruefung,
  ladeGesetzeFuerPruefung,
  ladeGesetzFuerVerknuepfung,
  ladeGesetzquelleUnterSperre,
} from './gesetzSpeicher.pruefladen';
export { pruefeGesetzDatei, sichereUngueltigeGesetzDatei } from './gesetzSpeicher.sicherung';
export {
  LANDESRECHT_BW_QUELLE,
  BeschaedigteGesetzdateiFehler,
  GesetzSpeicherFolgefehler,
  fehlertext,
  type GesetzLoeschErgebnis,
  type GesetzLadeBefund,
  type GesetzLadeabschluss,
} from './gesetzSpeicher.typen';
export {
  gesetzBefundAlsMeldung,
  meldeGesetzBefundeAnEmpfaenger,
  type GesetzZustandsBefund,
} from './gesetzSpeicher.befunde';

/** Schreibt oder löscht unter der Gesetzessperre. Die jeweilige Bestätigung
 * läuft nur nach erfolgreichem Dateizugriff und noch unter der Sperre. */
export { schreibeGesetzDatei, loescheGesetzDatei } from './gesetzSpeicher.schreiben';
export { mitPruefpflichtigemGesetzVorgang } from './gesetzSpeicher.quellvorgang';

/** Verfolgt laufende Gesetzesvorgänge und benachrichtigt die Empfänger beim Batchabschluss. */
export {
  beiSpeicherBatchAbgeschlossen,
  istSpeicherBatchRuhig,
  mitSpeicherSammelbatch,
  type SpeicherSammelbatch,
  warteAufSpeicherBatchAbschluss,
  beendenVorbereiten,
  nachSpeichernPruefen,
} from './gesetzSpeicherEreignisse';

/** Prüft die tatsächlichen Dateinamen und Dateistempel des Gesetzesordners.
 * Eine unvollständige Stempelliste löst GesetzDateistempelFehler aus. */
export { gruppiereDateinamen } from './gesetzSpeicher.dateien';
export {
  gleicherDateistempel,
  istDateistempel,
  leseGesetzDateistempel,
  GesetzDateistempelFehler,
  istSuchverzeichniseintragAktuell,
} from './gesetzDateistempel';
