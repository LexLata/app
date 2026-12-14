// Erstellt bereinigte Ergebnisdaten für Staging und Laufberichte.
import type { EuFassung } from '@/lib/domain/gesetz/euFassungsvertrag';
import type { ImportindexKategorie } from '@/lib/domain/gesetz/normgeber';
import type { bestimmeGesetzesstand } from './cloudGesetzesstand';
import { datenbankGesetzespfad } from '@/lib/import/intern/datenbankvertrag/datenbankvertrag.index';
import { pruefeCloudPlausibilitaet } from './cloudPlausibilitaet';
import {
  QUANTLAW_ORIGINALFEHLERARTEN,
  type QuantlawOriginalfehlerArt,
} from './bund-quelle/bund-quelle.index';

type Plausibilitaetsbefund = ReturnType<typeof pruefeCloudPlausibilitaet>;
type Vorschlag = Awaited<ReturnType<typeof bestimmeGesetzesstand>>;
type Erfolg = Exclude<Vorschlag, { art: 'fehler' }>;
type Metadaten = Erfolg['zeitangaben'] & { stichtag?: string };
type Auffaellig = Omit<Extract<Erfolg, { xml: string }>, 'art'> & {
  art: 'auffaellig';
  plausibilitaet: Plausibilitaetsbefund;
};
type BewerteterErfolg = (Erfolg & { plausibilitaet?: Plausibilitaetsbefund }) | Auffaellig;
/** Typisierter Archivbefund; Meldungen entstehen erst bei der Berichtsbildung. */
export interface Archivfehler {
  art: QuantlawOriginalfehlerArt;
  abrufkennung: string;
}
export type CloudGesetzesstand =
  (Extract<Vorschlag, { art: 'fehler' }> & { archivfehler?: Archivfehler }) | BewerteterErfolg;
type Ergebnis = CloudGesetzesstand | { art: 'nicht-verfuegbar'; meldung: string };

export function bewerteCloudGesetzesstand(vorschlag: Erfolg, altXML?: string): BewerteterErfolg {
  if (vorschlag.art !== 'geaendert' || altXML === undefined) return vorschlag;
  const plausibilitaet = pruefeCloudPlausibilitaet(altXML, vorschlag.xml);
  return plausibilitaet.gruende.length
    ? { ...vorschlag, art: 'auffaellig', plausibilitaet }
    : { ...vorschlag, plausibilitaet };
}

const QUELLENOEFFNUNG = 'Die Bundesquelle konnte nicht geöffnet oder bestätigt werden.';
const IMPORTINDEXFEHLER: Record<string, string> = {
  uebersicht: 'Quellenübersicht konnte nicht verarbeitet werden.',
  leer: 'Die Quelle lieferte eine leere Liste.',
  dokument: 'Ein Quelldokument konnte nicht verarbeitet werden.',
  abbruch: 'Quellenabruf wurde abgebrochen.',
  verbindung: 'Quelle konnte nicht erreicht werden.',
  antwort: 'Quellenantwort konnte nicht verarbeitet werden.',
  seitenfolge: 'Seitennavigation der Quelle war inkonsistent.',
  unvollstaendig: 'Die Quelle lieferte eine unvollständige Liste.',
  toc: 'Das Inhaltsverzeichnis der Quelle ist ungültig.',
  metadaten: 'Kurztitel konnten nicht aus den Originalen bestimmt werden.',
  grundbestand: 'Grundbestandstitel wären nicht mehr eindeutig auflösbar.',
  quelle: QUELLENOEFFNUNG,
  aeltererQuellenstand: 'Der Quellenstand ist älter als der bestehende Importindex.',
  http: 'Quelle meldete einen HTTP-Fehler.',
};
const ZUORDNUNGSANLAESSE = ['neu', 'geaendert', 'mehrdeutig'];
const ZUORDNUNGSFEHLER = [
  'http',
  'verbindung',
  'zip',
  'metadaten',
  'identitaet',
  'kurztitel',
  'fehlt',
  'mehrdeutig',
  'unsicher',
  'groesse',
];

function text(wert: unknown) {
  return typeof wert === 'string' && wert.length <= 1000 ? wert : undefined;
}

