// Download eines einzelnen Angebots unter Verwendung des Indexsnapshots des Vorgangs.
import { parseGesetzesXML } from '@/lib/darstellung/darstellung.index';
import type { EuFassung } from '@/lib/domain/gesetz/euFassungsvertrag';
import type { Gesetzesreferenz } from '@/lib/domain/gesetz/gesetzTypes';
import { istGleichesGesetz } from '@/lib/domain/gesetz/gesetzesreferenz';
import { NORMGEBER_EU, type ImportindexKategorie } from '@/lib/domain/gesetz/normgeber';
import {
  appPruefzeitpunkt,
  datenbankGesetzespfad,
  datenbankImportindexpfad,
  liesDatenbankGesetzesdatei,
  type Datenbankindex,
} from '@/lib/import/intern/datenbankvertrag/datenbankvertrag.index';
import { validiereCloudImportindex } from '@/lib/import/intern/importindexbestand/importindexbestand.index';
import type { ImportFehler } from '@/lib/import/intern/importvertrag.types';
import { AktualisierungAbgebrochen } from '@/lib/import/intern/quellenabruf/quellenabruf.index';
import { DatenbankHttpFehler, ladeDatenbankXML } from './datenbankHttp';
import { rufeDatenbankindexAb } from './datenbankindexZugriff';

interface Dateistand {
  letzteNeuerung: Date;
  stichtag?: string;
}

interface Angebot extends Dateistand {
  pfad: string;
  quellabrufzeit: Date;
}

type Dateifehler =
  | { art: 'abbruch' }
  | { art: 'http'; status: number }
  | { art: 'abruf' | 'ungueltig' | 'inkonsistent'; meldung: string }
  | {
      art: 'erneuter_indexabruf';
      fehler: Extract<
        Awaited<ReturnType<typeof rufeDatenbankindexAb>>,
        { art: 'fehler' }
      >['fehler'];
    };

type Datenbankdatei =
  | { art: 'nicht_verfuegbar' }
  | { art: 'geladen'; xml: string; quellabrufzeit: Date; letzteNeuerung: Date }
  | { art: 'fehler'; fehler: Dateifehler };

export function findeDatenbankGesetzesangebot(
  index: Datenbankindex,
  referenz: Gesetzesreferenz,
  fassung?: EuFassung,
): Angebot | undefined {
  const gesetz = index.gesetze.find((eintrag) => istGleichesGesetz(eintrag, referenz));
  if (!gesetz) return undefined;
  const angebot =
    gesetz.normgeber === NORMGEBER_EU
      ? gesetz.angebote.find((eintrag) => eintrag.fassung === fassung)
      : fassung === undefined
        ? gesetz
        : undefined;
  if (!angebot) return undefined;
  return { ...angebot, pfad: datenbankGesetzespfad(gesetz.normgeber, gesetz.kurztitel, fassung) };
}

/** Alle Angebote einer Referenz im Snapshot; für EU je Fassungsart, sonst höchstens eines
 * (`fassung` dann `undefined`). Keine Auswahl oder Rangfolge. */
export function findeDatenbankGesetzesangebote(
  index: Datenbankindex,
  referenz: Gesetzesreferenz,
): (Angebot & { fassung?: EuFassung })[] {
  const gesetz = index.gesetze.find((eintrag) => istGleichesGesetz(eintrag, referenz));
  if (!gesetz) return [];
  const fassungen =
    gesetz.normgeber === NORMGEBER_EU ? gesetz.angebote.map((a) => a.fassung) : [undefined];
  return fassungen.flatMap((fassung) => {
    const angebot = findeDatenbankGesetzesangebot(index, referenz, fassung);
    return angebot ? [{ ...angebot, fassung }] : [];
  });
}

function importindexangebot(
  index: Datenbankindex,
  normgeber: ImportindexKategorie,
): Angebot | undefined {
  const angebot = index.importindizes.find((eintrag) => eintrag.normgeber === normgeber);
  return angebot && { ...angebot, pfad: datenbankImportindexpfad(normgeber) };
}

