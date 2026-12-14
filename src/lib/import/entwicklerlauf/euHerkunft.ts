// euHerkunft.ts
// Prüft die Herkunftsangabe einer lokalen EU-Quellgruppe und ihre Zuordnung zur Abrufkennung.
import type { EuHerkunft } from '@/lib/import/intern/eu/eu.index';

function istHerkunft(wert: unknown): wert is EuHerkunft {
  if (!wert || typeof wert !== 'object') return false;
  if (!(
    'basisCelex' in wert &&
    typeof wert.basisCelex === 'string' &&
    !!wert.basisCelex &&
    'celex' in wert &&
    typeof wert.celex === 'string' &&
    !!wert.celex &&
    'fassung' in wert &&
    (wert.fassung === 'original' || wert.fassung === 'konsolidiert') &&
    'ergaenzung' in wert &&
    ['nicht-noetig', 'ergaenzt', 'nicht-verfuegbar', 'fehlgeschlagen'].some(
      (s) => s === wert.ergaenzung,
    ) &&
    (!('datum' in wert) ||
      (typeof wert.datum === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(wert.datum))) &&
    (!('originalBasisCelex' in wert) ||
      wert.originalBasisCelex === null ||
      typeof wert.originalBasisCelex === 'string')
  ))
    return false;
  if (!/^[13]\d{4}[A-Z]\d*(?:\/TXT)?$/.test(wert.basisCelex)) return false;
  if (wert.fassung === 'original') return wert.celex === wert.basisCelex && !('datum' in wert);
  if (!('datum' in wert) || typeof wert.datum !== 'string') return false;
  const datum = new Date(`${wert.datum}T00:00:00Z`);
  return (
    !Number.isNaN(datum.getTime()) &&
    datum.toISOString().slice(0, 10) === wert.datum &&
    wert.celex === `0${wert.basisCelex.slice(1)}-${wert.datum.replaceAll('-', '')}`
  );
}
/** Gültige Herkunftsangabe aus dem gespeicherten Text, sonst `null`. */
export function liesEuHerkunft(text: string | null): EuHerkunft | null {
  try {
    const wert: unknown = text === null ? null : JSON.parse(text);
    return istHerkunft(wert) ? wert : null;
  } catch {
    return null;
  }
}
/** Abrufkennung, der ein gespeichertes Originalarchiv nachweisbar zugeordnet ist (`null`: keiner). */
export function originalZuordnung(herkunft: EuHerkunft): string | null {
  return herkunft.originalBasisCelex === undefined
    ? herkunft.basisCelex
    : herkunft.originalBasisCelex;
}

/**
 * Prüft eine lokale EU-Quellgruppe ohne Archivinhalte zu lesen: gültige Herkunft passend zur
 * Abrufkennung, vorhandenes Basisarchiv, zugeordnetes Original-Basisarchiv und das bei erfolgter
 * Ergänzung zugesagte Originalarchiv. Liefert die Herkunft oder den Grund, warum die Gruppe
 * unvollständig bzw. ungeeignet ist.
 */
export function pruefeEuQuellgruppe(
  herkunftText: string | null,
  abrufkennung: string,
  archive: { konsolidiert: boolean; original: boolean },
): { herkunft: EuHerkunft } | { grund: string } {
  const herkunft = liesEuHerkunft(herkunftText);
  if (!herkunft || herkunft.basisCelex !== abrufkennung)
    return {
      grund:
        herkunftText === null
          ? 'Herkunftsangabe fehlt; unvollständige Quelle.'
          : 'Ungültige Herkunftsangabe.',
    };
  if (!archive[herkunft.fassung]) return { grund: 'Basisarchiv fehlt.' };
  if (herkunft.fassung === 'original' && originalZuordnung(herkunft) !== abrufkennung)
    return { grund: 'Original-Basisarchiv ist keinem passenden Gesetz zugeordnet.' };
  if (herkunft.ergaenzung === 'ergaenzt' && !archive.original)
    return { grund: 'Zugesagtes Originalarchiv fehlt.' };
  return { herkunft };
}
