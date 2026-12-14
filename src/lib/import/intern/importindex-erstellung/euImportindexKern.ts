// Erstellt den unkuratierten EU-Importindex aus seitenweisen deutschen Cellar-Metadaten.
import { NORMGEBER_EU } from '@/lib/domain/gesetz/normgeber';
import { type ImportindexEintrag, serialisiereImportindex } from './importindexErstellung';
import { validiereImportindex } from '@/lib/import/intern/importindexbestand/importindexbestand.index';
import { EU_TYPEN, leiteKurztitelAb } from './kurztitelEU';

/** Entfernt den standardisierten EWR-Hinweis vom Ende eines EUR-Lex-Titels. */
function entferneEWRHinweis(text: string): string {
  return text.replace(/\s*\(Text (?:von|mit) Bedeutung für den EWR\)\s*$/i, '').trim();
}

export const EU_IMPORTINDEX_ENDPOINT = 'https://publications.europa.eu/webapi/rdf/sparql';
const SEITENGROESSE = 5000;
interface Zeile {
  celex?: { value?: string };
  typ?: { value?: string };
  titel?: { value?: string };
}

/** Eine Zeile je CELEX: lexikalisch kleinster Typ/Titel macht Mehrfachtreffer
 * deterministisch. CELEX-Anker vermeidet Virtuosos Grenze von 10.000 Sortierzeilen.
 * Der Anker stammt ausschließlich aus zuvor geprüften Basis-CELEX-Werten. */
function baueIndexAbfrage(nachCelex: string): string {
  const typen = Object.keys(EU_TYPEN)
    .map((t) => `<http://publications.europa.eu/resource/authority/resource-type/${t}>`)
    .join(',');
  return `PREFIX cdm: <http://publications.europa.eu/ontology/cdm#>
PREFIX xsd: <http://www.w3.org/2001/XMLSchema#>
SELECT ?celex (MIN(STR(?typRoh)) AS ?typ) (MIN(STR(?titelRoh)) AS ?titel) WHERE {
?w cdm:resource_legal_id_celex ?celex ;
 cdm:resource_legal_in-force "true"^^xsd:boolean ;
 cdm:resource_legal_id_sector "3"^^xsd:string ;
 cdm:work_has_resource-type ?typRoh .
FILTER(?typRoh IN (${typen}))
FILTER(REGEX(STR(?celex), "^3[0-9]{4}[RL][0-9]{4,5}$"))
?e cdm:expression_belongs_to_work ?w ;
 cdm:expression_uses_language <http://publications.europa.eu/resource/authority/language/DEU> ;
 cdm:expression_title ?titelRoh .
${nachCelex ? `FILTER(STR(?celex) > "${nachCelex}")` : ''}
} GROUP BY ?celex ORDER BY ?celex LIMIT ${SEITENGROESSE}`;
}

/** Entfernt Mehrfachtreffer und kennzeichnet sämtliche gleichnamigen Basisakte. */
export function bereiteIndexVor(zeilen: Zeile[]): ImportindexEintrag[] {
  const eindeutig = new Map<string, ImportindexEintrag>();
  for (const z of zeilen) {
    const celex = z.celex?.value;
    const art = Object.entries(EU_TYPEN).find(
      ([key]) =>
        z.typ?.value === `http://publications.europa.eu/resource/authority/resource-type/${key}`,
    )?.[1];
    const langtitel = entferneEWRHinweis(z.titel?.value ?? '');
    if (!celex || !/^3\d{4}[RL]\d{4,5}$/.test(celex) || !art || !langtitel) continue;
    if (!eindeutig.has(celex))
      eindeutig.set(celex, {
        abrufkennung: celex,
        typ: art[0],
        kurztitel: leiteKurztitelAb(celex, art[0]),
        langtitel,
      });
  }
  const eintraege = [...eindeutig.values()];
  const haeufigkeit = new Map<string, number>();
  for (const e of eintraege) haeufigkeit.set(e.kurztitel, (haeufigkeit.get(e.kurztitel) ?? 0) + 1);
  for (const e of eintraege)
    if ((haeufigkeit.get(e.kurztitel) ?? 0) > 1) e.kurztitel += ` (${e.abrufkennung})`;
  return eintraege.sort((a, b) => a.kurztitel.localeCompare(b.kurztitel, 'de'));
}

type Abrufantwort = Pick<Response, 'ok' | 'status' | 'json'>;

interface EuImportindexAuftrag<Ergebnis> {
  abrufen: (url: string, optionen: Pick<RequestInit, 'headers'>) => Promise<Abrufantwort>;
  speichern: (xml: string, abrufbeginn: Date, anzahl: number) => Promise<Ergebnis>;
  pruefeAbbruch?: () => boolean;
  fortschritt?: (seite: number) => void;
}

