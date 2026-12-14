// Leitet relative Repository-Pfade und ihre URL-Pfadsegmente aus dem Datenbankvertrag ab.
import type { EuFassung } from '@/lib/domain/gesetz/euFassungsvertrag';
import { hatImportindex, NORMGEBER_EU } from '@/lib/domain/gesetz/normgeber';
import { kurztitelDateiname } from '@/lib/domain/gesetz/gesetzDateinamenKodierung';

export const EU_FASSUNGEN: readonly EuFassung[] = [
  'original',
  'konsolidiert',
  'konsolidiert-mit-erwaegungsgruenden',
];

export function datenbankGesetzespfad(
  normgeber: string,
  kurztitel: string,
  fassung?: EuFassung,
): string {
  if (!hatImportindex(normgeber)) throw new Error(`Unzulässiger Normgeber: ${normgeber}.`);
  const dateiname = kurztitelDateiname(kurztitel);
  if (normgeber === NORMGEBER_EU && fassung && EU_FASSUNGEN.includes(fassung)) {
    return `${NORMGEBER_EU}/${fassung}/${dateiname}`;
  }
  if (normgeber !== NORMGEBER_EU && fassung === undefined) return `${normgeber}/${dateiname}`;
  throw new Error(`Unzulässiges Fassungsangebot für ${normgeber}: ${fassung ?? 'fehlt'}.`);
}

export function datenbankImportindexpfad(normgeber: string): string {
  if (!hatImportindex(normgeber)) throw new Error(`Unzulässiger Normgeber: ${normgeber}.`);
  return `importindizes/${normgeber}.xml`;
}

/** Relative URL aus einem mit den Pfadfunktionen erzeugten Repository-Pfad. */
export function datenbankUrlpfad(pfad: string): string {
  const segmente = pfad.split('/');
  if (
    segmente.some(
      (segment) => !segment || segment === '.' || segment === '..' || segment.includes('\\'),
    )
  ) {
    throw new Error(`Unzulässiger Repository-Pfad: ${pfad}.`);
  }
  return segmente.map(encodeURIComponent).join('/');
}
