/** Öffnet eine Gesetzesreferenz mit optionalem Ziel. Die Oberfläche bestätigt
 * den eigenen Zielwechsel im Rückruf. Der Hook liefert Abschluss und gezielten
 * Abbruch, der auch interne Wiederholungen erfasst. Bestandsbefunde und
 * laufende Quellenimporte bleiben davon unabhängig. Eine Ansicht kann Import,
 * Sperrhinweis und Fehler selbst anzeigen (Importanzeige); Importe aus dem
 * Öffnen (Suchauftrag) melden ihre Befunde als Banner „Importiert“. */
export { useOeffnungssteuerung, zeigeNormzielHinweis } from './useOeffnungssteuerung';
export type {
  AbschlussMelden,
  Importanzeige,
  Oeffnungsfehleranzeige,
  Suchauftrag,
  Suchimport,
} from './useOeffnungssteuerung';

/** XML-ID zum ausdrücklichen Ziel einer bereits geladenen Darstellung.
 * Liefert null bei fehlendem Ziel und undefined ohne Zielangabe. */
export { normziel } from './oeffnungsziel';

/** Bereitet einen angeklickten Verweis als Öffnungsziel mit Ausgangsstelle vor.
 * Ein ganzes Gesetz hat keinen Normwunsch. Die Auflösung erfolgt beim Öffnen. */
export { verweisOeffnungsziel } from './oeffnungsziel';
