// Datenbankweg der manuellen Sammelaktualisierung je Gesetz anhand eines Indexsnapshots.
import type { AktionsMeldungEmpfaenger } from '@/lib/domain/app/aktionsMeldung';
import {
  fassungsblockadeHinweis,
  type EuFassungsblockade,
} from '@/lib/domain/gesetz/euFassungswahl';
import { istGleichesGesetz, referenzVon } from '@/lib/domain/gesetz/gesetzesreferenz';
import type { GesetzAktualisierungsBestand } from '@/lib/domain/gesetz/gesetzTypes';
import type { Datenbankindex } from '@/lib/import/intern/datenbankvertrag/datenbankvertrag.index';
import type { EinzelaktualisierungsErgebnis } from './aktualisierung.types';
import { gleicheGesetzMitDatenbankAb, type Abgleichblockade } from './gesetzDatenbankabgleich';

/** Datenbankweg einer Sammelaktualisierung. `direkt` nur, wenn das Gesetz im Snapshot
 * vollständig fehlt (Normgeber und Kurztitel). `aktuell`: Datenbankangebot nicht neuer als der
 * Bestand. Ohne geeignete Fassung oder bei Fassungsblockade ohne Übernahme `keineUebernahme`
 * ohne Direktabruf. Datei- und Speicherfehler bleiben Fehler.
 * `automatisch`: Blockaden nur melden, wenn sie gegenüber dem vorherigen Index neu sind. */
export async function pruefeUeberDatenbank(
  gesetz: GesetzAktualisierungsBestand,
  index: Datenbankindex,
  weiterleitung: AktionsMeldungEmpfaenger | undefined,
  meldungEmpfangen: AktionsMeldungEmpfaenger | undefined,
  signal?: AbortSignal,
  automatisch?: { vorherigerIndex: Datenbankindex | null },
): Promise<EinzelaktualisierungsErgebnis | 'direkt' | 'aktuell'> {
  // Ohne Angebot im Snapshot bleibt der Bestand unangetastet; die Direktprüfung liest ihn selbst.
  if (!index.gesetze.some((eintrag) => istGleichesGesetz(eintrag, gesetz))) return 'direkt';
  const ergebnis = await gleicheGesetzMitDatenbankAb(referenzVon(gesetz), index, {
    signal,
    meldungEmpfangen: weiterleitung,
    ...(automatisch && { vorherigerIndex: automatisch.vorherigerIndex }),
  });
  const melden = (blockade: Abgleichblockade, aktualisiert: boolean) => {
    if (!automatisch || !blockade.bereitsErkennbar)
      meldeFassungsblockade(gesetz, blockade, aktualisiert, meldungEmpfangen);
  };
  switch (ergebnis.art) {
    case 'aktualisiert':
    case 'bestaetigt':
      if (ergebnis.blockade) melden(ergebnis.blockade, ergebnis.art === 'aktualisiert');
      return {
        art: 'erfolg',
        gesetz: ergebnis.gesetz,
        kategorie: ergebnis.art === 'aktualisiert' ? 'aktualisiert' : 'unveraendert',
      };
    case 'nichtErforderlich':
      if (ergebnis.blockade) melden(ergebnis.blockade, false);
      return 'aktuell';
    case 'blockiert':
      melden(ergebnis.blockade, false);
      return { art: 'keineUebernahme' };
    case 'abgebrochen':
      return ergebnis;
    case 'nichtVerfuegbar':
      if (ergebnis.grund === 'fehlt') return { art: 'uebersprungen' };
      if (ergebnis.grund === 'geschuetzt') return { art: 'uebersprungen', geschuetzt: true };
      return { art: 'keineUebernahme' };
    case 'fehler':
      return ergebnis.fehler.grund === 'beschaeftigt'
        ? { art: 'uebersprungen', fehler: ergebnis.fehler }
        : ergebnis;
  }
}

/** Hinweis nach dem tatsächlichen Abschluss; keine Aussage über die Abrufbarkeit bei EUR-Lex. */
function meldeFassungsblockade(
  gesetz: GesetzAktualisierungsBestand,
  blockade: EuFassungsblockade,
  aktualisiert: boolean,
  empfaenger?: AktionsMeldungEmpfaenger,
): void {
  const detail = fassungsblockadeHinweis(blockade, 'datenbank', aktualisiert);
  empfaenger?.({
    typ: 'info',
    art: 'hinweis',
    anlass: 'import',
    aenderungsstand: aktualisiert ? 'vollstaendig' : 'keine',
    betroffen: gesetz.kurztitel,
    detail,
    text: `${gesetz.kurztitel} (${gesetz.normgeber}): ${detail}`,
  });
}
