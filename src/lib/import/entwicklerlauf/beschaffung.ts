// beschaffung.ts
// Bund/BW: reine Quellenbeschaffung (Abruf, Drosselung, Quellspeicherung) und davon getrennt die
// Offline-Erzeugung des GesetzesXML aus einer Quelle.
import {
  verarbeiteQuellenXML,
  type QuellenXMLVerarbeitung,
} from '@/lib/import/intern/gesetzesxml-nachbereitung/gesetzesxml-nachbereitung.index';
import { berechneVerzoegerungMs } from '@/lib/import/intern/quellenabruf/quellenabruf.index';
import type { GesetzDarstellung } from '@/lib/domain/gesetz/gesetzTypes';
import type { ImportindexSucheEintrag } from '@/lib/import/intern/importindexbestand/importindexbestand.index';
import type { ImportErgebnis } from '@/lib/import/intern/gesetzesxml-erzeugung/gesetzesxml-erzeugung.index';

type GesetzErgebnis =
  { gesetz: GesetzDarstellung; fehler?: never } | { fehler: string; gesetz?: never };

/** Abruf und Speicherung der Quelle; kein Zugriff auf GesetzesXML. */
export interface QuellenUmgebung {
  laden(eintrag: ImportindexSucheEintrag): Promise<ImportErgebnis>;
  schreibeQuelle(kurztitel: string, quelle: string): Promise<void>;
  pause(ms: number): Promise<void>;
  zufall(): number;
}
/** Offline-Erzeugung; ohne `loescheGesetzesXML` bleibt vorhandenes GesetzesXML bei Fehlern erhalten. */
export interface ErzeugungsUmgebung extends QuellenXMLVerarbeitung<ImportindexSucheEintrag> {
  schreibeGesetzesXML(kurztitel: string, xml: string): Promise<void>;
  loescheGesetzesXML?(kurztitel: string): Promise<boolean>;
}

export async function erzeugeGesetzesXML(
  quelle: string,
  eintrag: ImportindexSucheEintrag,
  umgebung: ErzeugungsUmgebung,
): Promise<GesetzErgebnis> {
  let xml: string;
  let gesetz: GesetzDarstellung;
  try {
    ({ xml, gesetz } = await verarbeiteQuellenXML(quelle, eintrag, umgebung));
  } catch (fehler) {
    const geloescht = (await umgebung.loescheGesetzesXML?.(eintrag.kurztitel)) ?? false;
    return { fehler: `${String(fehler)}${geloescht ? '; GesetzesXML gelöscht.' : ''}` };
  }
  await umgebung.schreibeGesetzesXML(eintrag.kurztitel, xml);
  return { gesetz };
}

/** Lädt die Quelle; Abruffehler und leere Quellen sind Gesetzfehler (Text), nichts wird gespeichert. */
async function ladeQuelle(
  eintrag: ImportindexSucheEintrag,
  umgebung: QuellenUmgebung,
): Promise<{ quelle: string } | { fehler: string }> {
  let geladen: ImportErgebnis;
  try {
    geladen = await umgebung.laden(eintrag);
  } catch (fehler) {
    return { fehler: String(fehler) };
  }
  if (geladen.fehler !== undefined) return { fehler: geladen.fehler };
  if (!geladen.xmlString.trim()) return { fehler: 'Die Quelldatei ist leer.' };
  return { quelle: geladen.xmlString };
}

/** Bund: zufällige Pause nach jedem Abruf. */
async function mitBundPause<T>(umgebung: QuellenUmgebung, arbeit: () => Promise<T>): Promise<T> {
  try {
    return await arbeit();
  } finally {
    await umgebung.pause(500 + umgebung.zufall() * 1000);
  }
}

/** BW: wachsende Drosselung vor jedem Netzabruf, auch nach fehlgeschlagenen Abrufen. */
function mitBwDrosselung<T>(
  umgebung: QuellenUmgebung,
  arbeit: (eintrag: ImportindexSucheEintrag) => Promise<T>,
) {
  let netzabrufe = 0;
  return async (
    eintrag: ImportindexSucheEintrag,
    meldeSchritt?: (schritt: string) => Promise<void>,
  ): Promise<T> => {
    await meldeSchritt?.('Warte auf Abruf (Drosselung)');
    await umgebung.pause(berechneVerzoegerungMs(++netzabrufe));
    await meldeSchritt?.('Abruf und Verarbeitung (BW-Hintergrundfenster)');
    return arbeit(eintrag);
  };
}

/** Speichert nur die Quelle; Speicherfehler werfen. */
async function speichereQuelle(
  eintrag: ImportindexSucheEintrag,
  umgebung: QuellenUmgebung,
): Promise<{ fehler?: string }> {
  const geladen = await ladeQuelle(eintrag, umgebung);
  if ('fehler' in geladen) return geladen;
  await umgebung.schreibeQuelle(eintrag.kurztitel, geladen.quelle);
  return {};
}

export const beschaffeBundQuelle = (eintrag: ImportindexSucheEintrag, umgebung: QuellenUmgebung) =>
  mitBundPause(umgebung, () => speichereQuelle(eintrag, umgebung));

export const beschaffeBWQuelle = (umgebung: QuellenUmgebung) =>
  mitBwDrosselung(umgebung, (eintrag) => speichereQuelle(eintrag, umgebung));
