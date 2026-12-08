/** Fachlicher Zugang zur Verweiserkennung. */

/**
 * Liefert vorläufige Abschnitte für die Auswahl und das Laden der Zielgesetze.
 * Für die Kandidatensuche wird Canon-Schreibweise grundsätzlich berücksichtigt.
 * Eingaben sind der ursprüngliche Verweistext, bekannte Bezeichnungen und der Ausgangsnormgeber.
 */
export { analysiereVerweistextZielgesetze } from './verweistextParser';

/**
 * Zerlegt Verweistext anhand bekannter Bezeichnungen und der Normpräfixprofile der Zielgesetze.
 * Liefert Textabschnitte und Mehrdeutigkeiten zur weiteren Auflösung. Ohne Profilabfrage
 * gilt die allgemeine Grammatik. Die Analyse lädt und prüft keine Zielgesetze.
 */
export { analysiereVerweistext } from './verweistextParser';

export type { Normabschnitt, MehrdeutigeNormgrenze } from './verweiserkennung.types';

/** Bereitet vorhandene Gesetzesbezeichnungen und optional übergebenes Alias-XML einmal vor.
 * Ohne Diagnoseempfänger führen Formatfehler zum Abbruch. Fehlende Aliasziele
 * werden bei ihrem Vorkommen im Eingabetext als Einschränkung gemeldet.
 */
export { bereiteGesetzesbezeichnungenVor } from './gesetzesbezeichnungen';

/** Bereitet den in App und Entwicklerlauf mitgelieferten Aliasbestand mit denselben Regeln vor. */
export { bereiteMitgelieferteGesetzesbezeichnungenVor } from './gesetzesbezeichnungen';

/** Repositoryrelativer Pfad des mitgelieferten Aliasbestands für Leser ohne Vite-Einbindung. */
export { VERWEISALIASDATEI } from './gesetzesbezeichnungen';

export type { Gesetzesbezeichnungen } from './gesetzesbezeichnungen';

/**
 * Erkennt Normangaben im ursprünglichen Normtext. Jede Kette beginnt mit einem
 * Normpräfix. Bei Eigenverweisen kann die mitgegebene Ausgangsstruktur
 * mehrdeutige Fortsetzungen auflösen. Sonst bleiben sie Zusatzangaben.
 * Gibt Zeichenbereiche und Gesetzeszuordnungen zurück, ohne Gesetze zu laden.
 */
export { analysiereNormtext } from './normtextParser';
