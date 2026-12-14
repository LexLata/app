// gesetzeAuswahl.ts
// Löst die Auswahl eines Aufrufs einmalig auf: breite Normgeberauswahl oder verbindliche Gesetzesliste.
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { gesetzesreferenzSchluessel } from '@/lib/domain/gesetz/gesetzesreferenz';
import type { Gesetzesreferenz } from '@/lib/domain/gesetz/gesetzTypes';
import { IMPORTINDEX_KATEGORIEN, type ImportindexKategorie } from '@/lib/domain/gesetz/normgeber';
import { GesetzeAufrufFehler, type GesetzeAuswahl } from './gesetzeArgumente';
import { leseGrundbestand } from '@/lib/import/entwicklerlauf/entwicklerlauf.index';

export const GRUNDBESTAND_LISTE = 'docs/doku/testdaten/grundbestand.xml';

export type AufgeloesteAuswahl =
  /** Der gesamte maßgebliche Bestand dieser Normgeber in zentraler Normgeberreihenfolge. */
  | { art: 'breit'; normgeber: ImportindexKategorie[] }
  /** Verbindlich gewählte Gesetze in Aufruf- bzw. Listenreihenfolge, ohne Dubletten. */
  | {
      art: 'explizit';
      referenzen: Gesetzesreferenz[];
      /** Gelesene Liste (absoluter Pfad, SHA-256 des Inhalts) bei `grundbestand` und `--liste`. */
      liste?: { pfad: string; sha256: string };
    };

/**
 * Liest Listen (relativ zum Projektverzeichnis) bei jedem Aufruf neu. Wirft
 * `GesetzeAufrufFehler` bei unlesbarer, ungültiger oder leerer Liste.
 */
export function loeseAuswahlAuf(auswahl: GesetzeAuswahl, repository: string): AufgeloesteAuswahl {
  switch (auswahl.art) {
    case 'alle':
      return { art: 'breit', normgeber: [...IMPORTINDEX_KATEGORIEN] };
    case 'normgeber':
      return { art: 'breit', normgeber: [auswahl.normgeber] };
    case 'gesetze':
      return { art: 'explizit', referenzen: eindeutig(auswahl.referenzen) };
    case 'grundbestand':
      return liesListe(resolve(repository, GRUNDBESTAND_LISTE));
    case 'liste':
      return liesListe(resolve(repository, auswahl.pfad));
  }
}

function liesListe(pfad: string): AufgeloesteAuswahl {
  let text: string;
  try {
    text = readFileSync(pfad, 'utf8');
  } catch {
    throw new GesetzeAufrufFehler(`Gesetzesliste nicht lesbar: ${pfad}`);
  }
  let gesetze;
  try {
    gesetze = leseGrundbestand(text).gesetze;
  } catch (fehler) {
    throw new GesetzeAufrufFehler(
      `Gesetzesliste ${pfad}: ${fehler instanceof Error ? fehler.message : String(fehler)}`,
    );
  }
  const referenzen = IMPORTINDEX_KATEGORIEN.flatMap((normgeber) =>
    (gesetze[normgeber] ?? []).map((kurztitel) => ({ normgeber, kurztitel })),
  );
  if (!referenzen.length) throw new GesetzeAufrufFehler(`Gesetzesliste ist leer: ${pfad}`);
  const sha256 = createHash('sha256').update(text).digest('hex');
  return { art: 'explizit', referenzen: eindeutig(referenzen), liste: { pfad, sha256 } };
}

function eindeutig(referenzen: Gesetzesreferenz[]): Gesetzesreferenz[] {
  const schluessel = new Set(referenzen.map(gesetzesreferenzSchluessel));
  if (schluessel.size !== referenzen.length)
    throw new GesetzeAufrufFehler('Auswahl enthält ein Gesetz mehrfach.');
  return referenzen;
}
