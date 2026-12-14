// Vergleicht und schreibt Cloud-Gesetzesstände für Bund und Baden-Württemberg.
import { parseGesetzesXML } from '@/lib/darstellung/darstellung.index';
import { kurztitelVergleichsform } from '@/lib/domain/gesetz/kurztitelVergleich';
import type { NORMGEBER_DE_BUND, NORMGEBER_DE_BW } from '@/lib/domain/gesetz/normgeber';
import { datenbankGesetzespfad } from '@/lib/import/intern/datenbankvertrag/datenbankvertrag.index';
import { bestimmeGesetzesstand } from './cloudGesetzesstand';
import { QuantlawOriginalfehler } from './bund-quelle/bund-quelle.index';
import { taggeGesetzesXMLMitKontext } from '@/lib/import/intern/gesetzesxml-nachbereitung/gesetzesxml-nachbereitung.index';
import {
  pruefeSchreibschema,
  schreibeStaging,
  type CloudAuftrag,
  type CloudBestand,
  type CloudStagingAenderungen,
} from './cloudBestand';

import {
  bewerteCloudGesetzesstand,
  cloudGesetzesergebnis,
  type CloudGesetzesstand,
} from './cloudErgebnisse';

type NationalerBestand = CloudBestand & {
  normgeber: typeof NORMGEBER_DE_BUND | typeof NORMGEBER_DE_BW;
};

export type Gesetzesstand = CloudGesetzesstand;

export function erfasseNationalenQuellenfehler(
  ergebnisse: Map<string, Gesetzesstand>,
  kurztitel: string,
  fehler: unknown,
  signal?: AbortSignal,
) {
  signal?.throwIfAborted();
  ergebnisse.set(kurztitel, {
    art: 'fehler',
    meldung: fehler instanceof Error ? fehler.message : String(fehler),
    // Typisierte Archivbefunde bleiben bis zur Berichtsbildung strukturiert erhalten.
    ...(fehler instanceof QuantlawOriginalfehler && {
      archivfehler: { art: fehler.art, abrufkennung: fehler.abrufkennung },
    }),
  });
}

export async function pruefeNationalesGesetz(
  bestand: NationalerBestand,
  kurztitel: string,
  xml: string,
  abrufbeginn: Date,
  jetzt: () => Date,
  kontext: Parameters<typeof taggeGesetzesXMLMitKontext>[3],
  konvertieren: Parameters<typeof bestimmeGesetzesstand>[4]['konvertieren'],
): Promise<Gesetzesstand> {
  const { normgeber } = bestand;
  const alt = bestand.altNachTitel.get(kurztitelVergleichsform(kurztitel));
  const altXML = bestand.dateien.get(datenbankGesetzespfad(normgeber, kurztitel));
  const ergebnis = await bestimmeGesetzesstand(
    xml,
    { normgeber, kurztitel },
    abrufbeginn,
    alt?.normgeber === normgeber && altXML !== undefined ? { ...alt, xml: altXML } : undefined,
    {
      konvertieren,
      nachbereiten: (xml) => taggeGesetzesXMLMitKontext(xml, kurztitel, normgeber, kontext),
      parsen: parseGesetzesXML,
    },
    jetzt,
  );
  if ('xml' in ergebnis) await pruefeSchreibschema(ergebnis.xml, bestand.schema);
  return ergebnis.art === 'fehler' ? ergebnis : bewerteCloudGesetzesstand(ergebnis, altXML);
}

export async function schreibeNationalesStaging(
  { ausgabe }: CloudAuftrag,
  bestand: NationalerBestand,
  ergebnisse: Map<string, Gesetzesstand>,
  jetzt: Date,
  signal?: AbortSignal,
) {
  const { normgeber } = bestand;
  const meldungen = [];
  const normal: CloudStagingAenderungen = { neueDateien: new Map(), neueEintraege: new Map() };
  const auffaellig: CloudStagingAenderungen = { neueDateien: new Map(), neueEintraege: new Map() };
  for (const kurztitel of bestand.titel) {
    const ergebnis = ergebnisse.get(kurztitel);
    if (!ergebnis) continue;
    const schluessel = kurztitelVergleichsform(kurztitel);
    const alt = bestand.altNachTitel.get(schluessel);
    meldungen.push(
      cloudGesetzesergebnis(
        normgeber,
        kurztitel,
        ergebnis,
        alt?.normgeber === normgeber ? alt : undefined,
      ),
    );
    if (ergebnis.art === 'fehler') continue;

    const staging = ergebnis.art === 'auffaellig' ? auffaellig : normal;
    staging.neueEintraege.set(schluessel, { normgeber, kurztitel, ...ergebnis.zeitangaben });
    if ('xml' in ergebnis) {
      staging.neueDateien.set(datenbankGesetzespfad(normgeber, kurztitel), ergebnis.xml);
    }
  }
  await schreibeStaging(ausgabe, bestand, normal, jetzt, signal, auffaellig);
  return meldungen;
}