function texte(wert: unknown) {
  return Array.isArray(wert) ? wert.flatMap((eintrag) => text(eintrag) ?? []) : [];
}

function istObjekt(wert: unknown): wert is Readonly<Record<string, unknown>> {
  return typeof wert === 'object' && wert !== null;
}

function liste(wert: unknown): Readonly<Record<string, unknown>>[] {
  const eintraege: readonly unknown[] = Array.isArray(wert) ? wert : [];
  return eintraege.flatMap((eintrag): Readonly<Record<string, unknown>>[] =>
    istObjekt(eintrag) ? [eintrag] : [],
  );
}

/** Einzeldiagnosen der Bundes-Importindexerstellung; nur geprüfte Felder, keine Quelltexte. */
function importindexdetails(art: string, fehler: Readonly<Record<string, unknown>>) {
  if (art === 'metadaten') {
    const zuordnungen = liste(fehler.zuordnungen).flatMap((z) => {
      const abrufkennung = text(z.abrufkennung);
      const langtitel = text(z.langtitel);
      const anlass = ZUORDNUNGSANLAESSE.find((wert) => wert === z.anlass);
      const fehlerart = ZUORDNUNGSFEHLER.find((wert) => wert === z.fehlerart);
      if (!abrufkennung || langtitel === undefined || !anlass || !fehlerart) return [];
      const status = fehlerart === 'http' ? httpStatus(z.status) : undefined;
      return [{ abrufkennung, langtitel, anlass, fehlerart, ...(status && { status: +status }) }];
    });
    return { zuordnungen };
  }
  if (art === 'grundbestand') {
    const konflikte = liste(fehler.konflikte).flatMap((k) => {
      const kurztitel = text(k.kurztitel);
      return kurztitel ? [{ kurztitel, bisher: texte(k.bisher), neu: texte(k.neu) }] : [];
    });
    return { konflikte };
  }
  return {};
}
/** Gesetzbezogene Fehler des QuantLaw-Archivs (siehe bund-quelle). */
const ARCHIVFEHLER: Record<QuantlawOriginalfehlerArt, string> = {
  fehlt: 'Das Original fehlt im Quellarchiv.',
  mehrdeutig: 'Das Original ist im Quellarchiv nicht eindeutig.',
  unsicher: 'Das Original im Quellarchiv ist keine reguläre Datei.',
  groesse: 'Das Original im Quellarchiv überschreitet die Dateigrößengrenze.',
  toc: 'Die Abrufkennung fehlt im Inhaltsverzeichnis des Quellarchivs.',
  identitaet: 'Das Original im Quellarchiv passt nicht zur Abrufkennung.',
  kurztitel: 'Der Kurztitel des Importindex passt nicht zum Original im Quellarchiv.',
};

/** Prüft einen gespeicherten Archivbefund strukturell; Klassifikation ohne Meldungstext. */
export function beschreibeArchivfehler(wert: unknown) {
  if (!istObjekt(wert)) return undefined;
  const art = QUANTLAW_ORIGINALFEHLERARTEN.find((zulaessig) => zulaessig === wert.art);
  const abrufkennung = text(wert.abrufkennung);
  if (!art || !abrufkennung || !/^[\w%-]{1,200}$/u.test(abrufkennung)) return undefined;
  return {
    kategorie: 'quellarchiv',
    meldung: ARCHIVFEHLER[art],
    archivfehler: { art, abrufkennung },
  };
}
const VERARBEITUNG = {
  kategorie: 'verarbeitung',
  meldung: 'Quelle konnte nicht geladen oder verarbeitet werden.',
};

function httpStatus(wert: unknown) {
  const status = typeof wert === 'string' ? wert.match(/\bHTTP ([1-5]\d\d)\b/u)?.[1] : wert;
  return typeof status === 'number' || typeof status === 'string'
    ? /^[1-5]\d\d$/u.exec(String(status))?.[0]
    : undefined;
}

