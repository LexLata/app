// App-Zugriff auf gespeicherte und veröffentlichte Datenbankangebote.
export { liesGespeichertenDatenbankindex, rufeDatenbankindexAb } from './datenbankindexZugriff';
export { ladeDatenbankGesetz, ladeDatenbankImportindex } from './datenbankdateiZugriff';
/** Gemeinsame Fehlerzuordnung der Datenbankdownloads für Gesetze und Importindizes. */
export { datenbankabruffehlerErgebnis } from './datenbankdateiZugriff';
/** Liest das Angebot einer Referenz und konkreten Fassungsart aus dem Snapshot. */
export { findeDatenbankGesetzesangebot } from './datenbankdateiZugriff';
/** Liest alle Angebote einer Referenz (EU: je Fassungsart) ohne Auswahl aus dem Snapshot. */
export { findeDatenbankGesetzesangebote } from './datenbankdateiZugriff';
/** Liest die zentrale Freigabe der LexLata-Datenbank (Einstellung „LexLata-Datenbank verwenden“). */
export { istDatenbankFreigegeben } from './datenbankfreigabe';
/** Beschafft bei Datenbankfreigabe einen fehlenden, ungültigen oder versionsfremden gespeicherten
 * Datenbankindex (beim App-Start); gültiger Index bleibt unverändert. Wirft nicht. */
export { stelleFehlendenDatenbankindexBereit } from './datenbankindexBereitstellung';
