// Gemeinsame Referenzlogik für den Entwicklerlauf und die Offline-Verweisdiagnose.
import type { AktionsMeldungEmpfaenger } from '@/lib/domain/app/aktionsMeldung';
import {
  mitReferenzKontext,
  type ReferenzKontext,
} from '@/lib/import/intern/importabschluss/importabschluss.index';

export function mitEntwicklerlaufReferenzen<T>(
  arbeit: (kontext: ReferenzKontext) => Promise<T>,
  melden: AktionsMeldungEmpfaenger,
  leseRessource?: (pfad: string) => Promise<string>,
): Promise<T> {
  return mitReferenzKontext(arbeit, melden, leseRessource);
}
