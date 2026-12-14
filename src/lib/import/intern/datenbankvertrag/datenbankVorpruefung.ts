// Prüft den aktiven Repository-Bestand anhand gelesener Pfade und GesetzesXMLs.
import { kurztitelVergleichsform } from '@/lib/domain/gesetz/kurztitelVergleich';
import { gesetzesreferenzSchluessel } from '@/lib/domain/gesetz/gesetzesreferenz';
import {
  hatImportindex,
  NORMGEBER_EU,
  IMPORTINDEX_KATEGORIEN,
  type ImportindexKategorie,
} from '@/lib/domain/gesetz/normgeber';
import type { DatenbankangebotEU, Datenbankindex } from './datenbankindex';
import { datenbankGesetzespfad, datenbankImportindexpfad } from './datenbankpfade';
import { liesDatenbankGesetzesdatei } from './datenbankGesetzesdatei';
import type { Grundbestand } from './grundbestandLesen';

interface Bestandsdatei {
  pfad: string;
  /** Für aktive Gesetzesdateien erforderlich. */
  xml?: string;
}

function bestandsfehler(pfad: string, ursache: string): never {
  throw new Error(`Datenbankbestand: ${pfad}: ${ursache}`);
}

function aktiveBestandsdateien(dateien: readonly Bestandsdatei[]): Map<string, Bestandsdatei> {
  const bestand = new Map<string, Bestandsdatei>();
  for (const datei of dateien) {
    const vergleichspfad = kurztitelVergleichsform(datei.pfad);
    const ordner = vergleichspfad.split('/')[0] ?? '';
    if (!hatImportindex(ordner) && ordner !== 'importindizes') continue;
    if (bestand.has(vergleichspfad)) bestandsfehler(datei.pfad, 'Doppelter Dateipfad.');
    bestand.set(vergleichspfad, datei);
  }
  return bestand;
}

function gleicherGesetzespfad(
  gesetz: Datenbankindex['gesetze'][number],
  solltitel: string,
  fassung?: DatenbankangebotEU['fassung'],
) {
  const { normgeber, kurztitel } = gesetz;
  const pfad = datenbankGesetzespfad(normgeber, kurztitel, fassung);
  if (pfad !== datenbankGesetzespfad(normgeber, solltitel, fassung))
    bestandsfehler(
      pfad,
      `Kurztitel im Grundbestand („${solltitel}“) ergibt einen anderen Dateipfad.`,
    );
  return pfad;
}

function pruefeAngebotsdatei(
  pfad: string,
  xml: string | undefined,
  gesetz: Datenbankindex['gesetze'][number],
  angebot: { letzteNeuerung: Date },
  eu?: DatenbankangebotEU,
): void {
  if (xml === undefined) bestandsfehler(pfad, 'GesetzesXML fehlt.');
  const stand = liesDatenbankGesetzesdatei(xml, pfad, gesetz, eu?.fassung);
  if (stand.letzteNeuerung.getTime() !== angebot.letzteNeuerung.getTime())
    bestandsfehler(pfad, 'Letzte Neuerung stimmt nicht mit dem Index überein.');
  if (stand.stichtag !== eu?.stichtag)
    bestandsfehler(pfad, 'Stichtag entspricht dem Fassungsangebot im Index nicht.');
}

/** Prüft Indexangebote und vorhandene Dateien; noch nie erzeugte Soll-Gesetze dürfen fehlen. */
export function pruefeDatenbankbestand(
  grundbestand: Grundbestand,
  index: Datenbankindex,
  dateien: readonly Bestandsdatei[],
  bootstrapImportindizes: readonly ImportindexKategorie[] = [],
): void {
  const soll = new Map(
    IMPORTINDEX_KATEGORIEN.flatMap((normgeber) =>
      (grundbestand.gesetze[normgeber] ?? []).map(
        (kurztitel) => [gesetzesreferenzSchluessel({ normgeber, kurztitel }), kurztitel] as const,
      ),
    ),
  );
  const bestand = aktiveBestandsdateien(dateien);

  function entnehmeDatei(pfad: string, pflicht: boolean): Bestandsdatei | undefined {
    const vergleichspfad = kurztitelVergleichsform(pfad);
    const datei = bestand.get(vergleichspfad);
    if (datei?.pfad !== pfad) {
      if (datei || pflicht) bestandsfehler(pfad, 'Indexdatei fehlt unter dem vorgesehenen Pfad.');
      return undefined;
    }
    bestand.delete(vergleichspfad);
    return datei;
  }

  for (const gesetz of index.gesetze) {
    const referenz = gesetzesreferenzSchluessel(gesetz);
    const solltitel = soll.get(referenz);
    if (solltitel === undefined)
      bestandsfehler(
        gesetz.kurztitel,
        `Indexeintrag für ${gesetz.normgeber} fehlt im Grundbestand.`,
      );
    const angebote = gesetz.normgeber === NORMGEBER_EU ? gesetz.angebote : [gesetz];
    for (const angebot of angebote) {
      const eu = 'fassung' in angebot ? angebot : undefined;
      const pfad = gleicherGesetzespfad(gesetz, solltitel, eu?.fassung);
      pruefeAngebotsdatei(pfad, entnehmeDatei(pfad, true)?.xml, gesetz, angebot, eu);
    }
  }
  for (const { normgeber } of index.importindizes)
    entnehmeDatei(datenbankImportindexpfad(normgeber), true);
  for (const normgeber of bootstrapImportindizes)
    entnehmeDatei(datenbankImportindexpfad(normgeber), false);
  for (const { pfad } of bestand.values()) {
    bestandsfehler(pfad, 'Datei ohne zugehörigen Indexeintrag oder unzulässiger Dateipfad.');
  }
}
