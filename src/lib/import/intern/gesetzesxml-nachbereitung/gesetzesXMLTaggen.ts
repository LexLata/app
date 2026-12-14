// Taggt Verweise anhand vorbereiteter Gesetzesbezeichnungen.
import { parseGesetzesXML } from '@/lib/darstellung/darstellung.index';
import type { Normgeber } from '@/lib/domain/gesetz/gesetzTypes';
import type { Gesetzesbezeichnungen } from '@/lib/domain/verweiserkennung/verweiserkennung.index';
import { messeSync } from '@/lib/utils/perfMessung';
import { taggeVerweise } from './verweisTagger';

export async function taggeGesetzesXMLMitKontext(
  xmlString: string,
  kurztitel: string,
  normgeber: Normgeber,
  kontext: { gesetzesbezeichnungenFuer(normgeber: Normgeber): Promise<Gesetzesbezeichnungen> },
): Promise<string> {
  const gesetz = parseGesetzesXML(xmlString);
  if (!gesetz || normgeber !== gesetz.normgeber) {
    throw new Error('GesetzesXML ist nicht lesbar oder enthält einen unpassenden Normgeber.');
  }
  const bezeichnungen = await kontext.gesetzesbezeichnungenFuer(gesetz.normgeber);
  return messeSync('taggeVerweise', () =>
    taggeVerweise(xmlString, { kurztitel, normgeber: gesetz.normgeber }, bezeichnungen, {
      normpraefix: gesetz.normpraefix,
      ausgangsstruktur: gesetz,
    }),
  );
}
