// Bindet den Bund-Importindexkern über den Bundesquellenvertrag an das Cloud-Staging an und schützt
// den Grundbestand der Cloud-Gesetzespflege vor nicht mehr auflösbaren Kurztiteln.
import { NORMGEBER_DE_BUND } from '@/lib/domain/gesetz/normgeber';
import {
  loeseBundAbrufkennungAuf,
  parseImportindex,
} from '@/lib/import/intern/importindexbestand/importindexbestand.index';
import {
  CloudBundQuellenfehler,
  oeffneCloudBundQuelle,
  type BundDatenquelle,
  type BundHerkunft,
  type BundQuellenkontext,
  type CloudBundQuelle,
} from './bund-quelle/bund-quelle.index';
import { CLOUD_KONFIGURATION } from './cloudKonfiguration';
import {
  aktualisiereCloudImportindex,
  type CloudImportindexAuftrag,
  type Grundbestandskonflikt,
} from './cloudImportindex';

/** Jeder Grundbestandstitel muss im Kandidaten genau eine gültige Abrufkennung behalten. */
function pruefeGrundbestand(titel: readonly string[], altXML: string, neuXML: string) {
  const alt = parseImportindex(altXML, NORMGEBER_DE_BUND);
  const neu = parseImportindex(neuXML, NORMGEBER_DE_BUND);
  const konflikte: Grundbestandskonflikt[] = [];
  for (const kurztitel of titel) {
    const aufloesung = loeseBundAbrufkennungAuf(neu, kurztitel);
    if (aufloesung.abrufkennung) continue;
    konflikte.push({
      kurztitel,
      bisher: loeseBundAbrufkennungAuf(alt, kurztitel).kennungen,
      neu: aufloesung.kennungen,
    });
  }
  return konflikte;
}

interface CloudImportindexBundAuftrag extends CloudImportindexAuftrag {
  /** Öffnet die Bundesquelle; standardmäßig die konfigurierte Datenquelle (Tests: Fixture). */
  oeffneQuelle?: (kontext: BundQuellenkontext) => Promise<CloudBundQuelle>;
}

/** Pflegt den Bundes-Importindex über den Bundesquellenvertrag aus der konfigurierten
 * Datenquelle und liefert Ergebnis samt Herkunftsnachweis. Ein Quellenfehler beim Öffnen
 * ergibt ein Fehlerergebnis ohne Q/N-Fortschreibung; kein Fallback auf eine andere Quelle. */
export async function aktualisiereCloudImportindexBund(
  auftrag: CloudImportindexBundAuftrag,
  datenquelle: BundDatenquelle = CLOUD_KONFIGURATION.datenquellen[NORMGEBER_DE_BUND],
) {
  const { abrufen, signal } = auftrag;
  const { oeffneQuelle = (kontext) => oeffneCloudBundQuelle(datenquelle, kontext) } = auftrag;
  let herkunft: BundHerkunft = { datenquelle, status: 'ausgewaehlt' };
  let quelle: CloudBundQuelle | undefined;
  try {
    const importindex = await aktualisiereCloudImportindex(
      NORMGEBER_DE_BUND,
      auftrag,
      async (speichern, altXML, basis) => {
        try {
          quelle = await oeffneQuelle({ abrufen, signal, jetzt: () => new Date() });
          herkunft = quelle.herkunft;
        } catch (fehler) {
          if (!(fehler instanceof CloudBundQuellenfehler)) throw fehler;
          herkunft = fehler.herkunft;
          return { erfolg: false, fehler: { art: 'quelle' } };
        }
        const titel = basis.grundbestand.gesetze[NORMGEBER_DE_BUND] ?? [];
        let konflikte: Grundbestandskonflikt[] = [];
        const lauf = await quelle.importindex({
          altXML,
          speichern: async (xml, abrufbeginn) => {
            konflikte = pruefeGrundbestand(titel, altXML, xml);
            return konflikte.length ? undefined : speichern(xml, abrufbeginn);
          },
        });
        if (!lauf.erfolg) return lauf;
        if (!lauf.ergebnis) return { erfolg: false, fehler: { art: 'grundbestand', konflikte } };
        return { erfolg: true, ergebnis: lauf.ergebnis };
      },
    );
    return { importindex, herkunft };
  } finally {
    await quelle?.schliessen();
  }
}