export type EuImportindexAbruffehler =
  | { art: 'abbruch' | 'verbindung' | 'antwort' | 'seitenfolge' }
  | { art: 'http'; status: number }
  | { art: 'unvollstaendig'; anzahl: number; minimum: number };

const MINDESTEINTRAEGE = 1000;

function istObjekt(wert: unknown): wert is Record<string, unknown> {
  return typeof wert === 'object' && wert !== null;
}

function istZeile(wert: unknown): wert is Zeile {
  if (!istObjekt(wert)) return false;
  return ['celex', 'typ', 'titel'].every((key) => {
    const feld = wert[key];
    return istObjekt(feld) && typeof feld.value === 'string';
  });
}

function istGueltigeSeitenfolge(zeilen: Zeile[], nachCelex: string): boolean {
  if (zeilen.length > SEITENGROESSE) return false;
  for (const zeile of zeilen) {
    const celex = zeile.celex?.value ?? '';
    if (!/^3\d{4}[RL]\d{4,5}$/.test(celex) || celex <= nachCelex) return false;
    nachCelex = celex;
  }
  return true;
}

/** Erstellt aus vollständigen und validierten Cellar-Seiten einen EU-Importindex. */
export async function verarbeiteEuImportindex<Ergebnis>({
  abrufen,
  speichern,
  pruefeAbbruch,
  fortschritt,
}: EuImportindexAuftrag<Ergebnis>): Promise<
  { erfolg: true; ergebnis: Ergebnis } | { erfolg: false; fehler: EuImportindexAbruffehler }
> {
  const abrufbeginn = new Date();
  const zeilen: Zeile[] = [];
  let nachCelex = '';
  for (let seite = 1; ; seite++) {
    if (pruefeAbbruch?.()) return { erfolg: false, fehler: { art: 'abbruch' } };
    fortschritt?.(seite);
    const ergebnis = await ladeSeite(abrufen, nachCelex);
    if (pruefeAbbruch?.()) return { erfolg: false, fehler: { art: 'abbruch' } };
    if ('fehler' in ergebnis) return { erfolg: false, fehler: ergebnis.fehler };
    if (!istGueltigeSeitenfolge(ergebnis.zeilen, nachCelex))
      return { erfolg: false, fehler: { art: 'seitenfolge' } };
    zeilen.push(...ergebnis.zeilen);
    if (ergebnis.zeilen.length < SEITENGROESSE) break;
    nachCelex = ergebnis.zeilen.at(-1)?.celex?.value ?? '';
  }
  if (pruefeAbbruch?.()) return { erfolg: false, fehler: { art: 'abbruch' } };
  const eintraege = bereiteIndexVor(zeilen);
  if (eintraege.length !== zeilen.length) return { erfolg: false, fehler: { art: 'antwort' } };
  if (eintraege.length < MINDESTEINTRAEGE)
    return {
      erfolg: false,
      fehler: { art: 'unvollstaendig', anzahl: eintraege.length, minimum: MINDESTEINTRAEGE },
    };
  const xml = serialisiereImportindex(eintraege, NORMGEBER_EU, abrufbeginn);
  try {
    validiereImportindex(xml, NORMGEBER_EU);
  } catch {
    return { erfolg: false, fehler: { art: 'antwort' } };
  }
  return { erfolg: true, ergebnis: await speichern(xml, abrufbeginn, eintraege.length) };
}

async function ladeSeite(
  abrufen: EuImportindexAuftrag<unknown>['abrufen'],
  nachCelex: string,
): Promise<{ zeilen: Zeile[] } | { fehler: EuImportindexAbruffehler }> {
  let antwort: Abrufantwort;
  try {
    antwort = await abrufen(
      `${EU_IMPORTINDEX_ENDPOINT}?query=${encodeURIComponent(baueIndexAbfrage(nachCelex))}`,
      { headers: { Accept: 'application/sparql-results+json' } },
    );
  } catch {
    return { fehler: { art: 'verbindung' } };
  }
  if (!antwort.ok) return { fehler: { art: 'http', status: antwort.status } };
  try {
    const json: unknown = await antwort.json();
    const results = istObjekt(json) ? json.results : undefined;
    const bindings = istObjekt(results) ? results.bindings : undefined;
    if (Array.isArray(bindings) && bindings.every(istZeile)) return { zeilen: bindings };
  } catch {
    // Ungültiges JSON ist ein Antwortfehler.
  }
  return { fehler: { art: 'antwort' } };
}
