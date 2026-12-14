// Prüft die Fassungsangebote jedes EU-Basisakts mit gemeinsam genutzten Formex-Abrufen.
import { parseGesetzesXML } from '@/lib/darstellung/darstellung.index';
import { kurztitelVergleichsform } from '@/lib/domain/gesetz/kurztitelVergleich';
import type { EuFassung } from '@/lib/domain/gesetz/euFassungsvertrag';
import { NORMGEBER_EU } from '@/lib/domain/gesetz/normgeber';
import { bestimmeGesetzesstand } from './cloudGesetzesstand';
import {
  datenbankGesetzespfad,
  datenbankImportindexpfad,
  type Datenbankindex,
} from '@/lib/import/intern/datenbankvertrag/datenbankvertrag.index';
import {
  konvertiereEuKonsolidierung,
  konvertiereEuQuelle,
  ladeFormex,
  ladeKonsolidierungen,
  waehleKonsolidierung,
  type EuQuelle,
} from '@/lib/import/intern/eu/eu.index';
import { taggeGesetzesXMLMitKontext } from '@/lib/import/intern/gesetzesxml-nachbereitung/gesetzesxml-nachbereitung.index';
import {
  parseImportindex,
  ueberlagereEuImportangebote,
  type ImportindexSucheEintrag,
} from '@/lib/import/intern/importindexbestand/importindexbestand.index';
import { parallelMitLimit } from '@/lib/import/intern/quellenabruf/quellenabruf.index';
import {
  liesBestand,
  mitCloudReferenzen,
  pruefeSchreibschema,
  schreibeStaging,
  type CloudAuftrag,
  type CloudBestand,
  type CloudStagingAenderungen,
} from './cloudBestand';

import {
  bewerteCloudGesetzesstand,
  cloudGesetzesergebnis,
  type CloudGesetzesstand,
} from './cloudErgebnisse';

const normgeber = NORMGEBER_EU;
const KOMBINIERT = 'konsolidiert-mit-erwaegungsgruenden';
const FASSUNGEN = ['original', 'konsolidiert', KOMBINIERT] as const;
type Komponente = { quelle: EuQuelle; abrufbeginn: Date };
type Erfolg = Exclude<CloudGesetzesstand, { art: 'fehler' }>;
type Indexgesetz = Datenbankindex['gesetze'][number];
type Angebot = Extract<Indexgesetz, { normgeber: typeof NORMGEBER_EU }>['angebote'][number];
type Misserfolg = { art: 'fehler' | 'nicht-verfuegbar'; meldung: string };
type Ergebnis = Misserfolg | (Erfolg & { angebot: Angebot });
type Bezugskontext = Parameters<typeof taggeGesetzesXMLMitKontext>[3];

interface CloudEuAuftrag extends CloudAuftrag {
  signal?: AbortSignal;
  abrufen: typeof fetch;
  jetzt?: () => Date;
}

function altesGesetz(bestand: CloudBestand, kurztitel: string) {
  const alt = bestand.altNachTitel.get(kurztitelVergleichsform(kurztitel));
  return alt?.normgeber === normgeber ? alt : undefined;
}

async function verarbeiteFassung(
  bestand: CloudBestand,
  eintrag: ImportindexSucheEintrag,
  fassung: EuFassung,
  stichtag: string | undefined,
  xml: string,
  abrufbeginn: Date,
  jetzt: () => Date,
  nachbereiten: (xml: string) => Promise<string>,
): Promise<Ergebnis> {
  const { kurztitel } = eintrag;
  if (fassung !== 'original' && !stichtag) {
    return { art: 'fehler', meldung: 'Stichtag der Konsolidierung fehlt.' };
  }
  const alt = altesGesetz(bestand, kurztitel)?.angebote.find(
    (angebot) => angebot.fassung === fassung,
  );
  const altXML = bestand.dateien.get(datenbankGesetzespfad(normgeber, kurztitel, fassung));
  const ergebnis = await bestimmeGesetzesstand(
    xml,
    { normgeber, kurztitel },
    abrufbeginn,
    alt && altXML !== undefined ? { ...alt, xml: altXML } : undefined,
    {
      konvertieren: (xmlString) => ({ xmlString }),
      nachbereiten,
      parsen: parseGesetzesXML,
    },
    jetzt,
  );
  if (ergebnis.art === 'fehler') return ergebnis;
  if ('xml' in ergebnis) await pruefeSchreibschema(ergebnis.xml, bestand.schema);
  const angebot: Angebot =
    fassung !== 'original' && stichtag
      ? { fassung, stichtag, ...ergebnis.zeitangaben }
      : { fassung: 'original', ...ergebnis.zeitangaben };
  const bewertet = bewerteCloudGesetzesstand(ergebnis, altXML);
  return { ...bewertet, angebot };
}

