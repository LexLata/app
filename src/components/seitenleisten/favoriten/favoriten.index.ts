/** Legt Favoriten anhand eingegebener Normbezeichnungen an. Der Aufrufer stellt den Ladezustand mit Suspense dar. */
export { FavoritenHinzufuegenOverlay } from './FavoritenHinzufuegenBeiBedarf';

/** Zeigt die Favoriten mit Tastaturhinweisen und meldet beim Anklicken die XML-ID. */
export { Favoritenleiste } from './Favoritenleiste';
/** Lädt auflösbare Favoriten und bindet die Tastatursteuerung an die Lebensdauer der Instanz. */
export { useFavoritenleiste } from './useFavoritenleiste';
/** Favoritenziel mit Anzeige-Bezeichnung und XML-ID. */
export type { FavoritenEintrag } from './useFavoritenleiste';
