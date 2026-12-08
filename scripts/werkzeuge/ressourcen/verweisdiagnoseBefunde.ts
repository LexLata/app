// verweisdiagnoseBefunde.ts
// Vergleicht gespeicherte Verweise mit Normstruktur und gemeinsamem Bezeichnungsabgleich.
import {
  gesetzesreferenzSchluessel,
  istGleichesGesetz,
  referenzVon,
} from '@/lib/domain/gesetz/gesetzesreferenz';
import type {
  AbsatzDarstellung,
  GesetzDarstellung,
  Gesetzesreferenz,
  GetaggterVerweis,
} from '@/lib/domain/gesetz/gesetzTypes';
import { normPraefixQuelle } from '@/lib/domain/gesetz/normPraefixe';
import type { Textstelle } from '@/lib/domain/gesetz/textpfadTypes';
import { loeseNormEindeutigAuf } from '@/lib/domain/norm/norm.index';
import { textpfadSchluessel } from '@/lib/domain/textpfad/textpfad.index';
import {
  analysiereNormtext,
  type Gesetzesbezeichnungen,
} from '@/lib/domain/verweiserkennung/verweiserkennung.index';
import { durchlaufeTextblaetter } from './verweisdiagnoseTextblaetter';

export const befundarten = [
  'verdaechtiger-eigenverweis',
  'eigenverweis-nicht-eindeutig-aufloesbar',
  'fremdverweis-nicht-eindeutig-aufloesbar',
  'fremdverweis-abweichende-bezeichnung',
  'moegliche-ungetaggte-normangabe',
  'nicht-aufloesbare-mehrdeutigkeit',
] as const;
type Befundart = (typeof befundarten)[number];

type Zielpruefung =
  | 'eindeutig'
  | 'keine-norm'
  | 'mehrere-normen'
  | 'gesetz-fehlt'
  | 'datei-unlesbar'
  | 'datei-mehrdeutig';
type Ziel = {
  gesetz: Gesetzesreferenz;
  normbezeichnung: string;
  pruefung: Zielpruefung;
  textstelle: Textstelle;
};
type Bereich = { start: number; ende: number };
type Normangabe = ReturnType<typeof analysiereNormtext>[number];

export type Fundstelle = {
  art: Befundart;
  ausgangsgesetz: Gesetzesreferenz;
  xmlId: string;
  normbezeichnung: string;
  dateipfad: string;
  textstelle: Textstelle;
  ziele: Ziel[];
  originalAnschlusstext: string;
  erkannterBezeichnungstext?: string;
  kontext: string;
  kontextStart: number;
  weitereZeichenbereiche?: Bereich[];
};

type Zielbestand = Map<
  string,
  { gesetz: GesetzDarstellung } | { fehler: 'unlesbar' | 'mehrdeutig' }
>;

type Vorkommen = Bereich & {
  normangaben: Normangabe[];
  ziele: Ziel[];
  lexikalischeKandidaten: Bereich[];
};

const lexikalischesMuster = new RegExp(
  `(?<![\\p{L}\\p{N}§])(?:${normPraefixQuelle('zitat')}|Paragraph(?:en)?|Anhang|Anlage)\\s*(\\d+[a-z]*)(?![\\p{L}\\p{N}])`,
  'giu',
);

function ueberschneidet(a: Bereich, b: Bereich) {
  return a.start < b.ende && b.start < a.ende;
}

