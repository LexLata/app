// Referenzgrundlage für Entwicklerlauf und Offline-Diagnose.
import type { AktionsMeldungEmpfaenger } from '@/lib/domain/app/aktionsMeldung';
import {
  mitReferenzKontext,
  type ReferenzKontext,
} from '@/lib/import/intern/importabschluss/importabschluss.index';

/** Nutzt die Referenzquellen des Entwicklerlaufs für einen Vorgang.
 * Ein Ressourcenleser erlaubt denselben Abgleich offline ohne App-Daten.
 * Quellenfehler werden nach Ende der Arbeit an den Meldungsempfänger gemeldet.
 */
export function mitEntwicklerlaufReferenzen<T>(
  arbeit: (kontext: ReferenzKontext) => Promise<T>,
  melden: AktionsMeldungEmpfaenger,
  leseRessource?: (pfad: string) => Promise<string>,
): Promise<T> {
  return mitReferenzKontext(arbeit, melden, leseRessource ? { leseRessource } : 'importindizes');
}
