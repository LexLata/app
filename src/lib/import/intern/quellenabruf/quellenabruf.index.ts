// quellenabruf.index.ts
// Gemeinsame Verbindungs-, Drosselungs- und Parallelitätsregeln für Abrufe.

/** Führt Arbeiten mit begrenzter Gleichzeitigkeit aus; Ergebnisse in Abschlussreihenfolge. */
export { parallelMitLimit } from './parallelMitLimit';
/** Gleichzeitigkeitsgrenze für HTTP-Abrufe beziehungsweise BW-Fenster. */
export { berechneImportParallelitaet } from './importParallelitaet';
/** Drosselung für Serien von Abrufen an dieselbe Website. */
export { berechneVerzoegerungMs, warte } from './ladeDrosselung';
/** Verbindungsfehler erkennen und formulieren, Erreichbarkeit prüfen. */
export {
  FEHLERTEXT_KEINE_VERBINDUNG,
  formuliereVerbindungsFehler,
  istBerechtigungsFehler,
  istVerbindungsFehler,
  pruefeErreichbarkeit,
  timeoutSignal,
  AktualisierungAbgebrochen,
  pruefeAktualisierungsabbruch,
  pruefeHttpAbbruch,
  type ImportFehlerKategorie,
} from './internetVerbindung';
/** Erreichbarkeitsprüfung der Quelle eines Normgebers (Bund, BW, EU) mit einheitlicher Adresse. */
export { pruefeQuelleErreichbar } from './quellenErreichbarkeit';
