// Fachliche Eingaberegeln: docs/doku/zitatgrammatik.md.
// Verweistextparser: tokenisieren, Gesetzesbezeichnungen zuordnen, Normgrenzen
// und Mehrdeutigkeitskandidaten bilden. Außenimporte über verweiserkennung.index.ts.
// analysiereVerweistextZielgesetze liefert vorläufige Canon-Kandidaten zur Zielauswahl;
// analysiereVerweistext aktiviert Canon-Grammatik nur über die Profilabfrage des Aufrufers.
// Die Gesetzeszuordnung erfolgt rückwirkend im Normgrenzendurchlauf.
// Datei-/Importzugriffe, bindende Nutzerauswahlen und Existenzprüfung liegen beim Aufrufer.
//
// Ein Kurztitel schließt den Gesetzesabschnitt und Zusatzanker. Neue Normsymbole und
// Semikola begrenzen die Gesetzeszuordnung; bloße Zahlen im offenen Fenster
// erhalten dessen Kurztitel. Komma und Schrägstrich können nach prüfbaren
// Zusatzangaben mehrdeutige Normkandidaten erzeugen. Bei Pluralsymbolen ist
// der letzte verbleibende Kandidat im Cluster als zweite Norm zwingend.
// Zusatzangaben ohne Normbezug ergeben Einträge ohne Ziel, bloße Kurztitel
// Verweise auf ganze Gesetze (`ganzesGesetz`). Römische Zahlen
// gelten als Absatzkurzformen, außer unmittelbar nach einem Kurztitelwort.
//
// Erkannte Abschnitte decken den Eingabetext lückenlos und ohne Überlappung ab;
// leere Ergebnisse sind erlaubt. Textpositionen beziehen sich auf die Eingabe.
// Führende sonstige Wörter ohne folgendes Komma gehören zur folgenden Norm.
// MehrdeutigeNormgrenze verweist auf den Kandidaten und seinen früheren Zusatzanker.
// Spätere Gesetzesangaben und Folgenummern unter Gliederungsartikeln liefern
// zusätzliche Kandidaten; deren Existenz und Vorrang prüft der Aufrufer.
// Grenzen: keine Existenzprüfung und keine Intervallauflösung. Sonderzeichen
// in unbekannten Kurztiteln bleiben ungeschützt; Wörter sind Kurztitel-Kandidaten.

import type { Normgeber } from '@/lib/domain/gesetz/gesetzTypes';
import type { Gesetzesbezeichnungen } from './gesetzesbezeichnungen';
import type { NormPraefixFamilie } from '@/lib/domain/gesetz/normPraefixe';
import { tokenisiere } from './normgrammatik.tokenizer';
import { wendeCanonKontextAn } from './normgrammatik.canon';
import type { Normabschnitt, MehrdeutigeNormgrenze } from './verweiserkennung.types';
import type { VerweistextAnalyse } from './verweistextParser.types';
import { erzeugeNormState } from './normgrammatik.normzustand';
import type { NormKontext } from './normgrammatik.normzustand';
import { verarbeiteToken } from './normgrammatik.normgrenzen';

/** Vorläufige Kandidaten, ausschließlich für Zielauswahl und Profilladen.
 * Die angenommene Canon-Grammatik ist noch keine Speicherentscheidung. */
export function analysiereVerweistextZielgesetze(
  text: string,
  bezeichnungen?: Gesetzesbezeichnungen,
  normgeber?: Normgeber,
): Normabschnitt[] {
  return analysiereToken(
    text,
    wendeCanonKontextAn(tokenisiere(text, bezeichnungen, normgeber), () => true, text),
  ).abschnitte;
}

export type VerweistextProfilabfrage = (
  kontext: Pick<Normabschnitt, 'gesetzRoh' | 'textStart' | 'gesetzesauswahl'>,
) => NormPraefixFamilie | undefined;

export function analysiereVerweistext(
  text: string,
  profil?: VerweistextProfilabfrage,
  bezeichnungen?: Gesetzesbezeichnungen,
  normgeber?: Normgeber,
): VerweistextAnalyse {
  const tokens = tokenisiere(text, bezeichnungen, normgeber);
  if (!profil) return analysiereToken(text, tokens);
  // Canon klassifiziert Token in-place; die vorläufige Analyse erhält deshalb
  // eigene Tokenobjekte. Die vorbereitete Kurztitelsuche bleibt ein Analyselauf.
  const kandidaten = analysiereToken(
    text,
    wendeCanonKontextAn(
      tokens.map((token) => ({ ...token })),
      () => true,
      text,
    ),
  ).abschnitte;
  const anPosition = (position: number) => {
    // Die Kandidaten kacheln den Text ab 0. Für die nichtnegativen
    // Tokenpositionen ist der erste Kandidat mit einem späteren Ende zuständig;
    // sein Start folgt unmittelbar auf die bereits ausgeschlossenen Kandidaten.
    const kandidat = kandidaten.find((z) => position < z.textEnde);
    return kandidat ? profil(kandidat) : undefined;
  };
  return analysiereToken(
    text,
    wendeCanonKontextAn(tokens, (position) => anPosition(position) === 'canon', text),
  );
}

function analysiereToken(text: string, tokens: ReturnType<typeof tokenisiere>): VerweistextAnalyse {
  const abschnitte: Normabschnitt[] = [];
  const ambiguitaeten: MehrdeutigeNormgrenze[] = [];
  const ctx: NormKontext = { text, tokens, abschnitte, ambiguitaeten, state: erzeugeNormState() };

  let ti = 0;
  while (ti < tokens.length) {
    ti = verarbeiteToken(ctx, ti);
  }

  // Vor der Textkachelung prüfen: ein führendes Semikolon liegt vor der
  // ersten Norm und begrenzt deren spätere Gesetzesangabe nicht.
  ergaenzeSpaetereGesetzesangaben(abschnitte, tokens);

  // Führender Text gehört zum ersten Abschnitt, damit der Zeichenbereich
  // den Verweistext ab dem ersten Zeichen abdeckt.
  if (abschnitte.length > 0) abschnitte[0]!.textStart = 0; // beweisbar sicher durch length > 0

  return { abschnitte, ambiguitaeten };
}

/** Rückwärts nur bis zur nächsten Gesetzesangabe; Semikola begrenzen die
 * Ausnahme unabhängig vom offenen Gesetzesabschnitt der Normgrenzenhandler. */
function ergaenzeSpaetereGesetzesangaben(
  abschnitte: Normabschnitt[],
  tokens: ReturnType<typeof tokenisiere>,
): void {
  let spaetere: Normabschnitt['spaetereGesetzesangabe'];
  let tokenIndex = tokens.length - 1;
  for (let index = abschnitte.length - 1; index >= 0; index--) {
    const abschnitt = abschnitte[index]!;
    while (tokenIndex >= 0 && tokens[tokenIndex]!.start >= abschnitt.textStart) {
      if (tokens[tokenIndex]!.art === 'semikolon') spaetere = undefined;
      tokenIndex--;
    }
    if (abschnitt.gesetzRoh !== undefined) {
      spaetere = {
        gesetzRoh: abschnitt.gesetzRoh,
        textStart: abschnitt.textStart,
        ...(abschnitt.gesetzesauswahl ? { gesetzesauswahl: abschnitt.gesetzesauswahl } : {}),
      };
    } else if (spaetere && !abschnitt.ohneZiel) {
      abschnitt.spaetereGesetzesangabe = spaetere;
    }
  }
}
