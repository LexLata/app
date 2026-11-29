// Ändert Markierungsbestände unter Quellsperren und serialisiert sie in Dokumentreihenfolge.
import { GESETZE_ORDNER, NICHTAMTLICHE_TITEL_ORDNER } from '@/lib/persistenz/kern/kern.index';
import { MARKIERUNGEN_SUFFIX, NICHTAMTLICHE_TITEL_SUFFIX } from '@/lib/persistenz/kern/kern.index';

import type { AktionsMeldungEmpfaenger } from '@/lib/domain/app/aktionsMeldung';
import type { GesetzDarstellung, Gesetzesreferenz } from '@/lib/domain/gesetz/gesetzTypes';
import type { MarkierungsEintrag } from '@/lib/markierungen/intern/markierungstypen/markierungstypen.index';
import { gesetzesreferenzSchluessel } from '@/lib/domain/gesetz/gesetzesreferenz';
import { ladeGesetzquelleUnterSperre } from '@/lib/persistenz/gesetz/gesetz.index';
import { identitaetsSchluessel } from '@/lib/markierungen/intern/markierungskonfliktpruefung/markierungskonfliktpruefung.index';
import {
  appDatenExistiert,
  appDatenLoeschen,
  ermittleGesetzDateipfad,
  mitGesetzDateiSperren,
  sicherstelleOrdner,
} from '@/lib/persistenz/kern/kern.index';
import { schreibeMarkierungsXML } from './markierungSpeicher.schreiben';
import { baueXML } from '@/lib/markierungen/intern/markierungs-xml/markierungs-xml.index';
import {
  eintraegeSindGleich,
  uebernehmeZeitstempel,
} from '@/lib/markierungen/intern/markierungs-xml/markierungs-xml.index';
import type { EintragsAenderung, MarkierungsSchreibErgebnis } from './markierungSpeicher';
import {
  ermittleMarkierungsDateipfad,
  MARKIERUNGEN_ORDNER,
  mitMarkierungsQuelle,
} from './markierungSpeicher';
import { ladeEintraegeFuerPruefung, ladeEintraegeUnterSperre } from './markierungSpeicher.lesen';

/** Lädt unter Dateisperre, speichert Änderungen sortiert und stößt einmal die
 * Prüfung aller eigenen Markierungen an. Diese Prüfung wird nicht abgewartet.
 * zielGeschrieben bestätigt synchron nur das eigene Zieldateischreiben vor Folgeereignissen. */
export async function aendereEintraege<T>(
  gesetz: Gesetzesreferenz,
  bearbeiten: (bisherige: readonly MarkierungsEintrag[]) => EintragsAenderung<T>,
  meldungEmpfangen?: AktionsMeldungEmpfaenger,
  zielGeschrieben?: () => void,
): Promise<T> {
  return mitMarkierungsQuelle(
    gesetz,
    async (token, vorgang, geaendert) => {
      const bisherige = await ladeEintraegeUnterSperre(
        gesetz,
        token,
        vorgang,
        geaendert,
        meldungEmpfangen,
      );
      const aenderung = bearbeiten(bisherige);
      if (
        aenderung.art === 'geaendert' &&
        !eintraegeSindGleich(gesetz, aenderung.eintraege, bisherige)
      ) {
        await sicherstelleOrdner(MARKIERUNGEN_ORDNER);
        await schreibeEintraege(gesetz, [...aenderung.eintraege], token, vorgang);
        zielGeschrieben?.();
        geaendert();
      }
      return aenderung.ergebnis;
    },
    undefined,
    false,
    meldungEmpfangen,
  );
}

/** Gemeinsamer Bulkpfad für fachliche Verknüpfungsaktionen eines Ausgangsgesetzes.
 * Vorablesen ermittelt ausschließlich die Quellenmenge; Berechnung und Schreiben
 * verwenden den frisch gelesenen Bestand unter allen Quellsperren. */
