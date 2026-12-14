// Netz-Double für die Bundes-Importindexerstellung: amtliches TOC und Original-ZIPs.
import { strToU8, zipSync } from 'fflate';

const TOC_URL = 'https://www.gesetze-im-internet.de/gii-toc.xml';

/** Original-ZIP mit genau einer Kopf-Norm (amtabk und langue). */
function bundOriginalZip(kurztitel: string, langtitel: string) {
  const xml = `<?xml version="1.0" encoding="UTF-8" ?><dokumente doknr="BJNR1"><norm doknr="BJNR1"><metadaten><amtabk>${kurztitel}</amtabk><langue>${langtitel}</langue></metadaten></norm></dokumente>`;
  return new Response(zipSync({ 'BJNR1.xml': strToU8(xml) }));
}

interface BundIndexquelle {
  /** Abrufkennung → TOC-Langtitel. */
  titel: Record<string, string>;
  /** Kurztitel im Original je Abrufkennung; ohne Angabe die großgeschriebene Kennung. */
  kurztitel?: (kennung: string) => string;
}

/** Liefert TOC und Originale für gesetze-im-internet.de, sonst HTTP 404. */
export function bundIndexquelle({ titel, kurztitel = (k) => k.toUpperCase() }: BundIndexquelle) {
  return async (url: string | URL | Request) => {
    const adresse = String(url);
    if (adresse === TOC_URL)
      return new Response(
        `<?xml version="1.0" encoding="UTF-8" ?><items>${Object.entries(titel)
          .map(
            ([kennung, t]) =>
              `<item><title>${t}</title><link>http://www.gesetze-im-internet.de/${kennung}/xml.zip</link></item>`,
          )
          .join('')}</items>`,
      );
    const kennung = /^https:\/\/www\.gesetze-im-internet\.de\/([^/]+)\/xml\.zip$/u.exec(
      adresse,
    )?.[1];
    const langtitel = kennung === undefined ? undefined : titel[kennung];
    return kennung === undefined || langtitel === undefined
      ? new Response(null, { status: 404 })
      : bundOriginalZip(kurztitel(kennung), langtitel);
  };
}
