// tiefenLink.ts
// Vollständige Gesetzesreferenzen in einzeln kodierten Tiefenlink-Segmenten.
import type { Gesetzesreferenz } from '@/lib/domain/gesetz/gesetzTypes';
import { istGueltigerNormgeber } from '@/lib/domain/gesetz/gesetzesreferenz';
import type { Navigationsziel } from './appTypes';

export interface TiefenLinkZiel extends Gesetzesreferenz {
  /** Normbezeichnung, z. B. "398" oder "249 3" für Gliederungsartikel. */
  bezeichnung?: string;
}

/** Öffnen-Links können nicht als Gesetzesreferenz verwendet werden. */
export interface OeffnenLinkZiel {
  type: 'oeffnen';
  suchtext: string;
}
export type OeffentlichesLinkZiel = TiefenLinkZiel | OeffnenLinkZiel;

export function parseTiefenLink(url: string): OeffentlichesLinkZiel | null {
  const normiert = url.trim();
  if (/^lexlata:\/\/oeffnen(?:\/|$)/i.test(normiert)) {
    const segment = normiert.slice('lexlata://oeffnen/'.length);
    if (!segment || /[/?#]/.test(segment)) return null;
    try {
      const suchtext = decodeURIComponent(segment);
      return suchtext.trim() ? { type: 'oeffnen', suchtext } : null;
    } catch {
      return null;
    }
  }
  if (
    !normiert.toLowerCase().startsWith('lexlata://') ||
    /[?#]/.test(normiert) ||
    normiert.slice('lexlata://'.length).startsWith('/')
  )
    return null;
  let teile: string[];
  try {
    teile = normiert.slice('lexlata://'.length).split('/').filter(Boolean).map(decodeURIComponent);
  } catch {
    return null;
  }
  const [geber, kurztitel, ...normTeile] = teile;
  if (!geber || !kurztitel?.trim() || normTeile.length > 2) return null;
  const normgeber = geber.toLowerCase();
  if (!istGueltigerNormgeber(normgeber)) return null;
  return {
    kurztitel,
    normgeber,
    bezeichnung: normTeile.length ? normTeile.join(' ') : undefined,
  };
}

/** Hinweis für gültige Links, deren konkretes Ziel nicht verfügbar ist. */
export const TIEFENLINK_ZIEL_HINWEIS =
  'Das Linkziel konnte nicht geöffnet werden. Prüfen Sie Normgeber, Kurztitel und gegebenenfalls die Normangabe. Links haben das Format lexlata://normgeber/kurztitel[/norm], zum Beispiel lexlata://de-bund/bgb/433.';

/** Öffnungsziel eines gültigen Gesetzes- oder Normlinks: reine Gesetzesreferenz,
 * Normbezeichnung und Kennzeichen für den öffentlichen Hinweis bei fehlendem Ziel. */
export function tiefenlinkNavigationsziel(ziel: TiefenLinkZiel): Navigationsziel {
  return {
    gesetzesreferenz: { kurztitel: ziel.kurztitel, normgeber: ziel.normgeber },
    bezeichnung: ziel.bezeichnung,
    tiefenlink: true,
  };
}

/** Hinweis für ungültige Links mit Beispielen für Gesetzes-/Normlinks und Öffnen-Links. */
export const TIEFENLINK_FORMATHINWEIS =
  'Der Link konnte nicht geöffnet werden. Das gültige Format ist: lexlata://[normgeber]/[gesetz]/[norm], z. B. lexlata://de-bund/bgb/433, oder lexlata://oeffnen/433%20BGB.';