export async function aendereEintraegeMitGesetzquellen<T>(
  gesetz: Gesetzesreferenz,
  ermittleQuellen: (eintraege: readonly MarkierungsEintrag[]) => readonly Gesetzesreferenz[],
  bearbeiten: (
    eintraege: readonly MarkierungsEintrag[],
    quellen: ReadonlyMap<string, GesetzDarstellung | null>,
  ) => EintragsAenderung<T>,
  meldungEmpfangen?: AktionsMeldungEmpfaenger,
): Promise<MarkierungsSchreibErgebnis<T>> {
  return mitGesperrtenGesetzquellen(
    gesetz,
    ermittleQuellen,
    false,
    async (frisch, quellen, schreiben) => {
      const aenderung = bearbeiten(
        frisch,
        new Map([...quellen].map(([schluessel, q]) => [schluessel, q.gesetz])),
      );
      if (
        aenderung.art === 'unveraendert' ||
        eintraegeSindGleich(gesetz, aenderung.eintraege, frisch)
      )
        return { status: 'unveraendert', ergebnis: aenderung.ergebnis };
      const jetzt = new Date();
      const eintraege = aenderung.eintraege.map((neu, index) => {
        const vorher = frisch[index];
        if (!vorher) throw new Error('Die Bearbeitung muss die Eintragsreihenfolge erhalten.');
        return uebernehmeZeitstempel(gesetz, vorher, neu, jetzt);
      });
      await schreiben(eintraege);
      return { status: 'geaendert', ergebnis: aenderung.ergebnis };
    },
    meldungEmpfangen,
  );
}

/** Unter Sperre gelesene Gesetzquelle; `gesetz` null = bestätigt nicht vorhanden. */
export interface GesperrteGesetzquelle {
  gesetz: GesetzDarstellung | null;
  /** Nichtamtliche Titeldatei vorhanden (bestätigt, kein Lesefehler). */
  nichtamtlicheTitelVorhanden: boolean;
}

/** Ergebnis der fachlichen Löschentscheidung unter allen Quellsperren. */
export interface Loeschentscheidung<T> {
  /** Identitätsschlüssel der zu löschenden Markierungen; leer = nichts löschen. */
  loeschen: ReadonlySet<string>;
  ergebnis: T;
}

/** Geschützte Löschung von Markierungen eines Ausgangsgesetzes: Markierungsbestand,
 * alle von `ermittleQuellen` genannten Gesetze und deren nichtamtliche Titeldateien
 * bleiben von der Entscheidung bis zum Schreiben gesperrt. Die fachliche
 * Voraussetzung prüft `entscheide` auf dem frisch gelesenen Bestand. Verbleibende
 * Markierungen behalten Inhalt, Zeitstempel und Reihenfolge; Zuordnung über die
 * Markierungsidentität, nie über die Eintragsposition. Quellenfehler verhindern
 * die Löschung (`fehlgeschlagen`); die nachfolgende Konfliktprüfung wird abgewartet. */
export async function loescheEintraegeMitKonfliktquellen<T>(
  gesetz: Gesetzesreferenz,
  ermittleQuellen: (eintraege: readonly MarkierungsEintrag[]) => readonly Gesetzesreferenz[],
  entscheide: (
    eintraege: readonly MarkierungsEintrag[],
    quellen: ReadonlyMap<string, GesperrteGesetzquelle>,
  ) => Loeschentscheidung<T>,
  meldungEmpfangen?: AktionsMeldungEmpfaenger,
): Promise<MarkierungsSchreibErgebnis<T>> {
  return mitGesperrtenGesetzquellen(
    gesetz,
    ermittleQuellen,
    true,
    async (frisch, quellen, schreiben) => {
      const { loeschen, ergebnis } = entscheide(frisch, quellen);
      const verbleibende = frisch.filter((e) => !loeschen.has(identitaetsSchluessel(e)));
      if (verbleibende.length === frisch.length) return { status: 'unveraendert', ergebnis };
      const einzeln = loeschen.size === 1 ? [...loeschen][0] : undefined;
      await schreiben(verbleibende, einzeln);
      return { status: 'geaendert', ergebnis };
    },
    meldungEmpfangen,
  );
}

type GesperrterLauf<T> = (
  frisch: readonly MarkierungsEintrag[],
  quellen: ReadonlyMap<string, GesperrteGesetzquelle>,
  schreiben: (eintraege: readonly MarkierungsEintrag[], schluessel?: string) => Promise<void>,
) => Promise<{ status: 'geaendert' | 'unveraendert'; ergebnis: T }>;

/** Gemeinsame Quellsperren: Markierungsdatei, Gesetzquellen und bei Bedarf deren
 * Titeldateien. Ändert sich die benötigte Quellenmenge zwischen Vorablesen und
 * Sperre, wird höchstens dreimal neu begonnen. */