async function ladeKomponente(
  basisCelex: string,
  fassung: 'original' | 'konsolidiert',
  abrufen: typeof fetch,
  jetzt: () => Date,
  signal?: AbortSignal,
): Promise<Komponente | Misserfolg> {
  let celex = basisCelex;
  let datum: string | undefined;
  if (fassung === 'konsolidiert') {
    const heute = jetzt().toISOString().slice(0, 10);
    const zeilen = await ladeKonsolidierungen(basisCelex, abrufen, signal);
    if ('fehler' in zeilen) return { art: 'fehler', meldung: zeilen.fehler.meldung };
    const aktuell = waehleKonsolidierung(zeilen, heute);
    if (!aktuell)
      return { art: 'nicht-verfuegbar', meldung: 'Keine aktuelle Konsolidierung verfügbar.' };
    ({ celex, datum } = aktuell);
    const kalendertag = new Date(`${datum}T00:00:00Z`);
    if (
      celex !== `0${basisCelex.slice(1)}-${datum.replaceAll('-', '')}` ||
      !Number.isFinite(kalendertag.getTime()) ||
      kalendertag.toISOString().slice(0, 10) !== datum
    ) {
      return { art: 'fehler', meldung: 'Cellar lieferte eine ungültige Konsolidierungskennung.' };
    }
  }
  signal?.throwIfAborted();
  const abrufbeginn = jetzt();
  const archiv = await ladeFormex(celex, abrufen, signal);
  if ('fehler' in archiv) return { art: 'fehler', meldung: archiv.fehler.meldung };
  if ('fehlt' in archiv)
    return { art: 'nicht-verfuegbar', meldung: 'Kein Formex-Archiv verfügbar.' };
  return {
    abrufbeginn,
    quelle: {
      archive: { [fassung]: archiv.zip },
      herkunft: { basisCelex, fassung, celex, datum, ergaenzung: 'nicht-noetig' },
    },
  };
}

interface ZuPruefendesGesetz {
  eintrag: ImportindexSucheEintrag;
  fassungen: Map<EuFassung, Ergebnis>;
}

