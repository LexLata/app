// importvorgang.index.ts
// Koordination von Gesetzesimport und Aktualisierung zwischen Fenstern.

/** Registriert den Vorgang, soweit Tauri verfügbar ist, und beendet ihn nach der Arbeit. */
export { mitManuellemImportVorgang } from './importVorgang';

/** Führt die Arbeit nur nach atomarer Registrierung aus und beendet den Vorgang anschließend. */
export { mitAutomatischemImportVorgang } from './importVorgang';

/** Erwirbt die Sperre für das Gesetz. Ohne Tauri darf der manuelle Vorgang fortfahren. */
export { versucheGesetzSperreZuErhalten } from './importVorgang';

/** Gibt eine erworbene Gesetzsperre frei. */
export { gibGesetzSperreFrei } from './importVorgang';

/** Wartet auf die Freigabe der Gesetzsperre. IPC-Fehler werden weitergegeben. */
export { warteAufGesetzImport } from './importVorgang';
