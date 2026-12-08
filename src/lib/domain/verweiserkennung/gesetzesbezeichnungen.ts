// Vollständiger Bezeichnungsabgleich für Verweistext und Normtext.
import type { Gesetzesreferenz, Normgeber } from '@/lib/domain/gesetz/gesetzTypes';
import {
  gesetzesreferenzSchluessel,
  kandidatenNachRang,
  waehleGesetzeskandidat,
  type GesetzeskandidatenAuswahl,
} from '@/lib/domain/gesetz/gesetzesreferenz';
import {
  kurztitelSuchformen,
  normalisiereKurztitelSuchform,
} from '@/lib/domain/gesetz/kurztitelVergleich';
import { bereiteKurztitelsucheVor } from './gesetzesbezeichnungen.kurztitel';
import { leseVerweisaliasXML } from './verweisaliasXML';

type Titelangabe = Pick<Gesetzesreferenz, 'kurztitel'> & {
  langtitel?: string;
  normgeber?: Normgeber;
};
export type Gesetzesbezeichnungsauswahl =
  | GesetzeskandidatenAuswahl<Gesetzesreferenz>
  | { fehlend: true; referenz?: never; mehrdeutig?: never };
interface Treffer {
  ende: number;
  auswahl?: Gesetzesbezeichnungsauswahl;
}
export interface Gesetzesbezeichnungen {
  finde(text: string, start: number, normgeber?: Normgeber): Treffer | undefined;
}

interface Bezeichnungsknoten {
  zielgesetze: Gesetzesreferenz[];
  folge: Map<string, Bezeichnungsknoten>;
}

const EINLEITUNGSWORT = /(?:des|der|die|das|dem|den|vom|im|nach|zum|zur)\s+/iy;
const WORTFORTSETZUNG = /[\p{L}\p{M}\p{N}_–—-]/u;
const ZEICHENFOLGE = /\s*([\p{L}\p{M}\p{N}_]+|[^\s])/uy;

function vergleichswort(wort: string): string {
  const vergleich = wort.normalize('NFC').toLowerCase().replaceAll('ß', 'ss');
  return vergleich.replace(/^(\p{L}{4,}?)(?:em|en|er|es|e|s)$/u, '$1');
}

function ergaenzeBezeichnung(
  wurzel: Bezeichnungsknoten,
  text: string,
  referenz: Gesetzesreferenz,
): void {
  let knoten = wurzel;
  for (const fund of text.matchAll(new RegExp(ZEICHENFOLGE.source, 'gu'))) {
    const wort = vergleichswort(fund[1] ?? '');
    const folge = knoten.folge.get(wort) ?? { zielgesetze: [], folge: new Map() };
    knoten.folge.set(wort, folge);
    knoten = folge;
  }
  if (knoten !== wurzel) knoten.zielgesetze.push(referenz);
}

function findeLangtitel(wurzel: Bezeichnungsknoten, text: string, start: number) {
  let knoten = wurzel;
  let treffer: { ende: number; gesetze: readonly Gesetzesreferenz[] } | undefined;
  ZEICHENFOLGE.lastIndex = start;
  while (knoten.folge.size) {
    const fund = ZEICHENFOLGE.exec(text);
    if (!fund) break;
    const folge = knoten.folge.get(vergleichswort(fund[1] ?? ''));
    if (!folge) break;
    knoten = folge;
    if (knoten.zielgesetze.length && !WORTFORTSETZUNG.test(text.charAt(ZEICHENFOLGE.lastIndex))) {
      treffer = { ende: ZEICHENFOLGE.lastIndex, gesetze: knoten.zielgesetze };
    }
  }
  return treffer;
}

