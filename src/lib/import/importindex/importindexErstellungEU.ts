// Bindet die europäische Importindexerstellung an Tauri und die App-Persistenz an.
import { NORMGEBER_EU } from '@/lib/domain/gesetz/normgeber';
import { fetch } from '@tauri-apps/plugin-http';
import {
  type ImportindexErstellungErgebnis,
  mitImportindexVorgang,
  speichereImportindexAktualisierung,
} from '@/lib/import/intern/importindexbestand/importindexbestand.index';
import {
  EU_IMPORTINDEX_ENDPOINT,
  type EuImportindexAbruffehler,
  verarbeiteEuImportindex,
} from '@/lib/import/intern/importindex-erstellung/importindex-erstellung.index';
import {
  formuliereVerbindungsFehler,
  timeoutSignal,
} from '@/lib/import/intern/quellenabruf/quellenabruf.index';

function abrufmeldung(fehler: EuImportindexAbruffehler): string {
  switch (fehler.art) {
    case 'abbruch':
      return 'Abgebrochen.';
    case 'verbindung':
      return formuliereVerbindungsFehler(EU_IMPORTINDEX_ENDPOINT);
    case 'http':
      return `Cellar-Abfrage: HTTP ${fehler.status}.`;
    case 'antwort':
      return 'Ungültige Cellar-JSON-Antwort.';
    case 'seitenfolge':
      return 'Ungültige Cellar-Seitenfolge.';
    case 'unvollstaendig':
      return `Unplausibler Importindex: nur ${fehler.anzahl} Einträge (mindestens ${fehler.minimum} erwartet).`;
  }
}

function erfolgsMeldung(unveraendert: boolean): string {
  return unveraendert
    ? 'Importindex Europarecht geprüft: keine Änderungen.'
    : 'Importindex Europarecht erfolgreich aktualisiert.';
}

export async function erstelleEuImportindex(): Promise<ImportindexErstellungErgebnis> {
  return mitImportindexVorgang(
    NORMGEBER_EU,
    'Importindex Europarecht aktualisieren …',
    async (banner) => {
      const fehlschlag = (fehler: string): ImportindexErstellungErgebnis => {
        banner.abschliessen(`Importindex-Aktualisierung fehlgeschlagen: ${fehler}`, 'fehler');
        return { erfolg: false, fehler };
      };
      try {
        const lauf = await verarbeiteEuImportindex({
          abrufen: (url, optionen) => fetch(url, { ...optionen, signal: timeoutSignal(60_000) }),
          pruefeAbbruch: () => banner.pruefeAbbruch(),
          fortschritt: (seite) =>
            banner.fortschritt(`Importindex Europarecht: Seite ${seite} laden …`),
          speichern: async (xml, abrufbeginn, anzahl) => {
            const { unveraendert } = await speichereImportindexAktualisierung(
              NORMGEBER_EU,
              xml,
              abrufbeginn,
              {
                pruefeAbbruch: () => banner.pruefeAbbruch(),
                beginneSpeichern: () =>
                  banner.beginneSpeichern('Importindex Europarecht speichern …'),
              },
            );
            banner.abschliessen(erfolgsMeldung(unveraendert));
            return { erfolg: true as const, anzahl };
          },
        });
        if (lauf.erfolg) return lauf.ergebnis;
        if (lauf.fehler.art === 'abbruch') return { erfolg: false, fehler: 'Abgebrochen.' };
        return fehlschlag(abrufmeldung(lauf.fehler));
      } catch (e) {
        if (banner.pruefeAbbruch()) return { erfolg: false, fehler: 'Abgebrochen.' };
        return fehlschlag(`Schreiben fehlgeschlagen: ${String(e)}`);
      }
    },
  );
}
