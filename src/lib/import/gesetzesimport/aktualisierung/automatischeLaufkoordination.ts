// Appweite Koordination automatischer Datenbank- und Direktläufe ohne Kenntnis der Oberfläche.
// Fachliche Auswahl und Übernahme liegen in den injizierten Wegen; hier nur Fälligkeit,
// native Voll-Lauf-Sperre und die zwei persistenten Betriebszeitpunkte.
import { ladeJSON, speichereJSON, istRecord } from '@/lib/persistenz/kern/kern.index';
import { rufeBefehl } from '@/lib/plattform/tauri-befehle/tauri-befehle.index';

/** Datenbankaktualisierung bzw. Direktaktualisierung. */
export type AutomatischerWeg = 'datenbank' | 'direkt';

/** Abschluss eines Wegs. Nur erfolg, teilfehler und keineKandidaten gelten als durchgeführter Lauf. */
export type Wegabschluss =
  'erfolg' | 'teilfehler' | 'keineKandidaten' | 'fehlschlag' | 'abgebrochen';

interface AutomatischerWegAuftrag {
  /** Aktiviertes Intervall; null bedeutet Nie. */
  intervallMs: number | null;
  /** Wertet Kandidaten erst bei Aufruf aus, also nach einem vorangegangenen Weg. */
  fuehreAus(signal: AbortSignal): Promise<Wegabschluss>;
}

export type AutomatischerLauf =
  | { art: 'nichtFaellig' }
  | { art: 'belegt' }
  | { art: 'abgebrochen' }
  | { art: 'koordinationsfehler'; meldung: string }
  | { art: 'ausgefuehrt'; wege: Partial<Record<AutomatischerWeg, Wegabschluss>> };

// Interner Betriebszustand, kein Einstellungswert: weder exportiert noch zurückgesetzt.
const BETRIEBSZEITPUNKTE_KEY = 'lexlata.betrieb.automatischeLaeufe';
const WEGE: readonly AutomatischerWeg[] = ['datenbank', 'direkt'];

type Betriebszeitpunkte = Partial<Record<AutomatischerWeg, string>>;

function istBetriebszeitpunkte(wert: unknown): wert is Betriebszeitpunkte {
  return istRecord(wert);
}

function liesBetriebszeitpunkte(): Betriebszeitpunkte {
  return ladeJSON(BETRIEBSZEITPUNKTE_KEY, {}, istBetriebszeitpunkte);
}

function schreibeBetriebszeitpunkt(weg: AutomatischerWeg, zeitpunkt: number) {
  speichereJSON(BETRIEBSZEITPUNKTE_KEY, {
    ...liesBetriebszeitpunkte(),
    [weg]: new Date(zeitpunkt).toISOString(),
  });
}

/** Fällig bei aktiviertem Intervall, wenn der letzte Lauf fehlt, ungültig, in der Zukunft
 * oder mindestens ein Intervall alt ist. */
function istAutomatischerWegFaellig(
  letzterLauf: unknown,
  intervallMs: number | null,
  jetzt: number,
): boolean {
  if (intervallMs === null) return false;
  const zeit = typeof letzterLauf === 'string' ? Date.parse(letzterLauf) : NaN;
  if (Number.isNaN(zeit) || zeit > jetzt) return true;
  return jetzt - zeit >= intervallMs;
}

/** Ob ein Wegabschluss den globalen Betriebszeitpunkt fortschreibt. */
function schreibtBetriebszeitpunktFort(abschluss: Wegabschluss): boolean {
  return abschluss === 'erfolg' || abschluss === 'teilfehler' || abschluss === 'keineKandidaten';
}

type Wegauftraege = Partial<Record<AutomatischerWeg, AutomatischerWegAuftrag>>;

function faelligeWege(wege: Wegauftraege, jetzt: number): AutomatischerWeg[] {
  const zeitpunkte = liesBetriebszeitpunkte();
  return WEGE.filter((weg) => {
    const auftrag = wege[weg];
    return (
      auftrag !== undefined &&
      istAutomatischerWegFaellig(zeitpunkte[weg], auftrag.intervallMs, jetzt)
    );
  });
}

