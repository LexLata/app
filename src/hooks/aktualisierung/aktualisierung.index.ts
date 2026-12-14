/** Einmal je Hauptfenster aufrufen. Führt Aktualisierungen unabhängig
 * von der Ansicht aus und verteilt Ergebnisse anhand ihrer Sichtbarkeit beim Abschluss.
 * Die native Registrierung entscheidet über Starts in konkurrierenden Fenstern. */
export { useAktualisierungssteuerung } from './useAktualisierungssteuerung';
export type { Aktualisierungssteuerung } from './useAktualisierungssteuerung';
export type { Aktualisierungszeilenstand } from './aktualisierungszeile';
