// oeffnen-bausteine.index.ts
// Bausteine für das Öffnen auf Desktop und Mobil.

/** Zeigt ein installiertes Gesetz oder ein Importangebot. Der Aufrufer bestimmt Auswahl und Navigation. */
export { TrefferZeile } from './OeffnenTrefferZeile';

/** Hält den aktuellen Importindex-Suchbestand der Ansicht; bei Bedarf lädt er ihn und meldet Wartezeit und Fehler. */
export { useImportindexSuchbestand } from './useImportindexSuchbestand';
