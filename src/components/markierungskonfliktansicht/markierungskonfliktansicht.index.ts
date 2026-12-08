/**
 * Lädt und beobachtet bei aktiver Ansicht den Prüfstand und verwaltet Auswahl und Aktionsabschlüsse.
 * Meldet die sichtbare Anzahl optional an den Fensterrahmen und stellt Ladefehler in der Ansicht dar.
 * Im mobilen Betrieb bereitet der Hook außerdem die Rückkehr zur gespeicherten Oberfläche vor.
 */
export { useKonfliktansicht } from './useKonfliktansicht';

/**
 * Zeigt den Prüfstand derselben Ansicht als Konfliktliste mit Vorschau.
 * Aktualisiert die Auswahl oder meldet sie an den mobilen Aufrufer, wenn dieser die Auswahl öffnet.
 */
export { Konfliktlisteninhalt } from './Konfliktlisteninhalt';

/**
 * Zeigt und startet Aktionen derselben Ansicht in der Seitenleiste oder in einem mobilen Teiloverlay.
 * Der Aufrufer gibt Aktionen frei und legt fest, wie Detailvorschau oder Zielnavigation erscheinen
 * und auf welchem Weg die Verweisbearbeitung geöffnet wird.
 * Aktionsfehler werden in der Konfliktansicht gemeldet.
 */
export { Konfliktaktioneninhalt } from './Konfliktaktioneninhalt';
