/** Liest das abgeleitete Suchverzeichnis ohne Abgleich mit dem Gesetzesordner. */
export {
  leseSuchverzeichnis,
  mitSuchverzeichnisFuerKurzbefehlsbereinigung,
  type Suchverzeichnis,
} from './suchverzeichnisDatei';

/** Gleicht die Einträge mit dem Gesetzesordner ab. Erst ein vollständiger Bestand
 * erlaubt Aussagen über fehlende Gesetze. */
export {
  gleicheSuchverzeichnisAb,
  leseAbgeglichenesSuchverzeichnis,
  type SuchverzeichnisAbgleichErgebnis,
  type SuchverzeichnisFortschritt,
} from './suchverzeichnisAbgleich';
export { vergleicheSuchverzeichnisDateistempel } from './suchverzeichnisStempelvergleich';

/** Merkt nur die betroffene Datei vor und übernimmt die gesammelten Änderungen
 * beim Batchabschluss. Ein Fehler kann das Verzeichnis entwerten. */
export { merkeSuchverzeichnisPflege, pflegeSuchverzeichnis } from './suchverzeichnisPflege';
