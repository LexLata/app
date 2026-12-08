// importvorgang.index.ts
// Koordination von Gesetzesimport und Aktualisierung zwischen Fenstern.

/** Registriert den Vorgang, soweit Tauri verfügbar ist, und beendet ihn nach der Arbeit. */
export { mitManuellemImportVorgang } from './importVorgang';

/** Führt die Arbeit nur nach atomarer Registrierung aus und beendet den Vorgang anschließend. */
export { mitAutomatischemImportVorgang } from './importVorgang';

/** Koordiniert Einzelaktualisierungen über die Referenz und Sammelläufe appweit.
 * Ohne native Startbestätigung wird die Arbeit nicht ausgeführt. */
export { mitManuellerAktualisierung } from './importVorgang';