function beschreibeImportindexfehler(fehler: Readonly<Record<string, unknown>>) {
  const art = typeof fehler.art === 'string' ? fehler.art : '';
  const meldung = Object.hasOwn(IMPORTINDEXFEHLER, art) ? IMPORTINDEXFEHLER[art] : undefined;
  if (!meldung) return VERARBEITUNG;
  const status = art === 'http' ? httpStatus(fehler.status) : undefined;
  return {
    kategorie: art,
    meldung: status ? meldung.replace(/\.$/u, ` (HTTP ${status}).`) : meldung,
    ...importindexdetails(art, fehler),
  };
}

/** Einzige Quelle bereinigter Fehlertexte für Staging und Laufbericht. Bereinigte Texte
 * ergeben bei erneuter Beschreibung dieselbe Kategorie und Meldung. */
export function beschreibeFehler(fehler: string | Readonly<Record<string, unknown>>) {
  if (typeof fehler !== 'string') return beschreibeImportindexfehler(fehler);
  const status = httpStatus(fehler);
  if (/Erwägungsgründe.*Original/u.test(fehler)) {
    return {
      kategorie: 'erwaegungsgruende',
      meldung: status
        ? `Erwägungsgründe aus dem Original fehlen (HTTP ${status}).`
        : 'Erwägungsgründe aus dem Original fehlen oder konnten nicht ergänzt werden.',
    };
  }
  if (/^Bundesquelle \(/u.test(fehler) || fehler === QUELLENOEFFNUNG)
    return { kategorie: 'quellenoeffnung', meldung: QUELLENOEFFNUNG };
  if (status)
    return { kategorie: 'quellenabruf', meldung: `Quellenabruf fehlgeschlagen (HTTP ${status}).` };
  const befunde = [
    [/Abrufkennung/u, 'zuordnung', 'Keine eindeutige oder gültige Abrufkennung.'],
    [/ZIP|Archiv/u, 'archiv', 'ZIP konnte nicht abgerufen oder entpackt werden.'],
    [/Unzulässige Navigation/u, 'quellenabruf', 'Unzulässige Navigation beim Quellenabruf.'],
    [/Timeout/u, 'quellenabruf', 'Timeout beim Quellenabruf.'],
    [/Stichtag|Konsolidierungskennung|Fassungsangabe/u, 'fassung', 'Ungültige Fassungsangabe.'],
  ] as const;
  const befund = befunde.find(([muster]) => muster.test(fehler));
  return befund ? { kategorie: befund[1], meldung: befund[2] } : VERARBEITUNG;
}

function fehlerfelder(befund: { kategorie: string; meldung: string; archivfehler?: Archivfehler }) {
  const { kategorie, meldung, archivfehler } = befund;
  return { fehlerkategorie: kategorie, meldung, ...(archivfehler && { archivfehler }) };
}

export function cloudGesetzesergebnis(
  normgeber: ImportindexKategorie,
  kurztitel: string,
  ergebnis: Ergebnis,
  alt?: Metadaten,
  fassung?: EuFassung,
  neu?: Metadaten,
) {
  const kopf = {
    normgeber,
    kurztitel,
    ...(fassung ? { fassung } : {}),
    art: ergebnis.art,
    ...(alt && {
      alt: {
        quellabrufzeit: alt.quellabrufzeit,
        letzteNeuerung: alt.letzteNeuerung,
        stichtag: alt.stichtag,
      },
    }),
  };
  if ('meldung' in ergebnis) {
    return {
      ...kopf,
      ...(ergebnis.art === 'fehler'
        ? fehlerfelder(
            ('archivfehler' in ergebnis && beschreibeArchivfehler(ergebnis.archivfehler)) ||
              beschreibeFehler(ergebnis.meldung),
          )
        : { meldung: 'Die Quelle stellt diese Fassung derzeit nicht bereit.' }),
    };
  }
  const { quellabrufzeit, letzteNeuerung } = ergebnis.zeitangaben;
  return {
    ...kopf,
    neu: { quellabrufzeit, letzteNeuerung, stichtag: neu?.stichtag },
    ...('xml' in ergebnis && { datei: datenbankGesetzespfad(normgeber, kurztitel, fassung) }),
    ...('plausibilitaet' in ergebnis && { plausibilitaet: ergebnis.plausibilitaet }),
  };
}

export type CloudGesetzesergebnis = ReturnType<typeof cloudGesetzesergebnis>;
