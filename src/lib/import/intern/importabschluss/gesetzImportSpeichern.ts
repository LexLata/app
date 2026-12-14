// Gemeinsamer Schreibabschluss: Titel-Folgefehler bewahrt den bestätigten Gesetzeserfolg.
import type { AktionsMeldungEmpfaenger } from '@/lib/domain/app/aktionsMeldung';
import type { GesetzDarstellung, Gesetzesreferenz } from '@/lib/domain/gesetz/gesetzTypes';
import type { ImportFehler } from '@/lib/import/intern/importvertrag.types';
import { speichereGesetz, GesetzSpeicherFolgefehler } from '@/lib/persistenz/gesetz/gesetz.index';
import { meldePersistenzBefund } from '@/lib/persistenz/kern/kern.index';

export async function speichereImportGesetz(
  gesetz: GesetzDarstellung,
  xml: string,
  meldungEmpfangen?: AktionsMeldungEmpfaenger,
  metadaten?: { erwartetesXML: string; titelabgleich?: false },
): Promise<ImportFehler | null> {
  const uebernehmeReferenz = (referenz: Gesetzesreferenz) => {
    gesetz.kurztitel = referenz.kurztitel;
    gesetz.normgeber = referenz.normgeber;
  };
  try {
    const optionen =
      metadaten === undefined
        ? meldungEmpfangen && { inhaltGeaendert: undefined, meldungEmpfangen }
        : { inhaltGeaendert: false as const, ...metadaten, meldungEmpfangen };
    const referenz = optionen
      ? await speichereGesetz(gesetz, xml, optionen)
      : await speichereGesetz(gesetz, xml);
    uebernehmeReferenz(referenz);
    return null;
  } catch (ursache) {
    if (ursache instanceof GesetzSpeicherFolgefehler) {
      uebernehmeReferenz(ursache.gespeicherteReferenz);
      // Ausdrückliche Empfänger erhalten den Titelbefund schon am Speicherort.
      // Bisherige Hauptfensteraufrufer brauchen den klaren Hinweis zum Gesetzeserfolg.
      if (!meldungEmpfangen) {
        meldePersistenzBefund({
          typ: 'fehler',
          art: 'hinweis',
          anlass: 'synchronisation',
          aenderungsstand: 'teilweise',
          grund: 'titelNichtErgaenzt',
          betroffen: ursache.gespeicherteReferenz.kurztitel,
          detail: ursache.message,
          text: `${ursache.inhaltGeaendert ? 'Das Gesetz wurde gespeichert.' : 'Der Prüfzeitpunkt des Gesetzes wurde aktualisiert.'} Die nichtamtlichen Titel konnten jedoch nicht ergänzt werden: ${ursache.message}`,
        });
      }
      return null;
    }
    const detail = ursache instanceof Error ? ursache.toString() : String(ursache);
    return { grund: 'speichern', meldung: `Gesetz konnte nicht gespeichert werden: ${detail}` };
  }
}