function normvorkommen(
  text: string,
  normangaben: Normangabe[],
  ziele: Ziel[],
  versatz: number,
  bezeichnungen: Gesetzesbezeichnungen,
) {
  const ketten = new Map<number, Vorkommen>();
  for (const normangabe of normangaben) {
    const ende = normangabe.normangabeEnde;
    const kette = ketten.get(ende) ?? {
      start: normangabe.textbereich.start,
      ende,
      normangaben: [],
      ziele: [],
      lexikalischeKandidaten: [],
    };
    kette.normangaben.push(normangabe);
    ketten.set(ende, kette);
  }
  const vorkommen = [...ketten.values()];
  for (const ziel of ziele) {
    const start = ziel.textstelle.zeichenbereichStart - versatz;
    const ende = ziel.textstelle.zeichenbereichEnde - versatz;
    const kette = vorkommen.find(
      (v) => ueberschneidet(v, { start, ende }) || (start === ende && start === v.ende),
    );
    if (kette) kette.ziele.push(ziel);
    else
      vorkommen.push({ start, ende, normangaben: [], ziele: [ziel], lexikalischeKandidaten: [] });
  }
  let bezeichnungsbereiche: Bereich[] | undefined;
  for (const fund of text.matchAll(lexikalischesMuster)) {
    const ende = fund.index + fund[0].length;
    const zahl = { start: ende - (fund[1]?.length ?? 0), ende };
    const kette = vorkommen.find((v) => ueberschneidet(v, zahl));
    // Die gemeinsame Grammatik meldet bereits Normzahlen und offene Grenzen.
    if (kette?.normangaben.length || kette?.ziele.length) continue;
    bezeichnungsbereiche ??= findeBezeichnungsbereiche(text, bezeichnungen);
    if (bezeichnungsbereiche.some((b) => ueberschneidet(b, zahl))) continue;
    vorkommen.push({
      start: fund.index,
      ende,
      normangaben: [],
      ziele: [],
      lexikalischeKandidaten: [zahl],
    });
  }
  return vorkommen.sort((a, b) => a.start - b.start || a.ende - b.ende);
}

function findeBezeichnungsbereiche(text: string, bezeichnungen: Gesetzesbezeichnungen): Bereich[] {
  const bereiche: Bereich[] = [];
  for (const wort of text.matchAll(/[\p{L}\p{N}]+/gu)) {
    if (wort.index < (bereiche.at(-1)?.ende ?? 0)) continue;
    const treffer = bezeichnungen.finde(text, wort.index);
    if (treffer) bereiche.push({ start: wort.index, ende: treffer.ende });
  }
  return bereiche;
}

function istGesetzesaehnlich(text: string) {
  return (
    /^(?:des|der)\s+(?:[\p{L}\p{N}-]+\s+){0,3}[A-ZÄÖÜ][\p{L}\p{N}-]+/u.test(text) ||
    /^(?:(?:des|der)\s+)?(?:[\p{L}-]*(?:[Gg]esetz|[Oo]rdnung|[Bb]uch|[Vv]erordnung)[\p{L}-]*\b|[A-ZÄÖÜ]{2}[\p{L}\p{N}-]*\b|[A-ZÄÖÜ][a-z]+[A-ZÄÖÜ][\p{L}\p{N}-]*\b)/u.test(
      text,
    )
  );
}

function ermittleAnschluss(
  kette: Vorkommen,
  text: string,
  ausgang: Gesetzesreferenz,
  bezeichnungen: Gesetzesbezeichnungen,
) {
  const anschluss = text.slice(kette.ende);
  const anfang = text.length - anschluss.trimStart().length;
  const bezeichnung = bezeichnungen.finde(text, anfang, ausgang.normgeber);
  // Für gespeicherte Tags ohne erkennbare Normkette bleibt der Bezeichnungsabgleich am Tagende.
  const nurGespeicherterTag = kette.normangaben.length === 0 && kette.ziele.length > 0;
  const auswahl = nurGespeicherterTag
    ? bezeichnung?.auswahl
    : kette.normangaben[0]?.gesetzesauswahl;
  return {
    anschluss,
    auswahl,
    bezeichnungstext: bezeichnung ? text.slice(anfang, bezeichnung.ende) : undefined,
  };
}