function massgeblicheAuswahl(
  kurz: readonly Gesetzesreferenz[],
  lang: readonly Gesetzesreferenz[],
  roh: string,
  normgeber: Normgeber | undefined,
): Gesetzesbezeichnungsauswahl | undefined {
  const alle = [
    ...new Map([...kurz, ...lang].map((g) => [gesetzesreferenzSchluessel(g), g])).values(),
  ];
  const rang = kandidatenNachRang(alle, normgeber).find((gruppe) => gruppe.length > 0);
  if (!rang) return undefined;
  const nurKurz = kurz.filter((g) => rang.some((r) => r.normgeber === g.normgeber));
  const kurzauswahl = waehleGesetzeskandidat(roh, normgeber, nurKurz);
  // Ein Langtitel oder Alias im selben Rang bleibt auch bei einem exakten
  // Kurztitel eine gleichberechtigte Bezeichnung.
  const langImRang = lang.filter((g) => rang.some((r) => r.normgeber === g.normgeber));
  const kurzImRang = kurzauswahl?.mehrdeutig ? kurzauswahl.kandidaten : [kurzauswahl?.referenz];
  const verbleibend = new Map<string, Gesetzesreferenz>();
  for (const kandidat of [...langImRang, ...kurzImRang]) {
    if (kandidat) verbleibend.set(gesetzesreferenzSchluessel(kandidat), kandidat);
  }
  if (verbleibend.size > 1) {
    const kandidaten = [...verbleibend.keys()]
      .sort()
      .flatMap((schluessel) => verbleibend.get(schluessel) ?? []);
    return { mehrdeutig: true, kandidaten };
  }
  const referenz = verbleibend.values().next().value;
  return referenz ? { referenz } : undefined;
}

function meldeFehlendeAliasziele(
  bezeichnung: string,
  ziele: readonly Gesetzesreferenz[],
  melden: ((meldung: string, normgeber?: Normgeber) => void) | undefined,
): void {
  for (const ziel of ziele) {
    melden?.(
      `Alias „${bezeichnung}“ verweist auf ${ziel.kurztitel} (${ziel.normgeber}); diese Referenz fehlt.`,
      ziel.normgeber,
    );
  }
}

function ergaenzeAliase(
  wurzel: Bezeichnungsknoten,
  referenzen: ReadonlyMap<string, Gesetzesreferenz>,
  aliasXML: string | undefined,
  meldeEinschraenkung: ((meldung: string, normgeber?: Normgeber) => void) | undefined,
): Bezeichnungsknoten {
  const fehlendeAliasziele: Bezeichnungsknoten = { zielgesetze: [], folge: new Map() };
  if (aliasXML === undefined) return fehlendeAliasziele;
  try {
    for (const { referenz, bezeichnung } of leseVerweisaliasXML(aliasXML)) {
      const ziel = referenzen.get(gesetzesreferenzSchluessel(referenz));
      ergaenzeBezeichnung(ziel ? wurzel : fehlendeAliasziele, bezeichnung, ziel ?? referenz);
    }
  } catch (fehler) {
    if (!meldeEinschraenkung) throw fehler;
    meldeEinschraenkung(fehler instanceof Error ? fehler.message : String(fehler));
  }
  return fehlendeAliasziele;
}