async function verarbeiteKomponenten(
  bestand: CloudBestand,
  { eintrag, fassungen }: ZuPruefendesGesetz,
  original: Komponente | Misserfolg,
  konsolidiert: Komponente | Misserfolg,
  jetzt: () => Date,
  kontext: Bezugskontext,
  signal?: AbortSignal,
) {
  function nachbereiten(xml: string) {
    return taggeGesetzesXMLMitKontext(xml, eintrag.kurztitel, normgeber, kontext);
  }
  async function pruefe(fassung: EuFassung, arbeit: () => Ergebnis | Promise<Ergebnis>) {
    try {
      fassungen.set(fassung, await arbeit());
    } catch (fehler) {
      signal?.throwIfAborted();
      fassungen.set(fassung, {
        art: 'fehler',
        meldung: fehler instanceof Error ? fehler.message : String(fehler),
      });
    }
  }

  await pruefe('original', () => {
    if (!('quelle' in original)) return original;
    const { quelle, abrufbeginn } = original;
    const konvertiert = konvertiereEuQuelle(eintrag, quelle, abrufbeginn);
    if ('fehler' in konvertiert) return { art: 'fehler', meldung: konvertiert.fehler.meldung };
    return verarbeiteFassung(
      bestand,
      eintrag,
      'original',
      undefined,
      konvertiert.xml,
      abrufbeginn,
      jetzt,
      nachbereiten,
    );
  });
  signal?.throwIfAborted();
  if (!('quelle' in konsolidiert)) {
    fassungen.set('konsolidiert', konsolidiert);
    fassungen.set(KOMBINIERT, konsolidiert);
    return;
  }

  const { quelle, abrufbeginn } = konsolidiert;
  const stichtag = quelle.herkunft.datum;
  let konvertiert: ReturnType<typeof konvertiereEuKonsolidierung> | undefined;
  let nachbereitet: Promise<string> | undefined;
  const gemeinsameNachbereitung = (xml: string) => (nachbereitet ??= nachbereiten(xml));
  await pruefe('konsolidiert', () => {
    konvertiert = konvertiereEuKonsolidierung(eintrag, quelle, abrufbeginn);
    if ('fehler' in konvertiert) return { art: 'fehler', meldung: konvertiert.fehler.meldung };
    return verarbeiteFassung(
      bestand,
      eintrag,
      'konsolidiert',
      stichtag,
      konvertiert.xml,
      abrufbeginn,
      jetzt,
      gemeinsameNachbereitung,
    );
  });
  await pruefe(KOMBINIERT, () => {
    if (!konvertiert || 'fehler' in konvertiert) {
      const basis = fassungen.get('konsolidiert');
      return {
        art: 'fehler',
        meldung:
          basis && 'meldung' in basis
            ? basis.meldung
            : 'Konsolidierung konnte nicht erzeugt werden.',
      };
    }
    if (!konvertiert.brauchtErgaenzung) {
      return verarbeiteFassung(
        bestand,
        eintrag,
        KOMBINIERT,
        stichtag,
        konvertiert.xml,
        abrufbeginn,
        jetzt,
        gemeinsameNachbereitung,
      );
    }
    if (!('quelle' in original)) {
      return {
        art: original.art,
        meldung: `Erwägungsgründe aus dem Original fehlen: ${original.meldung}`,
      };
    }
    const originalArchiv = original.quelle.archive.original;
    if (!originalArchiv) {
      return { art: 'fehler', meldung: 'Erwägungsgründe fehlen: Kein Formex-Original vorhanden.' };
    }
    // Bei Ergänzung gilt der Beginn des ältesten benötigten Quellenabrufs für Q und für neues N.
    const gemeinsam = original.abrufbeginn < abrufbeginn ? original.abrufbeginn : abrufbeginn;
    const ergaenzt = konvertiert.mitErwaegungsgruenden(originalArchiv, gemeinsam);
    if ('keineErwaegungsgruende' in ergaenzt) {
      return {
        art: 'nicht-verfuegbar',
        meldung: 'Das Original enthält keine Erwägungsgründe.',
      };
    }
    if ('fehler' in ergaenzt) {
      return {
        art: 'fehler',
        meldung: `Erwägungsgründe aus dem Original konnten nicht ergänzt werden: ${ergaenzt.fehler.meldung}`,
      };
    }
    return verarbeiteFassung(
      bestand,
      eintrag,
      KOMBINIERT,
      stichtag,
      ergaenzt.xml,
      gemeinsam,
      jetzt,
      nachbereiten,
    );
  });
}

async function ordneBasisakteZu(bestand: CloudBestand) {
  const xml = await bestand.liesRessource(`resources/${datenbankImportindexpfad(normgeber)}`);
  const { eintraege: importangebote, fehler } = await ueberlagereEuImportangebote(
    parseImportindex(xml, normgeber),
    bestand.liesRessource,
  );
  if (fehler.length) throw new Error(fehler.map(({ meldung }) => meldung).join('\n'));
  const ergebnisse = new Map<string, Map<EuFassung, Ergebnis>>();
  const basisakte = new Map<string, ZuPruefendesGesetz[]>();
  for (const kurztitel of bestand.titel) {
    const schluessel = kurztitelVergleichsform(kurztitel);
    const treffer = importangebote.filter(
      (angebot) => kurztitelVergleichsform(angebot.kurztitel) === schluessel,
    );
    const [angebot] = treffer;
    const eindeutig =
      angebot &&
      treffer.every(
        (eintrag) =>
          eintrag.abrufkennung === angebot.abrufkennung && eintrag.langtitel === angebot.langtitel,
      );
    const fassungen = new Map<EuFassung, Ergebnis>();
    ergebnisse.set(kurztitel, fassungen);
    if (!eindeutig || !/^[13]\d{4}[A-Z]\d*(?:\/TXT)?$/.test(angebot.abrufkennung)) {
      const meldung = 'Keine eindeutige gültige Abrufkennung im EU-Importindex.';
      for (const fassung of FASSUNGEN) {
        fassungen.set(fassung, { art: 'fehler', meldung });
      }
      continue;
    }
    const gruppe = basisakte.get(angebot.abrufkennung) ?? [];
    gruppe.push({ eintrag: { ...angebot, kurztitel }, fassungen });
    basisakte.set(angebot.abrufkennung, gruppe);
  }
  return { ergebnisse, basisakte };
}