function erfasseBefunde(
  kette: Vorkommen,
  text: string,
  canon: boolean,
  ausgang: Gesetzesreferenz,
  bezeichnungen: Gesetzesbezeichnungen,
  versatz: number,
) {
  const befund: { art: Befundart; ziele: Ziel[]; bereiche?: Bereich[] }[] = [];
  const { anschluss, bezeichnungstext, auswahl } = ermittleAnschluss(
    kette,
    text,
    ausgang,
    bezeichnungen,
  );
  const eigen = kette.ziele.filter((z) => istGleichesGesetz(z.gesetz, ausgang));
  const fremd = kette.ziele.filter((z) => !istGleichesGesetz(z.gesetz, ausgang));
  const auswahlreferenz = auswahl?.referenz;
  if (
    eigen.length &&
    (auswahlreferenz
      ? !istGleichesGesetz(auswahlreferenz, ausgang)
      : auswahl?.mehrdeutig || istGesetzesaehnlich(anschluss.trimStart()))
  ) {
    befund.push({ art: 'verdaechtiger-eigenverweis', ziele: eigen });
  }
  const normFehlt = (z: Ziel) => z.pruefung === 'keine-norm' || z.pruefung === 'mehrere-normen';
  for (const [art, teile] of [
    ['eigenverweis-nicht-eindeutig-aufloesbar', eigen],
    ['fremdverweis-nicht-eindeutig-aufloesbar', fremd],
  ] as const) {
    const fehler = teile.filter(normFehlt);
    if (fehler.length) befund.push({ art, ziele: fehler });
  }
  if (auswahlreferenz) {
    const abweichend = fremd.filter((z) => !istGleichesGesetz(z.gesetz, auswahlreferenz));
    if (abweichend.length)
      befund.push({ art: 'fremdverweis-abweichende-bezeichnung', ziele: abweichend });
  }
  const offene = kette.normangaben.flatMap((n) => n.nichtAufloesbareNormgrenzen ?? []);
  if (auswahl?.mehrdeutig || offene.length) {
    befund.push({ art: 'nicht-aufloesbare-mehrdeutigkeit', ziele: kette.ziele, bereiche: offene });
  }
  const ohneTags = kette.normangaben
    .flatMap((n) => n.normzahlbereiche)
    .filter(
      (zahl) =>
        !kette.ziele.some(({ textstelle }) =>
          ueberschneidet(zahl, {
            start: textstelle.zeichenbereichStart - versatz,
            ende: textstelle.zeichenbereichEnde - versatz,
          }),
        ),
    );
  // Ein vom Canon-Profil als Absatz behandeltes § bleibt auch im großzügigen Suchlauf außen vor.
  const lexikalisch =
    canon && text.startsWith('§', kette.start) ? [] : kette.lexikalischeKandidaten;
  const bereiche = [...ohneTags, ...lexikalisch];
  if (bereiche.length) befund.push({ art: 'moegliche-ungetaggte-normangabe', ziele: [], bereiche });
  return { befund, anschluss, bezeichnungstext };
}

function pruefeGespeicherteZiele(
  verweise: GetaggterVerweis[],
  ausgangsgesetz: Gesetzesreferenz,
  bestand: Zielbestand,
  cache: Map<string, Zielpruefung>,
): Map<string, Ziel[]> {
  const nachPfad = new Map<string, Ziel[]>();
  for (const { zielgesetz, zielBezeichnung, textstelle } of verweise) {
    const gesetz = zielgesetz ?? ausgangsgesetz;
    const pruefung = pruefeZiel(gesetz, zielBezeichnung, bestand, cache);
    const key = textpfadSchluessel(textstelle.pfad);
    const ziele = nachPfad.get(key) ?? [];
    ziele.push({ gesetz, normbezeichnung: zielBezeichnung, pruefung, textstelle });
    nachPfad.set(key, ziele);
  }
  return nachPfad;
}