async function ladeAngebot(
  index: Datenbankindex,
  sucheAngebot: (index: Datenbankindex) => Angebot | undefined,
  liesDateistand: (xml: string, pfad: string) => Dateistand,
  signal?: AbortSignal,
): Promise<Datenbankdatei> {
  const angebot = sucheAngebot(index);
  if (!angebot) return { art: 'nicht_verfuegbar' };
  let xml;
  try {
    xml = await ladeDatenbankXML(angebot.pfad, signal);
  } catch (ursache) {
    if (ursache instanceof AktualisierungAbgebrochen)
      return { art: 'fehler', fehler: { art: 'abbruch' } };
    if (ursache instanceof DatenbankHttpFehler)
      return { art: 'fehler', fehler: { art: 'http', status: ursache.status } };
    return { art: 'fehler', fehler: { art: 'abruf', meldung: String(ursache) } };
  }
  let datei;
  try {
    datei = liesDateistand(xml, angebot.pfad);
    if (datei.letzteNeuerung > appPruefzeitpunkt())
      throw new Error('Letzte Neuerung liegt in der Zukunft.');
  } catch (ursache) {
    return { art: 'fehler', fehler: { art: 'ungueltig', meldung: String(ursache) } };
  }
  const bestaetigung = await bestaetigeAngebot(angebot, datei, sucheAngebot, signal);
  if (bestaetigung.art === 'fehler') return bestaetigung;
  if (signal?.aborted) return { art: 'fehler', fehler: { art: 'abbruch' } };
  const { quellabrufzeit, letzteNeuerung } = bestaetigung.angebot;
  return { art: 'geladen', xml, quellabrufzeit, letzteNeuerung };
}

async function bestaetigeAngebot(
  angebot: Angebot,
  datei: Dateistand,
  sucheAngebot: (index: Datenbankindex) => Angebot | undefined,
  signal?: AbortSignal,
): Promise<{ art: 'bestaetigt'; angebot: Angebot } | Extract<Datenbankdatei, { art: 'fehler' }>> {
  let bestaetigung: Angebot | undefined = angebot;
  if (datei.letzteNeuerung > angebot.letzteNeuerung) {
    const abruf = await rufeDatenbankindexAb(signal);
    if (abruf.art === 'fehler') {
      if (abruf.fehler.art === 'abbruch') return { art: 'fehler', fehler: abruf.fehler };
      return { art: 'fehler', fehler: { art: 'erneuter_indexabruf', fehler: abruf.fehler } };
    }
    bestaetigung = sucheAngebot(abruf.index);
  }
  if (
    !bestaetigung ||
    bestaetigung.pfad !== angebot.pfad ||
    bestaetigung.letzteNeuerung.getTime() !== datei.letzteNeuerung.getTime() ||
    bestaetigung.stichtag !== datei.stichtag
  ) {
    return {
      art: 'fehler',
      fehler: {
        art: 'inkonsistent',
        meldung:
          'Angebot, Stichtag oder letzte Neuerung stimmen nicht mit der geladenen Datei überein.',
      },
    };
  }
  return { art: 'bestaetigt', angebot: bestaetigung };
}

/** Lädt die angebotene Fassung und bestätigt ihre Q/N. Fehlt das Angebot, erfolgt kein Abruf. */
export function ladeDatenbankGesetz(
  index: Datenbankindex,
  referenz: Gesetzesreferenz,
  fassung?: EuFassung,
  signal?: AbortSignal,
): Promise<Datenbankdatei> {
  return ladeAngebot(
    index,
    (snapshot) => findeDatenbankGesetzesangebot(snapshot, referenz, fassung),
    (xml, pfad) => {
      const stand = liesDatenbankGesetzesdatei(xml, pfad, referenz, fassung, true);
      const gesetz = parseGesetzesXML(xml);
      if (!gesetz?.elemente.some(({ typ }) => typ === 'norm')) {
        throw new Error('GesetzesXML enthält keine lesbare Norm.');
      }
      return stand;
    },
    signal,
  );
}

/** Lädt den angebotenen Importindex und bestätigt seine Q/N vor der weiteren Verarbeitung. */
export function ladeDatenbankImportindex(
  index: Datenbankindex,
  normgeber: ImportindexKategorie,
  signal?: AbortSignal,
): Promise<Datenbankdatei> {
  return ladeAngebot(
    index,
    (snapshot) => importindexangebot(snapshot, normgeber),
    (xml) => validiereCloudImportindex(xml, normgeber),
    signal,
  );
}

/** Abrufergebnis eines fehlgeschlagenen Datenbankdateiabrufs für die Abgleiche. */
export function datenbankabruffehlerErgebnis(
  fehler: Dateifehler,
): { art: 'abgebrochen' } | { art: 'fehler'; fehler: ImportFehler } {
  const importfehler = alsImportfehler(fehler);
  return importfehler === 'abbruch'
    ? { art: 'abgebrochen' }
    : { art: 'fehler', fehler: importfehler };
}

function alsImportfehler(fehler: Dateifehler): ImportFehler | 'abbruch' {
  switch (fehler.art) {
    case 'abbruch':
      return 'abbruch';
    case 'ungueltig':
    case 'inkonsistent':
      return { grund: 'format', meldung: fehler.meldung };
    case 'abruf':
      return { grund: 'download', meldung: fehler.meldung };
    case 'http':
      return {
        grund: 'download',
        meldung: `Das Datenbankangebot konnte nicht geladen werden (HTTP ${fehler.status}).`,
      };
    case 'erneuter_indexabruf':
      return {
        grund: 'download',
        meldung: 'Der Datenbankindex konnte nicht erneut geladen werden.',
      };
  }
}
