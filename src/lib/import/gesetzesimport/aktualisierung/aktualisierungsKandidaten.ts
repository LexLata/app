// aktualisierungsKandidaten.ts
// Ermittelt aktualisierbare Gesetze und den frühesten Quellabrufzeitpunkt.

import { istVorAktualisierungGeschuetzt } from '@/lib/domain/gesetz/gesetzInfos';
import { kurztitelVergleichsform } from '@/lib/domain/gesetz/kurztitelVergleich';
import { hatImportindex, type ImportindexKategorie } from '@/lib/domain/gesetz/normgeber';
import type { LesbarerSuchverzeichniseintrag } from '@/lib/domain/app/oeffnen/oeffnen.index';
import { alleImportindexEintraege } from '@/lib/import/intern/importindexbestand/importindexbestand.index';
import type { AktualisierbareGesetzeErgebnis } from './aktualisierung.types';

function filtereUnterstuetzteNormgeber(
  gesetze: LesbarerSuchverzeichniseintrag[],
): (LesbarerSuchverzeichniseintrag & { normgeber: ImportindexKategorie })[] {
  return gesetze.filter(
    (gesetz): gesetz is LesbarerSuchverzeichniseintrag & { normgeber: ImportindexKategorie } =>
      hatImportindex(gesetz.normgeber),
  );
}

const HOECHSTE_AKTUALITAETSGRENZE_MS = 72 * 60 * 60 * 1000;

/** Aktualitätsgrenze G = min(I/2, 72 h) des Direktwegs zum Direktintervall I. */
export function aktualitaetsgrenzeMs(direktintervallMs: number): number {
  return Math.min(direktintervallMs / 2, HOECHSTE_AKTUALITAETSGRENZE_MS);
}

/** Direktkandidaten eines regulär fälligen Direktlaufs allein nach lokaler Q:
 * ungeschützte unterstützte Gesetze, deren Q mindestens G = min(I/2, 72 h) alt,
 * unbekannt, ungültig oder in der Zukunft ist. Kein Datenbankindex. */
export function ermittleDirektkandidaten(
  gesetze: readonly LesbarerSuchverzeichniseintrag[],
  direktintervallMs: number,
  jetzt: number,
): LesbarerSuchverzeichniseintrag[] {
  const grenze = aktualitaetsgrenzeMs(direktintervallMs);
  return ermittleUngeschuetzteGesetze(gesetze).filter((gesetz) =>
    istQuellabrufFaellig(gesetz, grenze, jetzt),
  );
}

/** Q unbekannt, ungültig, in der Zukunft oder mindestens grenzeMs alt. */
export function istQuellabrufFaellig(
  gesetz: { quellabrufzeit?: Date },
  grenzeMs: number,
  jetzt: number,
): boolean {
  const zeit = gesetz.quellabrufzeit?.getTime();
  if (zeit === undefined || Number.isNaN(zeit) || zeit > jetzt) return true;
  return jetzt - zeit >= grenzeMs;
}

/** Ungeschützte Gesetze mit Importindex-Normgeber, ohne zeitlichen Vorfilter. */
export function ermittleUngeschuetzteGesetze(
  gesetze: readonly LesbarerSuchverzeichniseintrag[],
): LesbarerSuchverzeichniseintrag[] {
  return filtereUnterstuetzteNormgeber([...gesetze]).filter(
    (gesetz) => !istVorAktualisierungGeschuetzt(gesetz),
  );
}

/** Liest jeden benötigten Importindex einmal; ein Lesefehler verwirft die gesamte Auswahl. */
export async function ermittleAktualisierbareGesetze(
  gesetze: LesbarerSuchverzeichniseintrag[],
): Promise<AktualisierbareGesetzeErgebnis> {
  const unterstuetzte = filtereUnterstuetzteNormgeber(gesetze);
  const titelJeNormgeber = new Map<string, Set<string>>();
  try {
    for (const normgeber of new Set(unterstuetzte.map((gesetz) => gesetz.normgeber))) {
      const eintraege = await alleImportindexEintraege(normgeber);
      titelJeNormgeber.set(
        normgeber,
        new Set(eintraege.map((eintrag) => kurztitelVergleichsform(eintrag.kurztitel).trim())),
      );
    }
  } catch {
    return { art: 'importindexNichtLesbar' };
  }
  const kandidaten: LesbarerSuchverzeichniseintrag[] = [];
  const nichtImImportindex: LesbarerSuchverzeichniseintrag[] = [];
  for (const gesetz of unterstuetzte) {
    const ziel = titelJeNormgeber
      .get(gesetz.normgeber)
      ?.has(kurztitelVergleichsform(gesetz.kurztitel).trim())
      ? kandidaten
      : nichtImImportindex;
    ziel.push(gesetz);
  }
  return { art: 'ermittelt', kandidaten, nichtImImportindex };
}

/** Filtert Kandidaten in ihrer vorhandenen Reihenfolge und beschriftet die Sammelaktion. */
export function filtereAktualisierungskandidaten(
  kandidaten: readonly LesbarerSuchverzeichniseintrag[],
  suchtext: string,
) {
  const suchform = kurztitelVergleichsform(suchtext);
  const treffer = kandidaten.filter(
    (gesetz) =>
      kurztitelVergleichsform(gesetz.kurztitel).includes(suchform) ||
      kurztitelVergleichsform(gesetz.langtitel ?? '').includes(suchform),
  );
  const beschriftung =
    suchform === ''
      ? 'Alle aktualisieren'
      : treffer.length === 1
        ? '1 Gesetz aktualisieren'
        : `${treffer.length} Gesetze aktualisieren`;
  return { treffer, beschriftung };
}

/** Frühester Prüfzeitpunkt (Q) der Kandidaten. Ist eine Q unbekannt oder liegt sie in der
 * Zukunft, ist auch der früheste Zeitpunkt unbekannt; kein erfundenes Datum. */
export function ermittleFruehesteQuellabrufzeit(
  kandidaten: { quellabrufzeit?: Date }[],
  jetzt = Date.now(),
): Date | null {
  const zeiten = kandidaten.flatMap((gesetz) => {
    const zeit = gesetz.quellabrufzeit?.getTime();
    return zeit !== undefined && zeit <= jetzt ? [zeit] : [];
  });
  if (zeiten.length === 0 || zeiten.length < kandidaten.length) return null;
  return new Date(Math.min(...zeiten));
}
