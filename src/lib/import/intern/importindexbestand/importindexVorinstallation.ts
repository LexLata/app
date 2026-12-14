// importindexVorinstallation.ts
// Prüft Bundle-Standards vor jeder Installation und entscheidet unter Schreibkoordination.
import { meldeImportindexGeschrieben } from './importindexAenderung';

import { NORMGEBER_DE_BUND, NORMGEBER_DE_BW, NORMGEBER_EU } from '@/lib/domain/gesetz/normgeber';
import { readTextFile } from '@tauri-apps/plugin-fs';
import { ressourcenPfad as resolveResource } from '@/lib/plattform/dateipfade';
import { sicherstelleOrdner, appDatenSchreiben } from '@/lib/persistenz/kern/kern.index';
import {
  importindexAppDataPfad,
  leseImportindexRohbestand,
  setzeHerkunft,
} from './importindexErstellung.persistenz';
import {
  validiereImportindex,
  pruefeVorhandenenImportindex,
  kategorieFuerDateiname,
  dateinameFuerKategorie,
} from './importindexValidierung';
import { mitImportindexSchreibabschnitt } from './importindexSchreibkoordination';
import type { ImportindexKategorie } from './importindexErstellungSteuerung';

export async function leseBundleImportindex(kategorie: ImportindexKategorie): Promise<string> {
  return (await leseGeprueftenBundleImportindex(kategorie)).xml;
}

async function leseGeprueftenBundleImportindex(kategorie: ImportindexKategorie) {
  const name = dateinameFuerKategorie(kategorie);
  const xml = await readTextFile(await resolveResource(`resources/importindizes/${name}`));
  return { xml, ...validiereImportindex(xml, kategorie) };
}

/** Fehler des Abgleichs einer einzelnen Importindexquelle. */
export interface ImportindexQuellenfehler {
  kategorie: ImportindexKategorie;
  ursache: unknown;
}

/** Ergebnis des Startabgleichs: alle Quellen abgeglichen, nutzbarer Teilbestand
 * (die übrigen Quellen sind abgeglichen) oder keine Quelle abgeglichen. */
export type ImportindexStartabgleich =
  | { art: 'vollstaendig' }
  | { art: 'teilweise' | 'fehlgeschlagen'; fehler: ImportindexQuellenfehler[] };

const STARTKATEGORIEN = [NORMGEBER_DE_BUND, NORMGEBER_DE_BW, NORMGEBER_EU] as const;

/** Gleicht jede der angegebenen Quellen (Standard: alle) einzeln ab; ein Quellenfehler
 * verhindert nicht die übrigen. Nicht angegebene Quellen gelten als bereits abgeglichen.
 * Wirft nicht. */
export async function synchronisiereStartupImportindizes(
  kategorien: readonly ImportindexKategorie[] = STARTKATEGORIEN,
): Promise<ImportindexStartabgleich> {
  const fehler: ImportindexQuellenfehler[] = [];
  for (const kategorie of kategorien) {
    try {
      await synchronisiereEineDatei(dateinameFuerKategorie(kategorie));
    } catch (ursache) {
      console.error(
        `Vorinstallierter Importindex ${kategorie} konnte nicht abgeglichen werden:`,
        ursache,
      );
      fehler.push({ kategorie, ursache });
    }
  }
  if (!fehler.length) return { art: 'vollstaendig' };
  return { art: fehler.length < STARTKATEGORIEN.length ? 'teilweise' : 'fehlgeschlagen', fehler };
}

let startabgleich: Promise<ImportindexStartabgleich> | undefined;
/** Im App-Kontext noch nicht erfolgreich abgeglichene Quellen. */
let offeneKategorien: readonly ImportindexKategorie[] = STARTKATEGORIEN;

/** Gemeinsamer Startabgleich je App-Kontext für Start und Bedarf: Ein laufender Versuch
 * und ein vollständiges Ergebnis werden geteilt; nach Teil- oder Fehlschlag versucht der
 * nächste Aufruf nur die fehlgeschlagenen Quellen erneut. Wirft nicht. */
export function bereiteImportindizesVor(): Promise<ImportindexStartabgleich> {
  if (startabgleich) return startabgleich;
  const versuch = synchronisiereStartupImportindizes(offeneKategorien);
  startabgleich = versuch;
  void versuch.then((ergebnis) => {
    if (startabgleich !== versuch) return;
    offeneKategorien =
      ergebnis.art === 'vollstaendig' ? [] : ergebnis.fehler.map((f) => f.kategorie);
    if (ergebnis.art !== 'vollstaendig') startabgleich = undefined;
  });
  return versuch;
}

/** Automatischer Abgleich liest den aktuellen Bestand erst unter der appweiten Koordination. */
export async function synchronisiereEineDatei(dateiname: string): Promise<void> {
  const kategorie = kategorieFuerDateiname(dateiname);
  const bundle = await leseGeprueftenBundleImportindex(kategorie);
  const bundleZeit = bundle.quellabrufzeit;
  await mitImportindexSchreibabschnitt(kategorie, async (token) => {
    const rohbestand = await leseImportindexRohbestand(importindexAppDataPfad(dateiname));
    const aktuell = pruefeVorhandenenImportindex(rohbestand, kategorie);
    if (aktuell && aktuell.quellabrufzeit >= bundleZeit) return;
    await schreibeStandard(kategorie, bundle.xml, token);
  });
}

/** Expliziter Auftrag ersetzt bedingungslos, aber ausschließlich durch gültiges XML. */
export async function stelleStandardWieder(kategorie: ImportindexKategorie): Promise<void> {
  const bundle = await leseBundleImportindex(kategorie);
  await mitImportindexSchreibabschnitt(kategorie, (token) =>
    schreibeStandard(kategorie, bundle, token),
  );
}

async function schreibeStandard(
  kategorie: ImportindexKategorie,
  xml: string,
  token: string,
): Promise<void> {
  await sicherstelleOrdner('importindizes');
  await appDatenSchreiben(
    importindexAppDataPfad(dateinameFuerKategorie(kategorie)),
    setzeHerkunft(xml, 'standard'),
    token,
  );
  meldeImportindexGeschrieben(kategorie);
}
