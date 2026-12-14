// Öffentlicher Node-Einstieg für die Cloud-Erzeugung.
/** Führt den per CLI-Argumenten gewählten Cloud-Lauf aus und liefert den Exitcode.
 * Unvollständige Aufträge werfen. Der Workflow-Modus entfernt das Publikationstoken
 * aus der übergebenen Umgebung und gibt den Link zum Laufbericht aus. */
export { fuehreCloudLaufAus } from './cloudLauf';
