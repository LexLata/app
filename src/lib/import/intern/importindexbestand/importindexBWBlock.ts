// Gemeinsame Blockmuster für die Bearbeitung des BW-Importindex.

import { escapeXML } from '@/lib/utils/xmlVerarbeitung';
import type { ImportindexEintrag } from './importindexErstellung';

export function escapeRegExp(text: string): string {
  return text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

/**
 * Baut den Regex-Quelltext eines vollständigen `<gesetz>`-Blocks aus den
 * drei Innenzeilen (langtitel/kurztitel/abrufkennung), die der Aufrufer bereits
 * fertig als Tag-Fragment übergibt (inkl. eigener Attribut-Erfassungsgruppen
 * und Inhalt – exakt oder Wildcard, je nach Anwendungsfall). Zentral, damit
 * die Block-STRUKTUR selbst (Einrückung, Tag-Reihenfolge – siehe
 * baueGesetzBlock/serialisiereImportindex) nur an einer Stelle gepflegt wird:
 * findeGesetzBlock (exakter Abgleich, unten) und GESETZ_BLOCK_MUSTER
 * (Wildcard-Suche für die Neusortierung)
 * kannten sie vorher unabhängig voneinander – bei einer künftigen
 * Format-Änderung hätte das leicht auseinanderlaufen können.
 */
export function blockMusterQuelltext(
  langtitelZeile: string,
  kurztitelZeile: string,
  abrufkennungZeile: string,
): string {
  return (
    `<gesetz([^>]*)>\\n` +
    `            ${langtitelZeile}\\n` +
    `            ${kurztitelZeile}\\n` +
    `            ${abrufkennungZeile}\\n` +
    `        </gesetz>`
  );
}

/** Findet den `<gesetz>`-Block eines Eintrags im rohen XML-Text anhand von
 *  Kurz- UND Langtitel UND Abrufkennung gemeinsam (macht die Suche auch bei den
 *  BW-typischen Mehrfach-Abrufkennungen eindeutig, siehe importindexErstellung.ts). Gibt
 *  bei mehrdeutigem oder fehlendem Treffer `null` zurück – Aufrufer
 *  überspringen den Eintrag dann sicherheitshalber, statt zu raten.
 *  Gemeinsam für wendeErsetzungenAn und markiereMoeglicherweiseEntfernt. */
export function findeGesetzBlock(
  xml: string,
  eintrag: ImportindexEintrag,
): RegExpMatchArray | null {
  const muster = new RegExp(
    blockMusterQuelltext(
      `<langtitel([^>]*)>${escapeRegExp(escapeXML(eintrag.langtitel))}</langtitel>`,
      `<kurztitel([^>]*)>${escapeRegExp(escapeXML(eintrag.kurztitel))}</kurztitel>`,
      `<abrufkennung>${escapeRegExp(escapeXML(eintrag.abrufkennung))}</abrufkennung>`,
    ),
    'g',
  );
  const treffer = Array.from(xml.matchAll(muster));
  return treffer.length === 1 ? treffer[0]! : null;
}
