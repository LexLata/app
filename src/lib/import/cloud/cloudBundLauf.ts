// Bundes-Grundbestand aus ZIP-Quellen prüfen und Änderungen im Staging bereitstellen.
import { readFile } from 'node:fs/promises';
import { NORMGEBER_DE_BUND } from '@/lib/domain/gesetz/normgeber';
import { kurztitelVergleichsform } from '@/lib/domain/gesetz/kurztitelVergleich';
import { importiereBundXML } from '@/lib/import/intern/bund/bund.index';
import { datenbankImportindexpfad } from '@/lib/import/intern/datenbankvertrag/datenbankvertrag.index';
import {
  istGueltigeBundAbrufkennung,
  loeseBundAbrufkennungAuf,
  parseImportindex,
} from '@/lib/import/intern/importindexbestand/importindexbestand.index';
import { parallelMitLimit } from '@/lib/import/intern/quellenabruf/quellenabruf.index';

import { liesBestand, mitCloudReferenzen, type CloudAuftrag } from './cloudBestand';
import {
  CloudBundQuellenfehler,
  oeffneCloudBundQuelle,
  type BundHerkunft,
  type BundQuellenkontext,
  type CloudBundQuelle,
} from './bund-quelle/bund-quelle.index';
import { CLOUD_KONFIGURATION } from './cloudKonfiguration';
import {
  erfasseNationalenQuellenfehler,
  pruefeNationalesGesetz,
  schreibeNationalesStaging,
  type Gesetzesstand,
} from './cloudNationalerStand';

const normgeber = NORMGEBER_DE_BUND;

interface CloudEinzelgesetzAuftrag extends CloudAuftrag {
  quelle: string;
  kurztitel: string;
  abrufbeginn: string;
}

interface CloudBundAuftrag extends CloudAuftrag {
  signal?: AbortSignal;
  abrufen: typeof fetch;
  jetzt?: () => Date;
  /** Öffnet die Bundesquelle; standardmäßig die konfigurierte Datenquelle (Tests: Fixture). */
  oeffneQuelle?: (kontext: BundQuellenkontext) => Promise<CloudBundQuelle>;
}

/** Erzeugt Staging-Änderungen für genau ein Bundesgesetz aus einer lokalen Quelldatei. */
export async function erzeugeCloudEinzelgesetz(auftrag: CloudEinzelgesetzAuftrag) {
  const { quelle, kurztitel } = auftrag;
  const abrufbeginn = new Date(auftrag.abrufbeginn);
  if (
    !Number.isFinite(abrufbeginn.getTime()) ||
    abrufbeginn.toISOString().replace('.000Z', 'Z') !== auftrag.abrufbeginn
  ) {
    throw new Error('Der Abrufbeginn muss ein sekundengenauer UTC-Zeitstempel sein.');
  }
  const jetzt = new Date();
  const bestand = await liesBestand(auftrag, jetzt, normgeber);
  if (!bestand.titel.includes(kurztitel)) {
    throw new Error(`Der Kurztitel „${kurztitel}“ steht nicht im Bundes-Grundbestand.`);
  }
  const xml = await readFile(quelle, 'utf8');
  const ergebnis = await mitCloudReferenzen(bestand, (kontext) =>
    pruefeNationalesGesetz(
      bestand,
      kurztitel,
      xml,
      abrufbeginn,
      () => jetzt,
      kontext,
      (text) => importiereBundXML(text, 'Gesetze im Internet', kurztitel),
    ),
  );
  if (ergebnis.art === 'fehler') throw new Error(ergebnis.meldung);
  await schreibeNationalesStaging(auftrag, bestand, new Map([[kurztitel, ergebnis]]), jetzt);
  return ergebnis.art;
}

/** Prüft den Bundes-Grundbestand, schreibt Staging und liefert je Gesetz ein Ergebnis samt
 * laufbezogenem Herkunftsnachweis. Ein Quellenfehler beim Öffnen ergibt Fehlerergebnisse für
 * alle vorgesehenen Gesetze und ein formal vollständiges Staging ohne neue Angebote. */
export async function aktualisiereCloudBund(auftrag: CloudBundAuftrag) {
  const { signal, abrufen, jetzt = () => new Date() } = auftrag;
  const {
    oeffneQuelle = (kontext) =>
      oeffneCloudBundQuelle(CLOUD_KONFIGURATION.datenquellen[normgeber], kontext),
  } = auftrag;
  signal?.throwIfAborted();
  const bestand = await liesBestand(auftrag, jetzt(), normgeber);
  const ergebnisse = new Map<string, Gesetzesstand>();
  let herkunft: BundHerkunft = {
    datenquelle: CLOUD_KONFIGURATION.datenquellen[normgeber],
    status: 'ausgewaehlt',
  };
  if (bestand.titel.length) {
    let quelle: CloudBundQuelle | undefined;
    try {
      quelle = await oeffneQuelle({ abrufen, signal, jetzt });
      herkunft = quelle.herkunft;
    } catch (fehler) {
      if (!(fehler instanceof CloudBundQuellenfehler)) throw fehler;
      herkunft = fehler.herkunft;
      for (const kurztitel of bestand.titel)
        erfasseNationalenQuellenfehler(ergebnisse, kurztitel, fehler, signal);
    }
    if (quelle) {
      const offen = quelle;
      try {
        await pflegeGesetze(bestand, offen, ergebnisse, jetzt, signal);
      } finally {
        await offen.schliessen();
      }
    }
  }
  const meldungen = await schreibeNationalesStaging(auftrag, bestand, ergebnisse, jetzt(), signal);
  return { ergebnisse: meldungen, herkunft };
}

async function pflegeGesetze(
  bestand: Awaited<ReturnType<typeof liesBestand<typeof normgeber>>>,
  quelle: CloudBundQuelle,
  ergebnisse: Map<string, Gesetzesstand>,
  jetzt: () => Date,
  signal?: AbortSignal,
) {
  const importindex = await bestand.liesRessource(
    `resources/${datenbankImportindexpfad(normgeber)}`,
  );
  const angebote = parseImportindex(importindex, normgeber);
  await mitCloudReferenzen(bestand, (kontext) =>
    parallelMitLimit(
      bestand.titel,
      5,
      async (kurztitel) => {
        try {
          const { abrufkennung, kennungen } = loeseBundAbrufkennungAuf(angebote, kurztitel);
          if (!kennungen[0] || !istGueltigeBundAbrufkennung(kennungen[0])) {
            throw new Error('Keine gültige Abrufkennung im Bundes-Importindex.');
          }
          if (!abrufkennung) throw new Error('Mehrdeutige Abrufkennung im Bundes-Importindex.');
          const schluessel = kurztitelVergleichsform(kurztitel);
          const angebot = angebote.find(
            (eintrag) =>
              eintrag.abrufkennung.toLowerCase() === abrufkennung &&
              kurztitelVergleichsform(eintrag.kurztitel) === schluessel,
          );
          const original = await quelle.original({
            abrufkennung,
            kurztitel: angebot?.kurztitel ?? kurztitel,
            langtitel: angebot?.langtitel ?? '',
          });
          signal?.throwIfAborted();
          ergebnisse.set(
            kurztitel,
            await pruefeNationalesGesetz(
              bestand,
              kurztitel,
              original.xml,
              original.abrufbeginn,
              jetzt,
              kontext,
              (text) => importiereBundXML(text, 'Gesetze im Internet', kurztitel),
            ),
          );
        } catch (fehler) {
          erfasseNationalenQuellenfehler(ergebnisse, kurztitel, fehler, signal);
        }
      },
      signal,
    ),
  );
}
