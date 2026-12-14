// Bindet Publikationsstatus und bestätigte Abrufzeiten an den Commit mit dem Laufbericht.
import {
  datenbankGesetzespfad,
  datenbankImportindexpfad,
  type Datenbankindex,
} from '@/lib/import/intern/datenbankvertrag/datenbankvertrag.index';
import { angebote, zeitangaben } from './publikationsangebote';
import type { bereiteCloudPublikationssatzVor } from './publikationssatz';

export type GitPublikationssatz = Awaited<
  ReturnType<typeof bereiteCloudPublikationssatzVor>
>['gitPublikation'];

export function gitLaufbericht(
  satz: GitPublikationssatz,
  basiscommit: string,
  rueckstellung?: 'basis-veraltet' | 'git-publikation' | 'publikationssatz',
  index?: Datenbankindex,
) {
  const { laufbericht } = satz;
  const veroeffentlicht = satz.normal && !rueckstellung;
  const pruefbranchVorgesehen = satz.pruefung && !rueckstellung;
  const alt = rueckstellung && index ? angebote(index) : undefined;
  return (
    JSON.stringify(
      {
        ...laufbericht,
        publikation: {
          ...laufbericht.publikation,
          basiscommit,
          status: veroeffentlicht ? 'in-diesem-commit' : 'nur-bericht',
          pruefstatus: pruefbranchVorgesehen ? 'pruefbranch-vorgesehen' : 'kein-pruefbranch',
          ...(rueckstellung && { rueckstellung }),
        },
        ergebnisse: laufbericht.ergebnisse.map((ergebnis) => {
          if (!rueckstellung) {
            return ergebnis.publikation === 'staged'
              ? { ...ergebnis, publikation: 'in-diesem-commit' }
              : ergebnis;
          }
          if (ergebnis.publikation === 'nicht-vorgesehen') return ergebnis;
          const { normgeber, kurztitel, fassung } = ergebnis;
          const pfad =
            kurztitel === undefined
              ? datenbankImportindexpfad(normgeber)
              : datenbankGesetzespfad(normgeber, kurztitel, fassung);
          return {
            ...ergebnis,
            publikation: 'blockiert',
            letztesBestaetigtesQ: zeitangaben(alt?.get(pfad))?.quellabrufzeit ?? null,
          };
        }),
      },
      null,
      2,
    ) + '\n'
  );
}
