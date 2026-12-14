// App-Orchestrierung zur Aktualisierung des Bundes-Importindex.
import { NORMGEBER_DE_BUND } from '@/lib/domain/gesetz/normgeber';
import { fetch } from '@tauri-apps/plugin-http';
import {
  type ImportindexErstellungErgebnis,
  speichereImportindexAktualisierung,
  mitImportindexVorgang,
  leseImportindexAbgleichsSnapshot,
} from '@/lib/import/intern/importindexbestand/importindexbestand.index';
import {
  BUND_TOC_URL,
  type BundImportindexAbruffehler,
  type BundZuordnungsfehler,
  verarbeiteBundImportindex,
} from '@/lib/import/intern/importindex-erstellung/importindex-erstellung.index';
import { formuliereVerbindungsFehler } from '@/lib/import/intern/quellenabruf/quellenabruf.index';

const FEHLERARTEN: Record<BundZuordnungsfehler['fehlerart'], string> = {
  http: 'HTTP-Fehler',
  verbindung: 'keine Verbindung',
  zip: 'ZIP nicht lesbar',
  metadaten: 'Metadaten nicht lesbar',
  identitaet: 'Titel passt nicht zum Original',
  kurztitel: 'Kurztitel mehrdeutig',
  // Nur bei Archivquellen der Cloud; der App-Direktweg liefert sie nicht.
  fehlt: 'Original fehlt',
  mehrdeutig: 'Original mehrdeutig',
  unsicher: 'Original unzulässig',
  groesse: 'Original zu groß',
};
const ANLAESSE: Record<BundZuordnungsfehler['anlass'], string> = {
  neu: 'neu',
  geaendert: 'Titel geändert',
  mehrdeutig: 'bisher mehrdeutig',
};
const ANGEZEIGTE_ZUORDNUNGEN = 5;

function beschreibeZuordnung(z: BundZuordnungsfehler) {
  const art = z.fehlerart === 'http' ? `HTTP ${z.status}` : FEHLERARTEN[z.fehlerart];
  return `${z.abrufkennung} („${z.langtitel}“, ${ANLAESSE[z.anlass]}): ${art}`;
}

function beschreibeAbruffehler(fehler: BundImportindexAbruffehler) {
  switch (fehler.art) {
    case 'abbruch':
      return 'Abgebrochen.';
    case 'verbindung':
      return formuliereVerbindungsFehler(BUND_TOC_URL);
    case 'http':
      return `Inhaltsverzeichnis: HTTP ${fehler.status}`;
    case 'toc':
      return `Inhaltsverzeichnis ungültig: ${fehler.beschreibung}`;
    case 'metadaten': {
      const { zuordnungen } = fehler;
      const rest = zuordnungen.length - ANGEZEIGTE_ZUORDNUNGEN;
      return `Kurztitel nicht bestimmbar für ${zuordnungen
        .slice(0, ANGEZEIGTE_ZUORDNUNGEN)
        .map(beschreibeZuordnung)
        .join('; ')}${rest > 0 ? ` und ${rest} weitere` : ''}.`;
    }
  }
}

export async function erstelleBundesImportindex(): Promise<ImportindexErstellungErgebnis> {
  return mitImportindexVorgang(
    NORMGEBER_DE_BUND,
    'Importindex Bundesrecht aktualisieren …',
    async (banner) => {
      banner.fortschritt('Importindex Bundesrecht: Inhaltsverzeichnis laden …');
      const basis = await leseImportindexAbgleichsSnapshot(NORMGEBER_DE_BUND);
      try {
        const lauf = await verarbeiteBundImportindex({
          abrufen: fetch,
          altXML: basis.xml,
          pruefeAbbruch: () => banner.pruefeAbbruch(),
          fortschritt: (i, gesamt) => {
            if (gesamt > 0)
              banner.fortschritt(`Importindex Bundesrecht: Gesetz ${i}/${gesamt} auswerten …`);
          },
          speichern: async (xml, abrufbeginn, anzahl) => {
            const { unveraendert } = await speichereImportindexAktualisierung(
              NORMGEBER_DE_BUND,
              xml,
              abrufbeginn,
              {
                erwarteterBestand: basis.bestand,
                pruefeAbbruch: () => banner.pruefeAbbruch(),
                beginneSpeichern: () =>
                  banner.beginneSpeichern('Importindex Bundesrecht speichern …'),
              },
            );
            banner.abschliessen(
              unveraendert
                ? 'Importindex Bundesrecht geprüft: keine Änderungen.'
                : 'Importindex Bundesrecht erfolgreich aktualisiert.',
            );
            return { erfolg: true as const, anzahl };
          },
        });
        if (lauf.erfolg) return lauf.ergebnis;
        const fehler = beschreibeAbruffehler(lauf.fehler);
        if (lauf.fehler.art !== 'abbruch')
          banner.abschliessen(`Importindex-Aktualisierung fehlgeschlagen: ${fehler}`, 'fehler');
        return { erfolg: false, fehler };
      } catch (ursache) {
        if (banner.pruefeAbbruch()) return { erfolg: false, fehler: 'Abgebrochen.' };
        const fehler = `Schreiben fehlgeschlagen: ${ursache instanceof Error ? ursache.message : String(ursache)}`;
        banner.abschliessen(`Importindex-Aktualisierung fehlgeschlagen: ${fehler}`, 'fehler');
        return { erfolg: false, fehler };
      }
    },
  );
}