function* untersucheTextblaetter(
  absaetze: AbsatzDarstellung[],
  basis: Pick<Fundstelle, 'ausgangsgesetz' | 'xmlId' | 'normbezeichnung' | 'dateipfad'>,
  gesetz: GesetzDarstellung,
  bezeichnungen: Gesetzesbezeichnungen,
  zieleNachPfad: Map<string, Ziel[]>,
): Iterable<Fundstelle> {
  const verarbeitet = new Set<Ziel>();
  for (const { pfad, text, versatz } of durchlaufeTextblaetter(absaetze)) {
    const ziele = (zieleNachPfad.get(textpfadSchluessel(pfad)) ?? [])
      .filter(
        ({ textstelle }) =>
          textstelle.zeichenbereichStart >= versatz &&
          textstelle.zeichenbereichEnde <= versatz + text.length,
      )
      .filter((ziel) => !verarbeitet.has(ziel));
    ziele.forEach((ziel) => verarbeitet.add(ziel));
    const normangaben = analysiereNormtext(
      text,
      basis.ausgangsgesetz,
      bezeichnungen,
      gesetz.normpraefix,
      gesetz,
    );
    for (const kette of normvorkommen(text, normangaben, ziele, versatz, bezeichnungen)) {
      const { befund, anschluss, bezeichnungstext } = erfasseBefunde(
        kette,
        text,
        gesetz.normpraefix === 'canon',
        basis.ausgangsgesetz,
        bezeichnungen,
        versatz,
      );
      const kontextStart = Math.max(0, kette.start - 90);
      for (const { art, ziele, bereiche } of befund) {
        yield {
          ...basis,
          art,
          ziele,
          textstelle: {
            pfad,
            zeichenbereichStart: kette.start + versatz,
            zeichenbereichEnde: kette.ende + versatz,
          },
          originalAnschlusstext: anschluss,
          erkannterBezeichnungstext: bezeichnungstext,
          kontext: text.slice(kontextStart, kette.ende + 140),
          kontextStart: kontextStart + versatz,
          weitereZeichenbereiche: bereiche?.length
            ? bereiche.map(({ start, ende }) => ({ start: start + versatz, ende: ende + versatz }))
            : undefined,
        };
      }
    }
  }
}

export function untersucheVerweise(
  gesetz: GesetzDarstellung,
  dateipfad: string,
  bezeichnungen: Gesetzesbezeichnungen,
  zielbestand: Zielbestand,
  zielcache: Map<string, Zielpruefung>,
) {
  const fundstellen: Fundstelle[] = [];
  const ausgangsgesetz = referenzVon(gesetz);
  let gespeicherteVerweise = 0;
  const nichtPruefbareZiele = { fehlt: 0, unlesbar: 0, mehrdeutig: 0 };
  for (const element of gesetz.elemente) {
    const { xmlId, bezeichnung: normbezeichnung } = element.data;
    const inhalt = element.typ === 'norm' ? element.data : element.data.text;
    const verweise = inhalt?.getaggteVerweise ?? [];
    gespeicherteVerweise += verweise.length;
    const zieleNachPfad = pruefeGespeicherteZiele(verweise, ausgangsgesetz, zielbestand, zielcache);
    for (const { pruefung } of [...zieleNachPfad.values()].flat()) {
      if (pruefung === 'gesetz-fehlt') nichtPruefbareZiele.fehlt++;
      if (pruefung === 'datei-unlesbar') nichtPruefbareZiele.unlesbar++;
      if (pruefung === 'datei-mehrdeutig') nichtPruefbareZiele.mehrdeutig++;
    }
    fundstellen.push(
      ...untersucheTextblaetter(
        inhalt?.absaetze ?? [],
        { ausgangsgesetz, xmlId, normbezeichnung, dateipfad },
        gesetz,
        bezeichnungen,
        zieleNachPfad,
      ),
    );
  }
  return { fundstellen, gespeicherteVerweise, nichtPruefbareZiele };
}

function pruefeZiel(
  zielgesetz: Gesetzesreferenz,
  normbezeichnung: string,
  bestand: Zielbestand,
  cache: Map<string, Zielpruefung>,
): Zielpruefung {
  const key = gesetzesreferenzSchluessel(zielgesetz);
  const cacheKey = JSON.stringify([key, normbezeichnung]);
  const gemerkt = cache.get(cacheKey);
  if (gemerkt) return gemerkt;
  const datei = bestand.get(key);
  let ergebnis: Zielpruefung;
  if (!datei) ergebnis = 'gesetz-fehlt';
  else if ('fehler' in datei)
    ergebnis = datei.fehler === 'unlesbar' ? 'datei-unlesbar' : 'datei-mehrdeutig';
  else {
    const { anzahlTreffer } = loeseNormEindeutigAuf(datei.gesetz, normbezeichnung);
    ergebnis =
      anzahlTreffer === 1 ? 'eindeutig' : anzahlTreffer > 1 ? 'mehrere-normen' : 'keine-norm';
  }
  cache.set(cacheKey, ergebnis);
  return ergebnis;
}
