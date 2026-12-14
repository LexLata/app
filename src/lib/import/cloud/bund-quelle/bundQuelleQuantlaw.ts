// Adapter des QuantLaw-Archivs für den Cloud-Bundesquellenvertrag: ein bestätigter Commit je
// Lauf, TOC-Zuordnung und Importindex über den gemeinsamen Kern, Identitätsprüfung jedes Originals.
// Q aller Gesetze ist der bestätigte Archivierungsbeginn; keine Abfrage der Originalquelle.
import { isoZeitstempel } from '@/lib/utils/xmlVerarbeitung';
import {
  leseBundKopfmetadaten,
  type BundKopfmetadaten,
} from '@/lib/import/intern/bundquelle/bundquelle.index';
import {
  BundTocFehler,
  leseBundToc,
  pruefeBundOriginalzuordnung,
  verarbeiteBundImportindexAusToc,
  type BundMetadatenlieferung,
  type BundTocEintrag,
} from '@/lib/import/intern/importindex-erstellung/importindex-erstellung.index';
import {
  CloudBundQuellenfehler,
  type BundArchivnachweis,
  type BundQuellenkontext,
  type CloudBundQuelle,
} from './bundQuelle';
import { oeffneQuantlawArchiv, QuantlawArchivfehler, type QuantlawArchiv } from './quantlawArchiv';

/** Gesetzbezogene Archivfehlerarten; `cloudGesetzesergebnis` bildet sie auf feste Meldungen ab. */
export const QUANTLAW_ORIGINALFEHLERARTEN = [
  'fehlt',
  'mehrdeutig',
  'unsicher',
  'groesse',
  'toc',
  'identitaet',
  'kurztitel',
] as const;
export type QuantlawOriginalfehlerArt = (typeof QUANTLAW_ORIGINALFEHLERARTEN)[number];

/** Typisierter gesetzbezogener Archivfehler mit geprüfter Abrufkennung; keine Quelltexte. */
export class QuantlawOriginalfehler extends Error {
  constructor(
    readonly art: QuantlawOriginalfehlerArt,
    readonly abrufkennung: string,
  ) {
    super(`QuantLaw-Archiv (${art}): Abrufkennung ${abrufkennung}.`);
  }
}

function originalfehler(art: QuantlawOriginalfehlerArt, abrufkennung: string) {
  return new QuantlawOriginalfehler(art, abrufkennung);
}

interface QuantlawAuftrag extends Pick<BundQuellenkontext, 'jetzt' | 'signal'> {
  /** Nur für Tests: lokales Fixture-Repository statt des öffentlichen Archivs. */
  url?: string;
}

type Archivoriginal =
  | { ok: true; xml: string; metadaten: BundKopfmetadaten }
  | Extract<BundMetadatenlieferung, { ok: false }>;

/** Liest das Original einer geprüften Abrufkennung samt Kopf-Metadaten und prüft die
 * Dateiidentität (`<doknr>.xml`; die Abrufkennung wird nie in einen Dateinamen umgeformt).
 * Ein `not_found.txt`-Eintrag gilt als fehlendes Original. Kein Netzabruf. */
async function liesArchivoriginal(
  archiv: QuantlawArchiv,
  abrufkennung: string,
): Promise<Archivoriginal> {
  if (archiv.nichtGefunden.has(abrufkennung.toLowerCase()))
    return { ok: false, fehler: { art: 'fehlt' } };
  let original;
  try {
    original = await archiv.liesOriginal(abrufkennung);
  } catch (fehler) {
    if (!(fehler instanceof QuantlawArchivfehler)) throw fehler;
    const art =
      fehler.art === 'mehrdeutig' || fehler.art === 'unsicher' || fehler.art === 'groesse'
        ? fehler.art
        : 'fehlt';
    return { ok: false, fehler: { art } };
  }
  let metadaten;
  try {
    metadaten = leseBundKopfmetadaten(original.xml);
  } catch {
    return { ok: false, fehler: { art: 'metadaten' } };
  }
  if (original.dateiname !== `${metadaten.doknr}.xml`)
    return { ok: false, fehler: { art: 'identitaet' } };
  return { ok: true, xml: original.xml, metadaten };
}

/** Öffnet und bestätigt den Archivstand. Quellenfehler als CloudBundQuellenfehler mit
 * Herkunftsnachweis (nach bestätigter Zeit mit Archivnachweis); Benutzerabbruch wirft. */
export async function oeffneQuantlawBundQuelle(auftrag: QuantlawAuftrag): Promise<CloudBundQuelle> {
  let archiv;
  try {
    archiv = await oeffneQuantlawArchiv(auftrag);
  } catch (fehler) {
    auftrag.signal?.throwIfAborted();
    if (!(fehler instanceof QuantlawArchivfehler)) throw fehler;
    throw new CloudBundQuellenfehler({
      datenquelle: 'quantlaw',
      status: 'quellenfehler',
      fehler: {
        art: fehler.art === 'git' || fehler.art === 'zeit' ? fehler.art : 'archiv',
        beschreibung: fehler.message,
      },
    });
  }
  const nachweis: BundArchivnachweis = {
    commit: archiv.commit,
    archivierungsbeginn: isoZeitstempel(archiv.archivierungsbeginn),
  };
  let toc: Map<string, BundTocEintrag>;
  try {
    toc = new Map(
      leseBundToc(archiv.toc).map((eintrag) => [eintrag.abrufkennung.toLowerCase(), eintrag]),
    );
  } catch (fehler) {
    await archiv.schliessen();
    if (!(fehler instanceof BundTocFehler)) throw fehler;
    throw new CloudBundQuellenfehler({
      datenquelle: 'quantlaw',
      status: 'quellenfehler',
      archiv: nachweis,
      fehler: { art: 'toc', beschreibung: `Inhaltsverzeichnis des Archivs: ${fehler.message}` },
    });
  }
  const abrufbeginn = new Date(nachweis.archivierungsbeginn);
  return {
    herkunft: { datenquelle: 'quantlaw', status: 'bestaetigt', archiv: nachweis },
    // Gemeinsamer TOC-Kern mit Archiv-TOC, Q = Archivierungsbeginn und lokalem Metadatenlieferanten.
    importindex: (indexauftrag) =>
      verarbeiteBundImportindexAusToc({
        pruefeAbbruch: () => auftrag.signal?.aborted === true,
        ...indexauftrag,
        toc: archiv.toc,
        abrufbeginn,
        ladeMetadaten: (kennung) => liesArchivoriginal(archiv, kennung),
      }),
    original: async ({ abrufkennung, kurztitel, langtitel }) => {
      const eintrag = toc.get(abrufkennung.toLowerCase());
      if (!eintrag) throw originalfehler('toc', abrufkennung);
      const original = await liesArchivoriginal(archiv, eintrag.abrufkennung);
      if (!original.ok) {
        const { art } = original.fehler;
        const fehlerart =
          art === 'fehlt' || art === 'mehrdeutig' || art === 'unsicher' || art === 'groesse'
            ? art
            : 'identitaet';
        throw originalfehler(fehlerart, eintrag.abrufkennung);
      }
      const { metadaten } = original;
      const zuordnung = pruefeBundOriginalzuordnung(eintrag, metadaten, { kurztitel, langtitel });
      if (!zuordnung.ok) throw originalfehler(zuordnung.fehlerart, eintrag.abrufkennung);
      return { xml: original.xml, abrufbeginn };
    },
    schliessen: archiv.schliessen,
  };
}
