// hilfsfenster.index.ts
// Öffentlicher Zugang zur Labelzuordnung und zum Laden der Hilfsfenster.

// Statisch verfügbar, unabhängig von den dynamisch geladenen Fensterwurzeln.
export { FensterStartFehler } from './gemeinsam/FensterStartFehler';

/**
 * Lädt die Wurzelkomponente zum Hilfsfenster-Label, ohne sie zu rendern.
 * Erkennt verweismarkierung- und kommentar-Präfixe sowie markierungskonflikte und
 * einstellungen. Andere Labels liefern null, ohne eine Fensterkomponente
 * zu laden; Hauptfenster und mobile Ansicht bestimmt der Aufrufer.
 * Nur das passende Hilfsfenster wird dynamisch geladen. Ladefehler werden
 * als abgelehntes Promise weitergereicht. Plattforminitialisierung,
 * Startvorbereitung und Fehlerbehandlung bleiben beim Aufrufer.
 */
export { ladeHilfsfensterWurzel } from './hilfsfensterWurzel';