export function bereiteGesetzesbezeichnungenVor(
  gesetze: readonly Titelangabe[],
  aliasXML?: string,
  meldeEinschraenkung?: (meldung: string, normgeber?: Normgeber) => void,
): Gesetzesbezeichnungen {
  const stand = gesetze.map(({ kurztitel, normgeber, langtitel }) => ({
    kurztitel,
    normgeber,
    langtitel,
  }));
  const wurzel: Bezeichnungsknoten = { zielgesetze: [], folge: new Map() };
  const referenzen = new Map<string, Gesetzesreferenz>();
  const kurztitel = new Map<string, Gesetzesreferenz[]>();
  const sucheKurztitel = bereiteKurztitelsucheVor(stand);
  for (const { kurztitel: titel, normgeber, langtitel } of stand) {
    if (normgeber === undefined) continue;
    const referenz = { kurztitel: titel, normgeber };
    referenzen.set(gesetzesreferenzSchluessel(referenz), referenz);
    if (langtitel) ergaenzeBezeichnung(wurzel, langtitel, referenz);
    const schluessel = normalisiereKurztitelSuchform(titel);
    const gruppe = kurztitel.get(schluessel) ?? [];
    gruppe.push(referenz);
    kurztitel.set(schluessel, gruppe);
  }
  const fehlendeAliasziele = ergaenzeAliase(wurzel, referenzen, aliasXML, meldeEinschraenkung);

  return {
    finde(text, start, normgeber) {
      const direkt = findeAb(start);
      EINLEITUNGSWORT.lastIndex = start;
      const eingeleitet = EINLEITUNGSWORT.test(text)
        ? findeAb(EINLEITUNGSWORT.lastIndex)
        : undefined;
      // Eine Bezeichnung, zu der das Einleitungswort selbst gehört, hat Vorrang.
      return direkt && (!eingeleitet || direkt.ende >= eingeleitet.ende) ? direkt : eingeleitet;

      function findeAb(position: number): Treffer | undefined {
        const kurzEnde = sucheKurztitel(text, position);
        const lang = findeLangtitel(wurzel, text, position);
        const fehlende = findeLangtitel(fehlendeAliasziele, text, position);
        const roh = text.slice(position, kurzEnde ?? position);
        const formen = kurztitelSuchformen(roh);
        const kurz = formen.flatMap(
          (form) => kurztitel.get(normalisiereKurztitelSuchform(form)) ?? [],
        );
        // Ein als Satzzeichen konsumierter Schlusspunkt zählt nicht zur Bezeichnung.
        const bezeichnungsEnde =
          kurzEnde !== undefined &&
          roh.endsWith('.') &&
          !kurztitel.has(normalisiereKurztitelSuchform(roh))
            ? position + roh.slice(0, -1).trimEnd().length
            : kurzEnde;
        const langEnde = lang?.ende ?? position;
        const verfuegbaresEnde = Math.max(bezeichnungsEnde ?? position, langEnde);
        if (fehlende && fehlende.ende >= verfuegbaresEnde) {
          meldeFehlendeAliasziele(
            text.slice(position, fehlende.ende),
            fehlende.gesetze,
            meldeEinschraenkung,
          );
          if (fehlende.ende > verfuegbaresEnde) {
            return { ende: fehlende.ende, auswahl: { fehlend: true } };
          }
        }
        if (kurzEnde === undefined && !lang) return undefined;
        const kurzMassgeblich = (bezeichnungsEnde ?? position) >= langEnde;
        const auswahl =
          normgeber === undefined
            ? undefined
            : massgeblicheAuswahl(
                kurzMassgeblich ? kurz : [],
                langEnde >= (bezeichnungsEnde ?? position) ? (lang?.gesetze ?? []) : [],
                roh.trim(),
                normgeber,
              );
        return {
          ende: Math.max(kurzMassgeblich ? (kurzEnde ?? position) : position, langEnde),
          ...(auswahl ? { auswahl } : {}),
        };
      }
    },
  };
}

export const VERWEISALIASDATEI = 'src/lib/domain/verweiserkennung/verweisaliase.xml';

// Vite bindet die XML-Datei statisch in App und Tauri-Entwicklerlauf ein.
const mitgeliefertesAliasXML =
  import.meta.env &&
  Object.values(
    import.meta.glob<string>('./verweisaliase.xml', {
      query: '?raw',
      import: 'default',
      eager: true,
    }),
  ).at(0);

export function bereiteMitgelieferteGesetzesbezeichnungenVor(
  gesetze: readonly Titelangabe[],
  meldeEinschraenkung: (meldung: string, normgeber?: Normgeber) => void,
): Gesetzesbezeichnungen {
  if (mitgeliefertesAliasXML === undefined) {
    meldeEinschraenkung('Der mitgelieferte Verweisaliasbestand ist nicht verfügbar.');
  }
  return bereiteGesetzesbezeichnungenVor(gesetze, mitgeliefertesAliasXML, meldeEinschraenkung);
}
