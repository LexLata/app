// Fachliche Startschritte in nativer Reihenfolge; Index = native Schrittnummer.
import { sendeGlobal } from '@/lib/plattform/fensterkommunikation/fensterkommunikation.index';
import { bereiteImportindizesVor } from '@/lib/import/importindex/importindex.index';
import { stelleFehlendenDatenbankindexBereit } from '@/lib/import/gesetzesimport/gesetzesimport.index';
import { leseSuchverzeichnis } from '@/lib/persistenz/gesetz/gesetz.index';
import {
  bereiteSuchverzeichnisVor,
  gleicheTitelBeimStartAb,
  bereinigeGesetzeskurzbefehleNachAbgleich,
  bereinigeAusgewaehlteGesetzeNachAbgleich,
} from '@/lib/gesetz-laden/gesetz-laden.index';
import { pruefeMarkierungenNachQuellenaktualisierung } from '@/lib/markierungen/markierungskonflikte/markierungskonflikte.index';
import type { Plattformart } from '@/lib/plattform/plattformart';

/** Zahl der gemeinsamen Startaufgaben; Rust (src-tauri/src/commands/startaufgaben.rs) zählt
 *  dieselben Schritte. `startaufgaben_fortschritt` erreicht diesen Wert, wenn alle
 *  abgeschlossen sind. */
export const STARTAUFGABEN_ANZAHL = 5;

/** Schrittnummer der Importindexvorbereitung. */
export const IMPORTINDEX_SCHRITT = 0;

export const IMPORTINDEX_FEHLER = 'Die Importindizes konnten nicht abgeglichen werden.';

/** Abschluss ohne vollständige Bestätigung (nutzbarer Teilbestand oder kein Ergebnis). */
interface Startvorbehalt {
  nutzbar: boolean;
  meldung: string;
}

/** Ein Schritt endet erfolgreich (ohne Rückgabe), mit Vorbehalt oder wirft (Fehlschlag). */
type Startschritt = () => Promise<Startvorbehalt | undefined | void>;

/** Gleicht die Importindizes ab; Teil- und Fehlschlag werden als Vorbehalt gemeldet. */
async function gleicheImportindizesAb(): Promise<Startvorbehalt | undefined> {
  const abgleich = await bereiteImportindizesVor();
  if (abgleich.art === 'vollstaendig') return undefined;
  if (abgleich.art === 'fehlgeschlagen') return { nutzbar: false, meldung: IMPORTINDEX_FEHLER };
  return {
    nutzbar: true,
    meldung: `Importindizes teilweise abgeglichen; fehlerhaft: ${abgleich.fehler
      .map((f) => f.kategorie)
      .join(', ')}.`,
  };
}

/** Titelabgleich beim Start für alle installierten Gesetze mit fehlenden Titeln. */
async function gleicheTitelInstallierterGesetzeAb(aktiv: () => boolean) {
  for (const eintrag of (await leseSuchverzeichnis()).eintraege) {
    if (!aktiv()) return;
    if (eintrag.status !== 'in-ordnung' || !eintrag.hatNormenOhneTitel) continue;
    const referenz = { kurztitel: eintrag.kurztitel, normgeber: eintrag.normgeber };
    if (await gleicheTitelBeimStartAb(referenz)) {
      // Die Datei ändert sich ohne XML-Laden. Bereits geladene Bestände wenden
      // ihre Titel über den bestehenden Änderungsweg erneut an.
      await sendeGlobal('gesetze-geaendert', [referenz]);
    }
    await new Promise<void>((resolve) => setTimeout(resolve, 0));
  }
}

/** Schritte je Plattform; beide führen dieselben Schritte aus, nur die Bereinigung gespeicherter
 * Gesetzesreferenzen betrifft je Plattform deren eigene Bedienung. */
export function erstelleStartschritte(
  plattform: Plattformart,
  aktiv: () => boolean,
): readonly Startschritt[] {
  return [
    gleicheImportindizesAb,
    async () => {
      if (!(await bereiteSuchverzeichnisVor()))
        throw new Error('Der Suchverzeichnisabgleich konnte nicht abgeschlossen werden.');
      // Auch ein leerer oder unveränderter Bestand hat nun einen bestätigten
      // Verzeichnisstand; andere Fenster müssen ihre Vorbereitungsanzeige auffrischen.
      if (aktiv()) await sendeGlobal('gesetze-geaendert', []);
      // Fakultativer, nachrangiger Indexabruf: nur angestoßen, kein Wartepunkt für Folgeschritte
      // oder Bedienung; wirft nicht, Fehlschläge bleiben still.
      if (aktiv()) void stelleFehlendenDatenbankindexBereit();
    },
    () => gleicheTitelInstallierterGesetzeAb(aktiv),
    pruefeMarkierungenNachQuellenaktualisierung,
    // Gesetzeskurzbefehle sind Desktop-, Ausgewählte Gesetze Mobile-Bedienung.
    plattform === 'desktop'
      ? bereinigeGesetzeskurzbefehleNachAbgleich
      : bereinigeAusgewaehlteGesetzeNachAbgleich,
  ];
}
