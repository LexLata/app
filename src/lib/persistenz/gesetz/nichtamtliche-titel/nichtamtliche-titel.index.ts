/** Strikte Prüfung der Titeldatei ohne Synchronisierung, Sicherung oder Bestandsänderung. */
export {
  pruefeNichtamtlicheTitelXML,
  existierenNichtamtlicheTitelFuerPruefung,
  ladeNichtamtlicheTitelFuerPruefung,
  BeschaedigteTiteldateiFehler,
} from './nichtamtlicheTitelSpeicher.pruefen';

/** Liest örtlich gespeicherte Titel und ergänzt sie in der Darstellung fehlender Normtitel. */
export {
  ladeNichtamtlicheTitel,
  hatNormenOhneTitel,
  wendeNichtamtlicheTitelAn,
} from './nichtamtlicheTitelSpeicher.laden';

/** Synchronisiert fehlende Titeldateien aus mitgelieferten Ressourcen.
 * Der Datei-Import kann vorhandene Dateien lesen und vollständig ersetzen. */
export {
  ergaenzeMitgelieferteNichtamtlicheTitel,
  synchronisiereEinNichtamtlicheTitel,
  ersetzeNichtamtlicheTitelDatei,
  leseNichtamtlicheTitelRohtext,
} from './nichtamtlicheTitelSpeicher.synchronisieren';
export {
  NICHTAMTLICHE_TITEL_ORDNER,
  leseNichtamtlicheTitelFuerExport,
} from './nichtamtlicheTitelSpeicher';

/** Benachrichtigt angemeldete Empfänger nach bestätigtem Schreiben oder Entfernen einer Titeldatei. */
export { beiNichtamtlicheTitelGeschrieben } from './nichtamtlicheTitelEreignisse';
