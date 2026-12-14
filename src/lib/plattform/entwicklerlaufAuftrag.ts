// entwicklerlaufAuftrag.ts
// Auftrag für den Entwicklerlauf, unabhängig von seiner Ausführungsumgebung.
import { hatImportindex, NORMGEBER_DE_BUND, NORMGEBER_DE_BW } from '@/lib/domain/gesetz/normgeber';
import { rufeBefehl } from '@/lib/plattform/tauri-befehle/tauri-befehle.index';
import { DATEIAUFTRAG_MODI, type EntwicklerlaufAuftrag } from './entwicklerlaufAuftrag.types';
export type { EntwicklerlaufAuftrag, LaufAntwort } from './entwicklerlaufAuftrag.types';

import { isTauri } from '@tauri-apps/api/core';
import { istMobilePlattform } from './tauriHelpers';

/** Release und normale Starts haben keinen Auftrag. Ungültige native Antworten
 * werden sichtbar protokolliert und starten keinen Entwicklerlauf. */
export async function holeEntwicklerlaufAuftrag(): Promise<EntwicklerlaufAuftrag | null> {
  if (!isTauri() || (await istMobilePlattform())) return null;
  try {
    const antwort: unknown = await rufeBefehl('entwicklerlauf_auftrag');
    if (antwort === null) return null;
    if (!istObjekt(antwort)) throw new Error('Ungültiger Entwicklerlaufauftrag.');
    return pruefeDateiauftrag(antwort);
  } catch (fehler) {
    console.error('Entwicklerlaufauftrag konnte nicht gelesen werden:', fehler);
    return null;
  }
}

const DATEIAUFTRAG_FELDER = new Set(['modus', 'normgeber', 'kennung', 'gesetze', 'debug']);
const GESETZ_FELDER = new Set(['kurztitel', 'langtitel', 'abrufkennung']);
type Gesetz = { kurztitel: string; langtitel: string; abrufkennung: string };
const istObjekt = (wert: unknown): wert is Record<string, unknown> =>
  typeof wert === 'object' && wert !== null;
const istGesetz = (wert: unknown): wert is Gesetz =>
  istObjekt(wert) &&
  Object.keys(wert).every((feld) => GESETZ_FELDER.has(feld)) &&
  typeof wert.kurztitel === 'string' &&
  !!wert.kurztitel.trim() &&
  typeof wert.langtitel === 'string' &&
  typeof wert.abrufkennung === 'string' &&
  !!wert.abrufkennung.trim();

/** Dateiauftrag: nur bekannte Felder, Aktion, Normgeber, Kennung und nichtleere, eindeutige Gesetze. */
function pruefeDateiauftrag(a: Record<string, unknown>): EntwicklerlaufAuftrag {
  const { modus, normgeber, kennung, gesetze, debug } = a;
  const istModus = (wert: unknown): wert is (typeof DATEIAUFTRAG_MODI)[number] =>
    DATEIAUFTRAG_MODI.some((m) => m === wert);
  if (
    Object.keys(a).some((feld) => !DATEIAUFTRAG_FELDER.has(feld)) ||
    !istModus(modus) ||
    (debug !== undefined && debug !== true) ||
    typeof normgeber !== 'string' ||
    !hatImportindex(normgeber) ||
    (modus === 'praefixstrukturen' && ![NORMGEBER_DE_BUND, NORMGEBER_DE_BW].includes(normgeber)) ||
    typeof kennung !== 'string' ||
    !/^[0-9A-Za-z-]{1,80}$/.test(kennung) ||
    !Array.isArray(gesetze) ||
    gesetze.length === 0 ||
    !gesetze.every(istGesetz) ||
    new Set(gesetze.map((g) => g.kurztitel.toLowerCase())).size !== gesetze.length
  )
    throw new Error('Ungültiger Entwicklerlaufauftrag.');
  return { modus, normgeber, kennung, gesetze, ...(debug && { debug }) };
}
