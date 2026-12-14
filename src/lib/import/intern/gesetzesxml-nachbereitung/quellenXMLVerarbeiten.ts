// Gemeinsame Offline-Erzeugung aus bereits vorliegender Quelldatei.
import type { ImportErgebnis } from '@/lib/import/intern/gesetzesxml-erzeugung/gesetzesxml-erzeugung.index';
import type { GesetzDarstellung } from '@/lib/domain/gesetz/gesetzTypes';

export interface QuellenXMLVerarbeitung<Eintrag> {
  konvertieren(quelle: string, eintrag: Eintrag): ImportErgebnis;
  nachbereiten(xml: string, eintrag: Eintrag): Promise<string>;
  parsen(xml: string): GesetzDarstellung | null;
}

export async function verarbeiteQuellenXML<Eintrag>(
  quelle: string,
  eintrag: Eintrag,
  verarbeitung: QuellenXMLVerarbeitung<Eintrag>,
): Promise<{ xml: string; gesetz: GesetzDarstellung }> {
  const konvertiert = verarbeitung.konvertieren(quelle, eintrag);
  if (konvertiert.fehler !== undefined) throw new Error(konvertiert.fehler);
  const xml = await verarbeitung.nachbereiten(konvertiert.xmlString, eintrag);
  const gelesen = verarbeitung.parsen(xml);
  if (!gelesen) throw new Error('Das GesetzesXML konnte nicht gelesen werden.');
  return { xml, gesetz: gelesen };
}