async function gibVollLaufFrei(token: string) {
  try {
    await rufeBefehl('app_vorgang_abschliessen', { bereich: 'voll_lauf', token });
  } catch (fehler) {
    // Beim Schließen des Fensters gibt Rust die Sperre ohnehin frei.
    console.error('Freigabe der Voll-Lauf-Sperre wurde nicht bestätigt.', fehler);
  }
}

async function fuehreWegAus(
  auftrag: AutomatischerWegAuftrag,
  signal: AbortSignal,
): Promise<Wegabschluss> {
  try {
    const abschluss = await auftrag.fuehreAus(signal);
    return signal.aborted ? 'abgebrochen' : abschluss;
  } catch (fehler) {
    if (signal.aborted) return 'abgebrochen';
    console.error('Automatischer Aktualisierungsweg ist fehlgeschlagen.', fehler);
    return 'fehlschlag';
  }
}

// Läuft nur unter gehaltener Voll-Lauf-Sperre.
async function fuehreFaelligeWegeAus(
  wege: Wegauftraege,
  signal: AbortSignal,
  jetzt: () => number,
): Promise<AutomatischerLauf> {
  if (signal.aborted) return { art: 'abgebrochen' };
  // Ein anderes Fenster kann den Lauf zwischen erster Prüfung und Sperrerwerb beendet haben.
  const faellig = faelligeWege(wege, jetzt());
  if (!faellig.length) return { art: 'nichtFaellig' };
  const ergebnisse: Partial<Record<AutomatischerWeg, Wegabschluss>> = {};
  for (const weg of faellig) {
    const auftrag = wege[weg];
    if (!auftrag) continue;
    if (signal.aborted) return { art: 'abgebrochen' };
    const wegbeginn = jetzt();
    const abschluss = await fuehreWegAus(auftrag, signal);
    ergebnisse[weg] = abschluss;
    if (abschluss === 'abgebrochen') return { art: 'abgebrochen' };
    if (schreibtBetriebszeitpunktFort(abschluss)) schreibeBetriebszeitpunkt(weg, wegbeginn);
  }
  return { art: 'ausgefuehrt', wege: ergebnisse };
}

/** Prüft die Fälligkeit beider Wege und führt fällige Wege appweit höchstens einmal gleichzeitig aus.
 * Nach Erwerb der nativen Voll-Lauf-Sperre wird der persistente Stand erneut geprüft.
 * Datenbankweg vor Direktweg; ein Fehlschlag des Datenbankwegs löst keinen zusätzlichen Direktlauf aus.
 * Abbruch (z. B. Fensterschließung) beendet den Lauf ohne Fortschreibung; die Sperre wird freigegeben.
 * Manuelle und gezielte Läufe gehen nicht über diesen Koordinator und verschieben keine Zeitpunkte. */
export async function fuehreAutomatischenLaufAus({
  wege,
  signal,
  jetzt = Date.now,
}: {
  wege: Wegauftraege;
  signal: AbortSignal;
  jetzt?: () => number;
}): Promise<AutomatischerLauf> {
  if (signal.aborted) return { art: 'abgebrochen' };
  if (!faelligeWege(wege, jetzt()).length) return { art: 'nichtFaellig' };
  let beginn;
  try {
    beginn = await rufeBefehl('app_vorgang_beginnen', { bereich: 'voll_lauf' });
  } catch (fehler) {
    return { art: 'koordinationsfehler', meldung: String(fehler) };
  }
  if (beginn.art === 'belegt') return { art: 'belegt' };
  if (beginn.art !== 'erworben') {
    return { art: 'koordinationsfehler', meldung: 'Unerwartete Antwort der Voll-Lauf-Sperre.' };
  }
  try {
    return await fuehreFaelligeWegeAus(wege, signal, jetzt);
  } finally {
    await gibVollLaufFrei(beginn.token);
  }
}
