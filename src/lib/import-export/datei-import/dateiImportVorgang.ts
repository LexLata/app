// dateiImportVorgang.ts
//
// Fensterlokaler, nicht gespeicherter Stand des laufenden Datei-Imports
// (Muster wie bannerStore.ts). Der Import überdauert das Overlay; Overlay und
// Einstiegspunkte (Menü/Kurzbefehl, Ablegen von Dateien) lesen deshalb denselben Stand: das Overlay
// zeigt Fortschritt bzw. Bericht, die Einstiege verhindern einen zweiten Start.

import { rufeBefehl } from '@/lib/plattform/tauri-befehle/tauri-befehle.index';
import type {
  DateiImportFortschritt,
  DateiImportFortschrittEmpfaenger,
  DateiImportErgebnis,
} from '@/lib/import-export/datei-import/dateiImport.types';

export type DateiImportZustand =
  | { art: 'kein' }
  | {
      art: 'laeuft';
      phase: DateiImportFortschritt['phase'];
      erledigt: number;
      gesamt: number;
      aktuelleDatei?: string;
    }
  | { art: 'fertig'; ergebnis: DateiImportErgebnis };

type AktuellerDateiImportZustand =
  | Extract<DateiImportZustand, { art: 'kein' }>
  | (Exclude<DateiImportZustand, { art: 'kein' }> & { vorgang: symbol });

const KEIN = { art: 'kein' } as const;
let zustand: AktuellerDateiImportZustand = KEIN;
const listener = new Set<() => void>();

function setze(neu: AktuellerDateiImportZustand) {
  zustand = neu;
  listener.forEach((fn) => fn());
}

/** Startet den Import der Pfade, sofern kein Import läuft. Liefert false, wenn
 *  bereits einer läuft (dann geschieht nichts). Ein noch nicht verworfenes
 *  Ergebnis wird durch den neuen Import ersetzt. Ein geworfener Fehler endet
 *  als Ergebnis mit dem Fehler `importAbgebrochen`. */
export function starteDateiImport(pfade: string[]): boolean {
  return starteImport(pfade.length, async (fortschritt) => {
    const { importierePfade } = await import('./gesetzDateiImport');
    return importierePfade(pfade, fortschritt);
  });
}

let auswahlLaeuft = false;

/** Öffnet den mobilen Systemdialog, sofern kein Import oder Dialog läuft.
 * Meldet native Fehler; ein Abbruch liefert
 * false. Nach einem Start gibt der Import seine Arbeitsdateien selbst frei. */
export async function waehleUndStarteMobilenDateiImport(beimStart: () => void): Promise<boolean> {
  if (auswahlLaeuft || zustand.art === 'laeuft') return false;
  auswahlLaeuft = true;
  try {
    const auswahl = await rufeBefehl('mobile_importdateien_auswaehlen');
    if (auswahl.status === 'abgebrochen') return false;
    if (auswahl.status === 'fehlgeschlagen') throw new Error(auswahl.fehler);
    const { kennung, dateien } = auswahl;
    let gestartet = false;
    try {
      if (dateien.length === 0) return false;
      const { importiereMobileDateien } = await import('./gesetzDateiImport');
      gestartet = starteImport(dateien.length, async (fortschritt) => {
        let ergebnis: DateiImportErgebnis | undefined;
        try {
          ergebnis = await importiereMobileDateien(kennung, dateien, fortschritt);
          return ergebnis;
        } finally {
          await gibAuswahlFrei(kennung, ergebnis);
        }
      });
      if (gestartet) beimStart();
      return gestartet;
    } finally {
      if (!gestartet) await gibAuswahlFrei(kennung);
    }
  } finally {
    auswahlLaeuft = false;
  }
}

async function gibAuswahlFrei(kennung: string, ergebnis?: DateiImportErgebnis) {
  try {
    await rufeBefehl('mobile_importdateien_freigeben', { kennung });
  } catch (fehler) {
    console.error('Die Arbeitsdateien konnten nicht freigegeben werden:', fehler);
    ergebnis?.fehler.push({
      grund: 'meldung',
      detail: `Die Arbeitsdateien konnten nicht freigegeben werden: ${String(fehler)}`,
    });
  }
}

function starteImport(
  gesamt: number,
  importiere: (fortschritt: DateiImportFortschrittEmpfaenger) => Promise<DateiImportErgebnis>,
): boolean {
  if (zustand.art === 'laeuft') return false;
  const vorgang = Symbol();
  setze({ art: 'laeuft', vorgang, phase: 'lesen', erledigt: 0, gesamt });
  void (async () => {
    let ergebnis: DateiImportErgebnis;
    try {
      ergebnis = await importiere((f) =>
        setze({
          art: 'laeuft',
          vorgang,
          phase: f.phase,
          erledigt: f.erledigt,
          gesamt: f.gesamt,
          aktuelleDatei: f.datei,
        }),
      );
    } catch (fehler) {
      console.error('Datei-Import abgebrochen:', fehler);
      ergebnis = {
        konflikte: [],
        berichtEintraege: [],
        fehler: [
          {
            grund: 'importAbgebrochen',
            detail: fehler instanceof Error ? fehler.message : String(fehler),
          },
        ],
      };
    }
    setze({ art: 'fertig', vorgang, ergebnis });
  })();
  return true;
}

/** Setzt ein fertiges Ergebnis zurück auf `kein`; ein laufender Import bleibt. */
export function verwerfeDateiImportErgebnis() {
  if (zustand.art === 'fertig') setze(KEIN);
}

/** Zustand des fensterweiten Datei-Imports. Die Vorgangskennung bleibt bis zum Bericht erhalten. */
export function leseDateiImportZustand(): AktuellerDateiImportZustand {
  return zustand;
}

/** Meldet jede Zustandsänderung (z. B. für die Reaktion auf das Importende). */
export function abonniereDateiImportZustand(fn: () => void): () => void {
  listener.add(fn);
  return () => listener.delete(fn);
}

/** Reiner Erfolg: keine Konflikte, keine Fehler, nur neue Einträge ohne Meldungen. */
export function istReinerImportErfolg(ergebnis: DateiImportErgebnis): boolean {
  const { berichtEintraege, konflikte, fehler } = ergebnis;
  return (
    konflikte.length === 0 &&
    fehler.length === 0 &&
    berichtEintraege.every((e) => e.aktion === 'neu' && !e.meldungen?.length)
  );
}

/** Erfolgstext bei reinem Erfolg: Abschlusszeile im Overlay und Banner nach
 *  Abschluss im Hintergrund. */
export function dateiImportErfolgstext(anzahl: number): string {
  return anzahl === 1
    ? '1 Datei erfolgreich importiert.'
    : `${anzahl} Dateien erfolgreich importiert.`;
}
