// dateiaustausch-bedienung.index.ts
// Öffentliche Einstiege für Export und Datei-Import im Desktop-Hauptfenster.

/**
 * Zeigt den laufenden Datei-Import oder das fertige Ergebnis des Hauptfensters.
 * Ruft beim Schließen die übergebene Aktion auf. Die Konfliktauflösung meldet
 * geänderte Gesetze zum Neuladen und zeigt Fehler im Importbericht.
 */
export { DateiImportOverlay } from './DateiImportOverlay';
/** Exportiert ausgewählte Kategorien. Fehler und Dialogabbruch lassen das Overlay offen. */
export { ExportOverlay } from './ExportOverlay';
/**
 * Einmal je Desktop-Hauptfenster einbinden. Der Lesezugriff liefert auch den
 * zuletzt angeforderten Overlay-Wechsel vor dem Rendern.
 * Liefert die Aktionen für Menü, abgelegte Dateien und Schließen und meldet
 * den Abschluss eines Imports. Schließen verwirft ein fertiges Ergebnis.
 * Ein laufender Import setzt sich im Hintergrund fort.
 */
export { useDateiImportAktionen } from './useDateiImportAktionen';