function erfasseFassungsangebote(
  alt: ReturnType<typeof altesGesetz>,
  kurztitel: string,
  fassungen: Map<EuFassung, Ergebnis>,
  normal: CloudStagingAenderungen,
  auffaellig: CloudStagingAenderungen,
) {
  const angebote = new Map(alt?.angebote.map((angebot) => [angebot.fassung, angebot]));
  const pruefangebote: Angebot[] = [];
  const meldungen = [];
  for (const [fassung, ergebnis] of fassungen) {
    const bisher = angebote.get(fassung);
    const neu = 'angebot' in ergebnis ? ergebnis.angebot : undefined;
    meldungen.push(cloudGesetzesergebnis(normgeber, kurztitel, ergebnis, bisher, fassung, neu));
    if (!neu) continue;
    if (ergebnis.art === 'auffaellig') pruefangebote.push(neu);
    else angebote.set(fassung, neu);

    if ('xml' in ergebnis) {
      const staging = ergebnis.art === 'auffaellig' ? auffaellig : normal;
      staging.neueDateien.set(datenbankGesetzespfad(normgeber, kurztitel, fassung), ergebnis.xml);
    }
  }
  const kopf = { kurztitel: alt?.kurztitel ?? kurztitel, normgeber } as const;
  const schluessel = kurztitelVergleichsform(kurztitel);
  if (angebote.size) {
    normal.neueEintraege.set(schluessel, { ...kopf, angebote: [...angebote.values()] });
  }
  if (!pruefangebote.length) return meldungen;
  pruefangebote.forEach((angebot) => angebote.set(angebot.fassung, angebot));
  auffaellig.neueEintraege.set(schluessel, { ...kopf, angebote: [...angebote.values()] });
  return meldungen;
}

function bereiteStagingVor(
  bestand: CloudBestand,
  ergebnisse: Map<string, Map<EuFassung, Ergebnis>>,
) {
  const normal: CloudStagingAenderungen = { neueDateien: new Map(), neueEintraege: new Map() };
  const auffaellig: CloudStagingAenderungen = { neueDateien: new Map(), neueEintraege: new Map() };
  const meldungen = [...ergebnisse].flatMap(([kurztitel, fassungen]) =>
    erfasseFassungsangebote(
      altesGesetz(bestand, kurztitel),
      kurztitel,
      fassungen,
      normal,
      auffaellig,
    ),
  );
  return { normal, auffaellig, meldungen };
}

/** Prüft je Basisakt die Fassungsangebote mit insgesamt höchstens drei gleichzeitigen Quellenabrufen. */
export async function aktualisiereCloudEu(auftrag: CloudEuAuftrag) {
  const { ausgabe, signal, abrufen, jetzt = () => new Date() } = auftrag;
  signal?.throwIfAborted();
  const bestand = await liesBestand(auftrag, jetzt(), normgeber);
  if (!bestand.titel.length) {
    await schreibeStaging(
      ausgabe,
      bestand,
      { neueEintraege: new Map(), neueDateien: new Map() },
      jetzt(),
      signal,
    );
    return [];
  }
  const { basisakte, ergebnisse } = await ordneBasisakteZu(bestand);
  await mitCloudReferenzen(bestand, (kontext) =>
    parallelMitLimit(
      [...basisakte],
      3,
      async ([basisCelex, gesetze]) => {
        // Pro Basisakt laufen Abfrage und Archive nacheinander. Mehrere Kurztitel teilen den Abruf.
        const original = await ladeKomponente(basisCelex, 'original', abrufen, jetzt, signal);
        const konsolidiert = await ladeKomponente(
          basisCelex,
          'konsolidiert',
          abrufen,
          jetzt,
          signal,
        );
        signal?.throwIfAborted();
        for (const gesetz of gesetze) {
          await verarbeiteKomponenten(
            bestand,
            gesetz,
            original,
            konsolidiert,
            jetzt,
            kontext,
            signal,
          );
        }
      },
      signal,
    ),
  );
  const { normal, auffaellig, meldungen } = bereiteStagingVor(bestand, ergebnisse);
  await schreibeStaging(ausgabe, bestand, normal, jetzt(), signal, auffaellig);
  return meldungen;
}