async function mitGesperrtenGesetzquellen<T>(
  gesetz: Gesetzesreferenz,
  ermittleQuellen: (eintraege: readonly MarkierungsEintrag[]) => readonly Gesetzesreferenz[],
  mitTitelquellen: boolean,
  lauf: GesperrterLauf<T>,
  meldungEmpfangen?: AktionsMeldungEmpfaenger,
): Promise<MarkierungsSchreibErgebnis<T>> {
  let gespeichert: { status: 'geaendert' | 'unveraendert'; ergebnis: T } | undefined;
  const quellenmenge = (eintraege: readonly MarkierungsEintrag[]) =>
    new Map(ermittleQuellen(eintraege).map((ref) => [gesetzesreferenzSchluessel(ref), ref]));
  try {
    for (let versuch = 0; versuch < 3; versuch += 1) {
      const vorbereitet = quellenmenge(await ladeEintraegeFuerPruefung(gesetz, meldungEmpfangen));
      let wiederholen = false;
      let tokens: ReadonlyMap<string, string>;
      const gehaltene = async (ref: Gesetzesreferenz, ordner: string, suffix: string) => {
        const pfad = await ermittleGesetzDateipfad(ref, ordner, suffix);
        const token = tokens.get(pfad);
        if (!token) throw new Error('Die benötigte Gesetzquelle ist nicht gesperrt.');
        return { pfad, token };
      };
      const ausfuehren = async (
        token: string,
        vorgang?: string,
        geaendert?: (schluessel?: string) => void,
      ) => {
        const frisch = await ladeEintraegeFuerPruefung(gesetz, meldungEmpfangen);
        const benoetigt = quellenmenge(frisch);
        if (
          JSON.stringify([...benoetigt.keys()].sort()) !==
          JSON.stringify([...vorbereitet.keys()].sort())
        ) {
          wiederholen = true;
          return;
        }
        const quellen = new Map<string, GesperrteGesetzquelle>();
        for (const [schluessel, ref] of benoetigt) {
          quellen.set(
            schluessel,
            await ladeGesetzquelleUnterSperre(
              ref,
              await gehaltene(ref, GESETZE_ORDNER, '.xml'),
              mitTitelquellen
                ? await gehaltene(ref, NICHTAMTLICHE_TITEL_ORDNER, NICHTAMTLICHE_TITEL_SUFFIX)
                : undefined,
              meldungEmpfangen,
            ),
          );
        }
        gespeichert = await lauf(frisch, quellen, async (eintraege, schluessel) => {
          if (!geaendert) throw new Error('Ein Leseauftrag darf keine Markierungen ändern.');
          await sicherstelleOrdner(MARKIERUNGEN_ORDNER);
          await schreibeEintraege(gesetz, [...eintraege], token, vorgang);
          geaendert(schluessel);
        });
      };
      const sperren = (ausfuehrenMitToken: (token: string) => Promise<void>) =>
        mitGesetzDateiSperren(
          [
            {
              gesetz,
              ordner: MARKIERUNGEN_ORDNER,
              suffix: MARKIERUNGEN_SUFFIX,
            },
            ...[...vorbereitet.values()].flatMap((ref) => [
              { gesetz: ref, ordner: GESETZE_ORDNER, suffix: '.xml' },
              ...(mitTitelquellen
                ? [
                    {
                      gesetz: ref,
                      ordner: NICHTAMTLICHE_TITEL_ORDNER,
                      suffix: NICHTAMTLICHE_TITEL_SUFFIX,
                    },
                  ]
                : []),
            ]),
          ],
          async (gehalten) => {
            tokens = gehalten;
            const pfad = await ermittleMarkierungsDateipfad(gesetz);
            const token = gehalten.get(pfad);
            if (!token) throw new Error('Die benötigte Markierungsdatei ist nicht gesperrt.');
            return ausfuehrenMitToken(token);
          },
          meldungEmpfangen,
        );
      await mitMarkierungsQuelle(gesetz, ausfuehren, sperren, true, meldungEmpfangen);
      if (!wiederholen && gespeichert) return gespeichert;
    }
    throw new Error(
      'Die benötigten Quellen haben sich wiederholt verändert. Bitte erneut versuchen.',
    );
  } catch (fehler) {
    return gespeichert
      ? { ...gespeichert, nachgelagerterFehler: fehler }
      : { status: 'fehlgeschlagen', fehler };
  }
}

