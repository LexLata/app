// praefixlaufNachladen.ts
// Lädt die benötigte Betriebsart und ihren Tauri-Adapter beim Aufruf.

import type { EntwicklerlaufAuftrag } from '@/lib/plattform/entwicklerlaufAuftrag';
import type { PraefixlaufUmgebung, PraefixlaufBericht } from './praefixlauf.types';

/** Wartet bei schweren Fehlern alle gestarteten Arbeiten ab; bestätigte Schreibungen bleiben erhalten. */
export async function fuehrePraefixlaufAus(
  auftrag: Extract<EntwicklerlaufAuftrag, { modus: 'praefix' }>,
  umgebung: PraefixlaufUmgebung,
  meldeBericht?: (bericht: PraefixlaufBericht) => void,
): Promise<PraefixlaufBericht> {
  const { pruefePraefixstrukturenInWellen } = await import('./praefixlauf');
  return pruefePraefixstrukturenInWellen(auftrag, umgebung, meldeBericht);
}

export async function erzeugeTauriPraefixlaufUmgebung(
  kontext?: import('@/lib/import/intern/importabschluss/importabschluss.index').ReferenzKontext,
): Promise<PraefixlaufUmgebung> {
  const { erzeugePraefixlaufEntwickleradapter } = await import('./praefixlaufUmgebung');
  return erzeugePraefixlaufEntwickleradapter(kontext);
}

export async function fuehrePraefixAuswertungAus(
  ...args: Parameters<typeof import('./praefixAuswertung').werteVorhandeneGesetzesXMLAus>
) {
  const { werteVorhandeneGesetzesXMLAus } = await import('./praefixAuswertung');
  return werteVorhandeneGesetzesXMLAus(...args);
}

export async function erzeugeTauriPraefixAuswertungUmgebung() {
  const { erzeugePraefixAuswertungEntwickleradapter } = await import('./praefixAuswertungUmgebung');
  return erzeugePraefixAuswertungEntwickleradapter();
}
