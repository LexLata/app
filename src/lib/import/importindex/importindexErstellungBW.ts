// Bindet den BW-Abgleich an Tauri, Fortschrittsbanner und lokale Sicherung an.
import { NORMGEBER_DE_BW } from '@/lib/domain/gesetz/normgeber';
import { rufeBefehl } from '@/lib/plattform/tauri-befehle/tauri-befehle.index';
import {
  type ImportindexErstellungErgebnis,
  speichereImportindexAktualisierung,
  leseImportindexAbgleichsSnapshot,
  mitImportindexVorgang,
} from '@/lib/import/intern/importindexbestand/importindexbestand.index';
import {
  verarbeiteBwImportindex,
  LANDESRECHT_BW_URL,
} from '@/lib/import/intern/importindex-erstellung/importindex-erstellung.index';
import { pruefeErreichbarkeit, warte } from '@/lib/import/intern/quellenabruf/quellenabruf.index';

export interface ErgebnistextParams {
  geaendert: boolean;
  ersetztAnzahl: number;
  ergaenztAnzahl: number;
  permalinkFehlgeschlagen: number;
  leerzeichenKorrigiertAnzahl: number;
  markiert: number;
  entmarkiert: number;
  reihenfolgeGeaendert: boolean;
}

export function formuliereErgebnistext(p: ErgebnistextParams): string {
  // Wirklich NICHTS zu berichten (weder inhaltliche Änderung noch ein
  // fehlgeschlagener Permalink) -> analog zu erstelleBundesImportindex knapp
  // "keine Änderungen" statt der sonst irreführenden Aufzählung aus
  // lauter Nullen ("0 Gesetze aktualisiert, 0 hinzugefügt, 0 Permalinks
  // fehlgeschlagen.", siehe Bugreport).
  if (!p.geaendert && p.permalinkFehlgeschlagen === 0) {
    return 'Importindex Landesrecht BW geprüft: keine Änderungen.';
  }

  const teile = [
    p.ersetztAnzahl === 1 ? '1 Gesetz aktualisiert' : `${p.ersetztAnzahl} Gesetze aktualisiert`,
    p.ergaenztAnzahl === 1 ? '1 hinzugefügt' : `${p.ergaenztAnzahl} hinzugefügt`,
    p.permalinkFehlgeschlagen === 1
      ? '1 Permalink fehlgeschlagen'
      : `${p.permalinkFehlgeschlagen} Permalinks fehlgeschlagen`,
  ];
  let text = `Importindex Landesrecht BW aktualisiert: ${teile.join(', ')}.`;

  if (p.leerzeichenKorrigiertAnzahl > 0) {
    text +=
      p.leerzeichenKorrigiertAnzahl === 1
        ? ' Ein Langtitel korrigiert.'
        : ` ${p.leerzeichenKorrigiertAnzahl} Langtitel korrigiert.`;
  }
  if (p.markiert > 0) {
    text +=
      p.markiert === 1
        ? ' 1 Eintrag als möglicherweise entfernt markiert.'
        : ` ${p.markiert} Einträge als möglicherweise entfernt markiert.`;
  }
  if (p.entmarkiert > 0) {
    text +=
      p.entmarkiert === 1
        ? ' 1 Markierung "möglicherweise entfernt" wieder aufgehoben.'
        : ` ${p.entmarkiert} Markierungen "möglicherweise entfernt" wieder aufgehoben.`;
  }
  if (p.reihenfolgeGeaendert) {
    text += ' Reihenfolge aktualisiert.';
  }
  return text;
}

export async function erstelleLandesrechtBWImportindexNeu(): Promise<ImportindexErstellungErgebnis> {
  return mitImportindexVorgang(
    NORMGEBER_DE_BW,
    'Importindex Landesrecht BW aktualisieren …',
    async (banner) => {
      const abrufbeginn = new Date();
      if (banner.pruefeAbbruch()) return { erfolg: false, fehler: 'Abgebrochen.' };
      const erreichbarkeit = await pruefeErreichbarkeit(LANDESRECHT_BW_URL);
      if (erreichbarkeit.fehler) {
        banner.abschliessen(
          `Importindex-Aktualisierung fehlgeschlagen: ${erreichbarkeit.fehler}`,
          'fehler',
        );
        return { erfolg: false, fehler: erreichbarkeit.fehler };
      }
      const lauf = await verarbeiteBwImportindex({
        ladeUebersicht: (dokId) => rufeBefehl('lade_landesrecht_uebersichtsseite', { dokId }),
        ladeDokument: (url) =>
          rufeBefehl('lade_landesrecht_dokumentseite', { url }).catch(() => null),
        leseBestand: () => leseImportindexAbgleichsSnapshot(NORMGEBER_DE_BW),
        warte,
        pruefeAbbruch: () => banner.pruefeAbbruch(),
        fortschritt: (text) => banner.fortschritt(text),
        speichern: async (
          basis,
          { xml, ...aenderungen },
        ): Promise<ImportindexErstellungErgebnis> => {
          try {
            await speichereImportindexAktualisierung(NORMGEBER_DE_BW, xml, abrufbeginn, {
              sichereVorherigeVersion: aenderungen.geaendert,
              erwarteterBestand: basis.bestand,
              pruefeAbbruch: () => banner.pruefeAbbruch(),
              beginneSpeichern: () =>
                banner.beginneSpeichern('Importindex Landesrecht BW speichern …'),
            });
          } catch (ursache) {
            if (banner.pruefeAbbruch()) return { erfolg: false, fehler: 'Abgebrochen.' };
            const fehler = `Schreiben fehlgeschlagen: ${ursache instanceof Error ? ursache.message : String(ursache)}`;
            banner.abschliessen(`Importindex-Aktualisierung fehlgeschlagen: ${fehler}`, 'fehler');
            return { erfolg: false, fehler };
          }
          banner.abschliessen(formuliereErgebnistext(aenderungen));
          return { erfolg: true, anzahl: aenderungen.ersetztAnzahl + aenderungen.ergaenztAnzahl };
        },
      });
      if (lauf.erfolg) return lauf.ergebnis;
      if (lauf.fehler.art === 'abbruch') return { erfolg: false, fehler: 'Abgebrochen.' };
      banner.abschliessen(
        `Importindex-Aktualisierung fehlgeschlagen: ${lauf.fehler.text}`,
        'fehler',
      );
      return { erfolg: false, fehler: lauf.fehler.text };
    },
  );
}
