// praefixAuswertung.ts
// Aktion `praefixstrukturen`: Befunde aus vorhandenem GesetzesXML in bestätigten Schreibpaketen.
import { NORMGEBER_DE_BUND, NORMGEBER_DE_BW } from '@/lib/domain/gesetz/normgeber';
import { meldeLaufErgebnis, meldeLaufFortschritt } from '@/lib/import/entwicklerlauf/laufMeldung';
import type { LaufAusgabe, LaufFortschritt } from '@/lib/import/entwicklerlauf/laufMeldung';
import { parseGesetzesXML } from '@/lib/darstellung/darstellung.index';
import { ermittlePraefixstruktur } from '@/lib/domain/importindex/praefixstruktur';
import type { LaufBericht } from '@/lib/import/entwicklerlauf/laufBericht';
import type { EntwicklerlaufAuftrag } from '@/lib/plattform/entwicklerlaufAuftrag';
import { erzeugePraefixlistenSchreiber } from './praefixlistenSchreiber';
import type { PraefixstrukturEintrag } from '@/lib/import/intern/praefixstruktur/praefixstruktur.index';

/** Präfixstruktur eines gelesenen GesetzesXML; Inhaltsfehler und abweichende Referenz als Meldung. */
function ermittleEintrag(
  kurztitel: string,
  xml: string,
  normgeber: Praefixnormgeber,
): { meldung?: string; eintrag?: PraefixstrukturEintrag } {
  const k = kurztitel.toLowerCase();
  let gesetz;
  try {
    gesetz = parseGesetzesXML(xml);
  } catch {
    gesetz = null;
  }
  if (!gesetz || gesetz.kurztitel.toLowerCase() !== k || gesetz.normgeber !== normgeber)
    return { meldung: 'Ungültiger XML-Inhalt oder abweichende Gesetzesreferenz' };
  return { eintrag: { kurztitel, ...ermittlePraefixstruktur(gesetz) } };
}

type Praefixnormgeber = typeof NORMGEBER_DE_BUND | typeof NORMGEBER_DE_BW;

/** Umgebung der Aktion `praefixstrukturen`: Liste lesen/atomar schreiben, zugeordnetes XML lesen. */
export interface PraefixstrukturenUmgebung extends LaufAusgabe {
  /** Inhalt der PräfixstrukturXML oder null, wenn die Datei noch fehlt. */
  leseListe(): Promise<string | null>;
  /** Ersetzt die Liste atomar; wirft bei Fehler. */
  schreibeListe(xml: string): Promise<void>;
  leseGesetzesXML(kurztitel: string): Promise<string>;
  ausgabe(zeile: string): void | Promise<void>;
}

/**
 * Aktion `praefixstrukturen`: ermittelt genau für die von `npm run gesetze` geplanten Gesetze den
 * Befund aus vorhandenem GesetzesXML und ersetzt ihn in der Liste (bestätigte Pakete, atomar).
 * Auswahl, Vorrang vorhandener Befunde und Archivierung liegen bei der Planung. Nicht lesbares
 * GesetzesXML oder ungültiger Inhalt schlägt für dieses Gesetz fehl und schreibt keinen Befund;
 * ein Schreibfehler der Liste verlässt den Lauf.
 */
export async function ermittleGeplantePraefixstrukturen(
  auftrag: Extract<EntwicklerlaufAuftrag, { modus: 'praefixstrukturen' }>,
  umgebung: PraefixstrukturenUmgebung,
  meldeBericht?: (bericht: LaufBericht) => void,
): Promise<LaufBericht> {
  const normgeber = auftrag.normgeber;
  if (normgeber !== NORMGEBER_DE_BUND && normgeber !== NORMGEBER_DE_BW)
    throw new Error(`Präfixstrukturen nur für de-bund und de-bw: ${normgeber}`);
  const schreiber = erzeugePraefixlistenSchreiber(normgeber, await umgebung.leseListe(), (xml) =>
    umgebung.schreibeListe(xml),
  );
  const bericht: LaufBericht = {
    gespeichert: 0,
    gespeicherteGesetze: [],
    teilerfolge: [],
    fehlgeschlagen: [],
  };
  const stand: LaufFortschritt = {
    erfolgreich: 0,
    teilerfolge: 0,
    fehlgeschlagen: 0,
    uebersprungen: 0,
    aktiv: 0,
  };
  const fortschritt = meldeLaufFortschritt(umgebung);
  const paket: PraefixstrukturEintrag[] = [];
  async function speichern() {
    if (!paket.length) return;
    await schreiber.speichern(paket);
    for (const e of paket) {
      bericht.gespeicherteGesetze?.push(e.kurztitel);
      await meldeLaufErgebnis(
        umgebung,
        `${e.kurztitel}: ${e.ermittlungsstatus ?? e.praefixstruktur}`,
      );
    }
    bericht.gespeichert += paket.length;
    stand.erfolgreich += paket.length;
    paket.length = 0;
    fortschritt({ ...stand });
  }
  try {
    for (const { kurztitel } of auftrag.gesetze) {
      let ergebnis: { meldung?: string; eintrag?: PraefixstrukturEintrag };
      try {
        ergebnis = ermittleEintrag(kurztitel, await umgebung.leseGesetzesXML(kurztitel), normgeber);
      } catch (fehler) {
        ergebnis = { meldung: `GesetzesXML nicht lesbar: ${String(fehler)}` };
      }
      if (ergebnis.eintrag) {
        paket.push(ergebnis.eintrag);
        if (paket.length === 200) await speichern();
      } else {
        const meldung = ergebnis.meldung ?? 'Kein Befund';
        bericht.fehlgeschlagen.push({ kurztitel, meldung });
        await meldeLaufErgebnis(umgebung, `${kurztitel}: ausgelassen – ${meldung}`);
        stand.fehlgeschlagen++;
        fortschritt({ ...stand });
      }
    }
    await speichern();
    return bericht;
  } finally {
    meldeBericht?.(bericht);
  }
}
