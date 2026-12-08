// aktualisierungsKandidaten.ts
// Ermittelt aktualisierbare Gesetze und den frühesten Verarbeitungszeitpunkt.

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

/** Reine Auswahl: nie geprüfte Gesetze und erreichte Intervallgrenzen sind fällig. */
export function ermittleFaelligeGesetze(
  gesetze: LesbarerSuchverzeichniseintrag[],
  intervallMs: number,
  jetzt: number,
): LesbarerSuchverzeichniseintrag[] {
  return filtereUnterstuetzteNormgeber(gesetze).filter(
    (gesetz) =>
      !gesetz.verarbeitungszeit || gesetz.verarbeitungszeit.getTime() + intervallMs <= jetzt,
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

export function ermittleFruehesteVerarbeitungszeit(
  kandidaten: { verarbeitungszeit?: Date }[],
): Date | null {
  const zeiten = kandidaten
    .map((gesetz) => gesetz.verarbeitungszeit)
    .filter((zeit): zeit is Date => !!zeit);
  return zeiten.length === 0 ? null : new Date(Math.min(...zeiten.map((zeit) => zeit.getTime())));
}
