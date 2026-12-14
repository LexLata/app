// importindexSerialisierung.ts
// Schreibt Importindex-XML (Format siehe IndexXML_Vorlage.xml). Der Bestand
// besitzt das Dateiformat; die normgeberspezifische Erstellung
// (importindex-erstellung) liefert nur die Einträge.

import { NORMGEBER_DE_BUND, NORMGEBER_DE_BW, NORMGEBER_EU } from '@/lib/domain/gesetz/normgeber';
import type { ImportindexKategorie } from './importindexVertrag.types';
import { isoZeitstempel } from '@/lib/utils/xmlVerarbeitung';
import { escapeXML, optionaleXmlAttribut } from '@/lib/utils/xmlVerarbeitung';

type DuplikatArt = 'eg' | 'unaufgeloest';

export interface ImportindexEintrag {
  typ?: string;
  kurztitel: string;
  langtitel: string;
  abrufkennung: string;
  /** Kurztitel des verworfenen bzw. (bei `unaufgeloest`) des ersten
   *  Eintrags mit identischem `abrufkennung`, falls dieser Eintrag ein Duplikat
   *  ist (gleiches Gesetz, unterschiedlicher Kurztitel). */
  duplikatVon?: string;
  /** Welche Regel das Duplikat erkannt hat – bestimmt das Attribut beim
   *  Serialisieren (`duplikatArt` / `duplikatVon`). */
  duplikatArt?: DuplikatArt;
  /** Klassifizierung "unrunder" Kurztitel, die schlecht auffindbar sind
   *  (siehe `klassifiziereKurztitel`) – rein informativ, wird aktuell nicht
   *  ausgewertet, nur im Importindex-XML mitgeführt. */
  kurztitelArt?: KurztitelArt;
  /** Abgetrennter "BW <Zahl>[/<Zahl>]"-Zusatz eines ursprünglich auf dieses
   *  Muster passenden Kurztitels (siehe `trenneBwZusatz`) – `kurztitel`
   *  selbst enthält dann nur noch den Teil davor. `undefined`, wenn kein
   *  Zusatz abgetrennt wurde. */
  kurztitelBwZusatz?: string;
  /** `abrufkennung` eines anderen Eintrags mit identischem (nach Abtrennung von
   *  `kurztitelBwZusatz` gekürztem) Kurztitel, falls der gekürzte Kurztitel
   *  mit einem bereits bestehenden Eintrag kollidiert (siehe
   *  `markiereKurztitelKollisionen`). Nur bei Einträgen mit
   *  `kurztitelBwZusatz` relevant. */
  kurztitelDuplikat?: string;
  /** Ursprünglicher (unkorrigierter) Kurztitel, falls `kurztitelKorrektur`
   *  (Parameter von `sortiereUndMarkiereDuplikate`) diesen Eintrag ersetzt
   *  hat – `kurztitel` selbst enthält dann bereits den korrigierten Wert.
   *  `undefined`, wenn keine Korrektur angewendet wurde. */
  kurztitelOriginal?: string;
  /** Nur für den BW-Abgleichslauf: gesetzt auf 'schlecht', wenn das
   *  Nachladen des "guten" Permalinks (perma?j=..., siehe
   *  bwImportindexKern.parsing.ts: leseGuterPermalink) fehlgeschlagen ist – `abrufkennung`
   *  enthält dann weiterhin den ursprünglichen "schlechten" Permalink
   *  (perma?d=...) als Fallback. Fehlt das Attribut, war die Extraktion
   *  erfolgreich (`abrufkennung` ist dann bereits der gute Permalink). */
  permalinkArt?: 'schlecht';
}

export type KurztitelArt = 'nummeriert';

export function serialisiereImportindex(
  eintraege: ImportindexEintrag[],
  normgeber: ImportindexKategorie,
  abrufbeginn: Date,
  herkunft: 'nutzer' | 'standard' = 'nutzer',
): string {
  const zeit = isoZeitstempel(abrufbeginn);
  const datenquellenname = {
    [NORMGEBER_DE_BUND]: 'Gesetze im Internet',
    [NORMGEBER_DE_BW]: 'Landesrecht BW',
    [NORMGEBER_EU]: 'EUR-Lex',
  }[normgeber];
  const zeilen = eintraege.map((e) => {
    const duplikatAttr =
      e.duplikatVon !== undefined
        ? optionaleXmlAttribut('duplikatArt', e.duplikatArt ?? 'unaufgeloest') +
          optionaleXmlAttribut('duplikatVon', e.duplikatVon)
        : '';
    const kurztitelArtAttr = optionaleXmlAttribut('kurztitelArt', e.kurztitelArt);
    const bwZusatzAttr = optionaleXmlAttribut('bwZusatz', e.kurztitelBwZusatz);
    const kurztitelDuplikatAttr = optionaleXmlAttribut('kurztitelDuplikat', e.kurztitelDuplikat);
    const kurztitelOriginalAttr = optionaleXmlAttribut('kurztitelOriginal', e.kurztitelOriginal);
    const permalinkArtAttr = optionaleXmlAttribut('permalinkArt', e.permalinkArt);
    return (
      `        <gesetz${optionaleXmlAttribut('typ', e.typ)}${duplikatAttr}${kurztitelArtAttr}${permalinkArtAttr}>\n` +
      `            <langtitel>${escapeXML(e.langtitel)}</langtitel>\n` +
      `            <kurztitel${bwZusatzAttr}${kurztitelDuplikatAttr}${kurztitelOriginalAttr}>${escapeXML(e.kurztitel)}</kurztitel>\n` +
      `            <abrufkennung>${escapeXML(e.abrufkennung)}</abrufkennung>\n` +
      `        </gesetz>`
    );
  });

  return (
    `<?xml version="1.0" encoding="UTF-8"?>\n` +
    `<importindex version="1">\n` +
    `    <infos>\n` +
    `        <quellabrufzeit>${zeit}</quellabrufzeit>\n` +
    `        <letzteNeuerung herkunft="${herkunft}">${zeit}</letzteNeuerung>\n` +
    `        <normgeber>${escapeXML(normgeber)}</normgeber>\n` +
    `        <datenquelle name="${escapeXML(datenquellenname)}"/>\n` +
    `    </infos>\n` +
    `    <inhalt>\n` +
    zeilen.join('\n') +
    `\n    </inhalt>\n` +
    `</importindex>\n`
  );
}
