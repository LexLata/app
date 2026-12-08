// dateiaustausch-bedienung.index.ts
// Öffentliche Einstiege für Datei-Import am Desktop und gemeinsame Exportbedienung.

/**
 * Zeigt den laufenden Datei-Import oder das fertige Ergebnis des Hauptfensters.
 * Ruft beim Schließen die übergebene Aktion auf. Die Konfliktauflösung meldet
 * geänderte Gesetze zum Neuladen und zeigt Fehler im Importbericht.
 */
export { DateiImportOverlay } from './DateiImportOverlay';
/**
 * Einmal je Desktop-Hauptfenster einbinden. Der Lesezugriff liefert auch den
 * zuletzt angeforderten Overlay-Wechsel vor dem Rendern.
 * Liefert die Aktionen für Menü, abgelegte Dateien und Schließen und meldet
 * den Abschluss eines Imports. Schließen verwirft ein fertiges Ergebnis.
 * Ein laufender Import setzt sich im Hintergrund fort.
 */
export { useDateiImportAbschluss, useDateiImportAktionen } from './useDateiImportAktionen';

/** Gemeinsame Checkboxen und Exportaktion im Rahmen des Aufrufers. */
export { ExportauswahlInhalt } from './ExportauswahlInhalt';
/** Verwaltet Kategorieauswahl und laufenden Export im jeweiligen Overlay. */
export { useExportauswahl } from './useExportauswahl';
