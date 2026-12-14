// entwicklerlauf.index.ts
// Auftragseinstieg des Entwicklerlaufs.
/** Führt den Auftrag aus, meldet Ergebnisse im Terminal und beendet die Entwicklungs-App.
 * Lädt die Betriebsarten erst beim Aufruf.
 */
export { starteEntwicklerlauf } from './entwicklerlaufEinstieg';

/** Liest die kuratierte Gesetzesliste der CLI; ungültige Listen werden vollständig zurückgewiesen. */
export { leseGrundbestand } from '@/lib/import/intern/datenbankvertrag/datenbankvertrag.index';
