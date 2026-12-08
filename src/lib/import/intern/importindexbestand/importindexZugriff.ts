// importindexZugriff.ts
// Geprüfter Inhaltzugriff; Vorbereitung schreibt nie. Unlesbarer Bestand wird je Kategorie
// höchstens einmal automatisch wiederhergestellt: Bleibt er danach unlesbar, liefert jeder
// weitere Zugriff den Fehler ohne erneutes Schreiben, bis eine andere Schreibung dieses
// Fensters (Import, Standard, Aktualisierung) erfolgt oder die App neu startet.
import type { Normgeber } from '@/lib/domain/gesetz/gesetzTypes';
import {
  NORMGEBER_DE_BUND,
  NORMGEBER_DE_BW,
  NORMGEBER_EU,
  NORMGEBER_EUROPARAT,
} from '@/lib/domain/gesetz/normgeber';
import { appDatenLesen } from '@/lib/persistenz/kern/kern.index';
import { importindexAppDataPfad } from './importindexErstellung.persistenz';
import {
  validiereImportindex,
  dateinameFuerKategorie,
  ImportindexFormatFehler,
  eintraegeAusImportindex,
} from './importindexValidierung';
import { leseBundleImportindex, synchronisiereEineDatei } from './importindexVorinstallation';
import { importindexSchreibstand } from './importindexAenderung';
import { leseKuratierteListe, legeKuratierteListeUeber } from './europaKuratiert';
import { leseEuropaVerzeichnisMitDiagnosen } from './europaVerzeichnis';
import type {
  ReferenzQuelle,
  VerzeichnisErgebnis,
  ImportindexKategorie,
  ImportindexSucheEintrag,
} from './importindexVertrag.types';

/**
 * Alle unterstützten Quellen sind auf jeder Plattform verfügbar; Landesrecht BW
 * beschafft Desktop wie Mobile über eine unsichtbare native Browseransicht.
 * Kann ein Gerät sie nicht bereitstellen, scheitert erst der Import mit Meldung.
 */
export function istImportquelleVerfuegbar(normgeber: Normgeber): Promise<boolean> {
  switch (normgeber) {
    case NORMGEBER_DE_BUND:
    case NORMGEBER_EU:
    case NORMGEBER_EUROPARAT:
    case NORMGEBER_DE_BW:
      return Promise.resolve(true);
    default:
      return Promise.resolve(false);
  }
}

/** Schreibstand je Kategorie, bei dem eine automatische Wiederherstellung erfolglos blieb. */
const gescheiterteWiederherstellung = new Map<ImportindexKategorie, number>();

type GepruefterImportindex = ReturnType<typeof validiereImportindex> & { xml: string };

async function leseLokal(
  kategorie: ImportindexKategorie,
  vorher?: GepruefterImportindex,
): Promise<GepruefterImportindex> {
  const xml = await appDatenLesen(importindexAppDataPfad(dateinameFuerKategorie(kategorie)));
  // Nur identischen, erneut gelesenen Inhalt innerhalb dieses Zugriffs wiederverwenden.
  if (vorher?.xml === xml) return vorher;
  return { xml, ...validiereImportindex(xml, kategorie) };
}

/** Verwendet das geprüfte Dokument dieses Zugriffs direkt zur Eintragsextraktion. */
export async function leseImportindexEintraege(
  kategorie: ImportindexKategorie,
): Promise<ImportindexSucheEintrag[]> {
  return (await leseImportindexEintraegeMitDiagnosen(kategorie)).eintraege;
}

/** Bestehendes Teilfehlerverhalten, ergänzt um Diagnosen der EU-Überlagerung. */
export async function leseImportindexEintraegeMitDiagnosen(
  kategorie: ImportindexKategorie,
): Promise<VerzeichnisErgebnis> {
  const eintraege = eintraegeAusImportindex(await leseGeprueftenImportindex(kategorie));
  if (kategorie !== NORMGEBER_EU) return { eintraege, fehler: [] };
  const kuratiert = await leseKuratierteListe();
  return {
    eintraege: legeKuratierteListeUeber(
      eintraege,
      kuratiert.eintraege.map(({ abrufkennung, kurztitel, langtitel, alternativen }) => ({
        celex: abrufkennung,
        ...(alternativen === undefined ? {} : { alternativen }),
        kurztitel,
        langtitel,
      })),
    ),
    fehler: kuratiert.fehler,
  };
}

async function leseGeprueftenImportindex(
  kategorie: ImportindexKategorie,
): Promise<GepruefterImportindex> {
  let lokal: GepruefterImportindex;
  try {
    lokal = await leseLokal(kategorie);
  } catch (lesefehler) {
    try {
      // Ohne eigene Schreibung dieses Fensters seit dem Fehlschlag kein erneutes Schreiben:
      // verhindert Endlosschleifen aus Schreibmeldung, Invalidierung und erneutem Laden.
      // Schreibungen anderer Fenster heben die Sperre nicht auf.
      if (gescheiterteWiederherstellung.get(kategorie) === importindexSchreibstand(kategorie))
        throw lesefehler;
      await synchronisiereEineDatei(dateinameFuerKategorie(kategorie));
      try {
        return await leseLokal(kategorie);
      } catch (e) {
        gescheiterteWiederherstellung.set(kategorie, importindexSchreibstand(kategorie));
        throw e;
      }
    } catch (e) {
      throw new ImportindexFormatFehler(
        `Importindex ${kategorie} ist auch nach Wiederherstellung nicht lesbar: ${e instanceof Error ? e.message : String(e)}`,
        { cause: e },
      );
    }
  }
  try {
    await synchronisiereEineDatei(dateinameFuerKategorie(kategorie));
  } catch {
    // Optionaler Bundlefehler macht den bereits geprüften Bestand nicht unlesbar.
    return lokal;
  }
  return leseLokal(kategorie, lokal);
}

/** Rohbestand und gültige Arbeitsgrundlage gemeinsam lesen: auch defekte Bestände
 * müssen vor Speicherbeginn exakt mit dem damals gelesenen Snapshot übereinstimmen. */
export async function leseImportindexAbgleichsSnapshot(
  kategorie: ImportindexKategorie,
): Promise<{ xml: string; bestand: string | null }> {
  let bestand: string | null = null;
  try {
    bestand = await appDatenLesen(importindexAppDataPfad(dateinameFuerKategorie(kategorie)));
  } catch {
    /* fehlender oder unlesbarer Bestand */
  }
  if (bestand !== null) {
    try {
      validiereImportindex(bestand, kategorie);
      return { xml: bestand, bestand };
    } catch {
      /* Standard nur im Arbeitsspeicher verwenden */
    }
  }
  return { xml: await leseBundleImportindex(kategorie), bestand };
}

/** Liefert Quellenfehler als Diagnosen, ohne Nachbereitungsbanner anzuzeigen. */
export async function leseReferenzVerzeichnis(
  quelle: ReferenzQuelle,
  leseRessource?: (pfad: string) => Promise<string>,
): Promise<VerzeichnisErgebnis> {
  if (quelle === NORMGEBER_EU) return leseEuropaVerzeichnisMitDiagnosen(leseRessource);
  try {
    const eintraege = leseRessource
      ? eintraegeAusImportindex(
          validiereImportindex(
            await leseRessource(`resources/importindizes/${quelle}.xml`),
            quelle,
          ),
        )
      : await leseImportindexEintraege(quelle);
    return { eintraege, fehler: [] };
  } catch (e) {
    return {
      eintraege: [],
      fehler: [{ quelle, meldung: e instanceof Error ? e.message : String(e) }],
    };
  }
}
