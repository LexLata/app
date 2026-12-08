// Gemeinsame Ergebnis- und Zwischentypen der Verweiserkennung für Verweistext- und Normtext-Profil.
// Reine Typen ohne Auflösungslogik; Ablauf steht im Kopf von verweistextParser.ts.

import type { Gesetzesbezeichnungsauswahl } from './gesetzesbezeichnungen';
import type { ZusatzArt } from './normgrammatik.tokenizer';

export interface Zeichenbereich {
  start: number;
  ende: number;
}

export interface Normabschnitt {
  /** Zeichenbereiche tatsächlich genannter Normzahlen, in Eingabereihenfolge. */
  normzahlbereiche?: Zeichenbereich[];
  /** Gesetzesangabe in ursprünglicher Schreibweise. Ohne Angabe gilt das Ausgangsgesetz. */
  gesetzRoh?: string;
  /** Auswahl für eine vollständig erkannte Gesetzesbezeichnung. */
  gesetzesauswahl?: Gesetzesbezeichnungsauswahl;
  /** Nächste ausdrückliche Gesetzesangabe vor einem Semikolon. Nur prüfen,
   * wenn die Norm ohne eigene Gesetzesangabe im Ausgangsgesetz fehlt.
   * Die Textposition übernimmt die bindende Auswahl dieser Gesetzesangabe. */
  spaetereGesetzesangabe?: Pick<Normabschnitt, 'textStart' | 'gesetzesauswahl'> & {
    gesetzRoh: string;
  };
  /** Rohe Normzahl, ggf. zweiteilig (Gliederungsartikel-Binnenparagraph,
   *  z.B. "229 2" für "Art. 229 § 2"), Leerzeichen-getrennt im Eingabetext. */
  normzahlRoh: string;
  /** Ausdrückliche Normpräfixe, kanonisch als Einzelpräfixe; auch bei
   * Zahlenketten fortgeführt. Ohne Symbol bleibt die Familie offen.
   * Bei „Art. 229 6“ ist nur das tatsächlich genannte Artikelpräfix enthalten;
   * die exakte Auflösung prüft den Binnenparagraphen anhand des Gesetzes. */
  praefix?: string[];
  /** Geordnete Deutungen einer bloßen Folgenummer unter einem
   * Gliederungsartikel: zuerst Binnenparagraph, danach eigenständiger Artikel.
   * Vorläufige Kandidaten; keine zusätzliche gespeicherte Zustandsquelle. */
  normKandidaten?: Array<{ normzahlRoh: string; praefix: string[] }>;
  /** Normangabe in ursprünglicher Schreibweise, etwa „Art. 9999“ oder „281“. */
  anzeigeText: string;
  /** Zeichenbereich im Verweistext, nullbasiert in UTF-16, Ende exklusiv.
   *  Die Abschnitte decken den Text lückenlos und überschneidungsfrei ab. */
  textStart: number;
  textEnde: number;
  /** Text ohne erkennbares Ziel, etwa ein alleinstehendes „Abs. 3“. */
  ohneZiel?: boolean;
  /** Verweis auf ein ganzes Gesetz wie „GG“, mit Gesetzesangabe und ohne Normzahl. */
  ganzesGesetz?: boolean;
}

/**
 * Mehrdeutige Kommagrenze nach Abs/S/Nr/lit unter einem §-/Art.-Singular oder
 * ohne Symbol (siehe Ablaufkommentar in verweistextParser.ts): `index` ist der
 * bereits als eigenständige Norm angelegte KANDIDAT – löst der Aufrufer die
 * Prüfung POSITIV auf (die Norm
 * an `vorherigerIndex` hat tatsächlich ein `art` mit Bezeichnung `wert`),
 * verwirft er den Kandidaten wieder (aus dem abschnitte-Array entfernen) und
 * lässt `vorherigerIndex` dessen Textbereich stattdessen mit übernehmen.
 */
export interface MehrdeutigeNormgrenze {
  index: number;
  vorherigerIndex: number;
  art: ZusatzArt;
  wert: string;
  /**
   * Zum Zeitpunkt der Mehrdeutigkeit bereits etablierte übergeordnete
   * Kontext-Werte (siehe ZusatzKontext in normStrukturPruefung.ts) – für die
   * hierarchische statt normweit-flachen Existenzprüfung. `absatzKontext`
   * ist nur gesetzt, wenn `art` NICHT selbst 'absatz' ist (Absatz ist die
   * oberste Ebene, braucht keinen eigenen Kontext); `satzKontext` nur bei
   * 'nummer'/'litera'; `nummerKontext` nur bei 'litera'. Undefined bedeutet
   * jeweils "kein Absatz/Unterabsatz/Satz/Nr. zuvor im Zitat genannt" – die
   * Prüfung fällt dann auf die normweite Suche zurück (siehe
   * pruefeZusatzangabe). `unterabsatzKontext` ist wie `satzKontext` nur bei
   * 'satz'/'nummer'/'litera' gesetzt (Unterabsatz liegt zwischen Absatz und
   * Satz, siehe VERFEINERUNGS_EBENE in normgrammatik.syntax.ts).
   */
  absatzKontext?: string;
  unterabsatzKontext?: string;
  satzKontext?: string;
  nummerKontext?: string;
  /**
   * Weitere Abs/S/Nr/lit-Angaben, die DIREKT (vor dem nächsten Komma) auf den
   * Kandidatenwert selbst folgen und ihn damit präzisieren (z.B. "434 Abs 1,
   * 2 Abs 3" → Kette [{art:'absatz', wert:'3'}] für den Kandidaten "2").
   * Ist eine Kette vorhanden, genügt die Prüfung von `wert` allein nicht
   * mehr – es muss zusätzlich geprüft werden, ob der Kandidat SELBST diese
   * Kette enthält (siehe pruefeZusatzangabeMitKette in
   * normStrukturPruefung.ts). Strukturell unmögliche Ketten (z.B. Absatz
   * gefolgt von Absatz – Absätze haben keine Absätze) führen bereits beim
   * Parsen dazu, dass gar kein MehrdeutigeNormgrenze entsteht, siehe
   * VERFEINERUNGS_EBENE in normgrammatik.syntax.ts.
   */
  verfeinerung?: Array<{ art: ZusatzArt; wert: string }>;
}

/** Eine Normangabe im Fließtext samt Originalpositionen (UTF-16, Ende exklusiv). */
export interface ErkannteNormangabe {
  normbezeichnung: string;
  normzahlbereiche: Zeichenbereich[];
  textbereich: Zeichenbereich;
  /** Ende der Kette einschließlich Zusatzangaben, vor einer Gesetzesangabe. */
  normangabeEnde: number;
  /** Als Zusatz fortgeführte Zahlen ohne sichere strukturelle Entscheidung. */
  nichtAufloesbareNormgrenzen?: Zeichenbereich[];
  gesetzesauswahl?: Gesetzesbezeichnungsauswahl;
}