/** Bewahrt geprüftes Import-XML bis auf die eigene Wurzelversion.
 * zielGeschrieben bestätigt synchron das eigene
 * Zieldateischreiben vor Quellabschluss und Folgeereignissen, niemals eine Sicherung. */
export async function ersetzeMarkierungsXML(
  gesetz: Gesetzesreferenz,
  inhalt: string,
  meldungEmpfangen?: AktionsMeldungEmpfaenger,
  zielGeschrieben?: () => void,
): Promise<void> {
  return mitMarkierungsQuelle(
    gesetz,
    async (token, vorgang, geaendert) => {
      await sicherstelleOrdner(MARKIERUNGEN_ORDNER);
      await schreibeMarkierungsXML(
        await ermittleMarkierungsDateipfad(gesetz),
        inhalt,
        token,
        vorgang,
      );
      zielGeschrieben?.();
      geaendert();
    },
    undefined,
    false,
    meldungEmpfangen,
  );
}

/** Geschützte Löschung des ganzen Markierungsdatensatzes eines fehlenden Gesetzes:
 * Markierungsdatei und Gesetzdatei bleiben von der Existenzprüfung bis zum Löschen
 * gesperrt, sodass ein Wiederimport dazwischen ausgeschlossen ist. Die
 * Markierungsdatei wird nicht gelesen. Nur bestätigtes Nichtvorhandensein erlaubt
 * die Löschung; Prüffehler ergeben `fehlgeschlagen`. Die nachfolgende
 * Konfliktprüfung wird abgewartet (Fehler als `nachgelagerterFehler`). */
export async function loescheMarkierungsDateiOhneGesetz(
  gesetz: Gesetzesreferenz,
  meldungEmpfangen?: AktionsMeldungEmpfaenger,
): Promise<MarkierungsSchreibErgebnis<'geloescht' | 'gesetzVorhanden'>> {
  let ergebnis: 'geloescht' | 'gesetzVorhanden' | undefined;
  try {
    await mitMarkierungsQuelle(
      gesetz,
      async (token, vorgang, geaendert) => {
        const markierungsPfad = await ermittleMarkierungsDateipfad(gesetz);
        if (
          await appDatenExistiert(await ermittleGesetzDateipfad(gesetz, GESETZE_ORDNER, '.xml'))
        ) {
          ergebnis = 'gesetzVorhanden';
          return;
        }
        await appDatenLoeschen(markierungsPfad, token, vorgang);
        ergebnis = 'geloescht';
        geaendert();
      },
      (ausfuehren) =>
        mitGesetzDateiSperren(
          [
            { gesetz, ordner: MARKIERUNGEN_ORDNER, suffix: MARKIERUNGEN_SUFFIX },
            { gesetz, ordner: GESETZE_ORDNER, suffix: '.xml' },
          ],
          async (gehalten) => {
            const token = gehalten.get(await ermittleMarkierungsDateipfad(gesetz));
            if (!token) throw new Error('Die benötigte Markierungsdatei ist nicht gesperrt.');
            return ausfuehren(token);
          },
          meldungEmpfangen,
        ),
      true,
      meldungEmpfangen,
    );
  } catch (fehler) {
    return ergebnis === 'geloescht'
      ? { status: 'geaendert', ergebnis, nachgelagerterFehler: fehler }
      : { status: 'fehlgeschlagen', fehler };
  }
  if (!ergebnis)
    return { status: 'fehlgeschlagen', fehler: new Error('Die Löschung wurde nicht ausgeführt.') };
  return ergebnis === 'geloescht'
    ? { status: 'geaendert', ergebnis }
    : { status: 'unveraendert', ergebnis };
}

/** Schreibt `eintraege` vollständig (sortiert nach bezeichnung, praefix und
 *  Position) in die Datei – gemeinsame Schreiblogik für alle
 *  schreibenden Funktionen dieser Datei. Exportiert für
 *  markierungSpeicher.undo.ts (wiederherstellenEintrag dort). */
export async function schreibeEintraege(
  gesetz: Gesetzesreferenz,
  eintraege: MarkierungsEintrag[],
  token?: string,
  vorgang?: string,
): Promise<void> {
  await schreibeMarkierungsXML(
    await ermittleMarkierungsDateipfad(gesetz),
    baueXML(gesetz, eintraege),
    token,
    vorgang,
  );
}
