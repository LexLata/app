// verweisdiagnoseGruppen.ts
// Verdichtet Fundstellen anhand gemeinsamer Wortanfänge im beobachteten Anschluss.
import { gesetzesreferenzSchluessel } from '@/lib/domain/gesetz/gesetzesreferenz';
import type { Fundstelle } from './verweisdiagnoseBefunde';
import { sha256 } from './verweisdiagnoseDateien';

const EINLEITUNGEN = new Set([
  'der',
  'des',
  'die',
  'das',
  'dem',
  'den',
  'vom',
  'im',
  'nach',
  'zum',
  'zur',
]);
const UNSPEZIFISCH = new Set([
  'gesetz',
  'gesetzes',
  'gesetze',
  'buch',
  'buches',
  'ordnung',
  'verordnung',
  'fassung',
  'für',
  'ueber',
  'über',
  'zum',
  'zur',
  'und',
]);

const VERBINDUNGEN = new Set([
  ...EINLEITUNGEN,
  'für',
  'über',
  'und',
  'in',
  'von',
  'mit',
  'gegen',
  'zwischen',
]);

function woerter(text: string): string[] {
  const bisSatzende = text.trimStart().split(/[,.!?;:\n]/u)[0] ?? '';
  const roh =
    bisSatzende.normalize('NFC').match(/[\p{L}\p{M}\p{N}]+(?:[-–][\p{L}\p{M}\p{N}]+)*/gu) ?? [];
  const anfang: string[] = [];
  let letzterGrossbuchstabe = -1;
  let verbindungOffen = false;
  for (const wort of roh.slice(0, 12)) {
    const normalisiert = wort.toLowerCase().replaceAll('ß', 'ss');
    const gross = /^\p{Lu}/u.test(wort);
    const verbindet = VERBINDUNGEN.has(normalisiert);
    // Ein Wechsel in kleingeschriebenen Fließtext begrenzt den Wortanfang.
    if (letzterGrossbuchstabe >= 0 && !gross && !verbindet && !verbindungOffen) break;
    anfang.push(normalisiert);
    if (gross) letzterGrossbuchstabe = anfang.length - 1;
    verbindungOffen = !gross && (verbindet || verbindungOffen);
  }
  if (verbindungOffen && letzterGrossbuchstabe >= 0) anfang.splice(letzterGrossbuchstabe + 1);
  return anfang;
}

function spezifischerAnfang(teile: string[]): boolean {
  return (
    teile.some((teil) => !EINLEITUNGEN.has(teil) && !UNSPEZIFISCH.has(teil)) &&
    !UNSPEZIFISCH.has(teile.at(-1) ?? '')
  );
}

type Gruppe = { schluessel: string; gemeinsamerAnschlusstext: string; fundstellen: Fundstelle[] };
type Praefix = { fundstellen: Fundstelle[]; kinder: Map<string, Praefix> };

function sammlePraefixe(fundstellen: Fundstelle[]): Praefix {
  const wurzel: Praefix = { fundstellen: [], kinder: new Map() };
  for (const fundstelle of fundstellen) {
    let knoten = wurzel;
    const teile = woerter(fundstelle.originalAnschlusstext);
    while (EINLEITUNGEN.has(teile[0] ?? '')) teile.shift();
    for (const wort of teile) {
      const kind = knoten.kinder.get(wort) ?? { fundstellen: [], kinder: new Map() };
      knoten.kinder.set(wort, kind);
      knoten = kind;
    }
    knoten.fundstellen.push(fundstelle);
  }
  return wurzel;
}

function gruppierePraefixe(knoten: Praefix, teile: string[], gruppen: Gruppe[]): Fundstelle[] {
  const zusammen = [...knoten.fundstellen];
  const uebrig: Fundstelle[] = [];
  for (const [wort, kind] of knoten.kinder) {
    // Verschiedene weiterführende Sachwörter bleiben getrennt. Belege mit
    // anschließenden Verbindungswörtern können denselben Wortanfang teilen.
    const ziel = VERBINDUNGEN.has(wort) ? zusammen : uebrig;
    ziel.push(...gruppierePraefixe(kind, [...teile, wort], gruppen));
  }
  if (zusammen.length < 2 || !spezifischerAnfang(teile)) return [...zusammen, ...uebrig];
  const text = teile.join(' ');
  gruppen.push({
    schluessel: `wortanfang:${text}`,
    gemeinsamerAnschlusstext: text,
    fundstellen: zusammen,
  });
  return uebrig;
}

function zielinformation(fundstelle: Fundstelle): string {
  return JSON.stringify(
    [
      ...new Set(
        fundstelle.ziele.map((ziel) =>
          JSON.stringify([
            gesetzesreferenzSchluessel(ziel.gesetz),
            ziel.normbezeichnung,
            ziel.pruefung,
          ]),
        ),
      ),
    ].sort(),
  );
}

function fuegeZurGruppe(
  gruppen: Map<string, Gruppe>,
  fundstelle: Fundstelle,
  schluessel: string,
  gemeinsamerAnschlusstext: string,
) {
  const gruppe = gruppen.get(schluessel) ?? {
    schluessel,
    gemeinsamerAnschlusstext,
    fundstellen: [],
  };
  gruppe.fundstellen.push(fundstelle);
  gruppen.set(schluessel, gruppe);
}

function bildeGruppen(fundstellen: Fundstelle[]) {
  const gruppen: Gruppe[] = [];
  const festeGruppen = new Map<string, Gruppe>();
  const unbekannteAnschluesse: Fundstelle[] = [];
  for (const fundstelle of fundstellen) {
    const bezeichnung = fundstelle.erkannterBezeichnungstext;
    if (bezeichnung) {
      const text = bezeichnung.trim().normalize('NFC').toLowerCase().replace(/\s+/gu, ' ');
      fuegeZurGruppe(festeGruppen, fundstelle, `bezeichnung:${text}`, text);
      continue;
    }
    const anschluss = fundstelle.originalAnschlusstext.trimStart();
    const reinerNormfehler =
      fundstelle.art.endsWith('-nicht-eindeutig-aufloesbar') &&
      !/^(?:des|der)\s|^[A-ZÄÖÜ]/u.test(anschluss);
    if (!woerter(anschluss).length || reinerNormfehler) {
      fuegeZurGruppe(festeGruppen, fundstelle, `ziel:${zielinformation(fundstelle)}`, '');
    } else {
      unbekannteAnschluesse.push(fundstelle);
    }
  }
  const uebrig = gruppierePraefixe(sammlePraefixe(unbekannteAnschluesse), [], gruppen);
  for (const fundstelle of uebrig) {
    const anschluss = woerter(fundstelle.originalAnschlusstext);
    while (EINLEITUNGEN.has(anschluss[0] ?? '')) anschluss.shift();
    // Ein Einzelbeleg liefert keinen gemeinsamen Wortanfang.
    const merkmal = anschluss.join(' ');
    fuegeZurGruppe(
      festeGruppen,
      fundstelle,
      `einzel:${merkmal}:${zielinformation(fundstelle)}`,
      '',
    );
  }
  return [...gruppen, ...festeGruppen.values()];
}

function zielverteilung(fundstellen: Fundstelle[]) {
  const verteilung = new Map<
    string,
    {
      gesetz: Fundstelle['ziele'][number]['gesetz'];
      pruefung: string;
      anzahl: number;
      normen: Map<string, number>;
    }
  >();
  for (const { ziele } of fundstellen) {
    for (const { gesetz, normbezeichnung, pruefung } of ziele) {
      const key = JSON.stringify([gesetzesreferenzSchluessel(gesetz), pruefung]);
      const gruppe = verteilung.get(key) ?? { gesetz, pruefung, anzahl: 0, normen: new Map() };
      gruppe.anzahl++;
      gruppe.normen.set(normbezeichnung, (gruppe.normen.get(normbezeichnung) ?? 0) + 1);
      verteilung.set(key, gruppe);
    }
  }
  return [...verteilung]
    .sort(([a], [b]) => a.localeCompare(b, 'de'))
    .map(([, { normen, ...gruppe }]) => ({
      ...gruppe,
      normen: [...normen]
        .sort(([a], [b]) => a.localeCompare(b, 'de'))
        .map(([normbezeichnung, anzahl]) => ({ normbezeichnung, anzahl })),
    }));
}

export function gruppiereFundstellen(fundstellen: Fundstelle[]) {
  const nachBefundart = new Map<Fundstelle['art'], Fundstelle[]>();
  const reihenfolge = new Map(fundstellen.map((fundstelle, index) => [fundstelle, index]));
  for (const fundstelle of fundstellen) {
    const art = fundstelle.art;
    const belege = nachBefundart.get(art) ?? [];
    belege.push(fundstelle);
    nachBefundart.set(art, belege);
  }
  const gruppen = [...nachBefundart]
    .flatMap(([art, belege]) =>
      bildeGruppen(belege).map(({ schluessel, gemeinsamerAnschlusstext, fundstellen }) => ({
        gruppenId: sha256(JSON.stringify([art, schluessel])),
        art,
        gemeinsamerAnschlusstext,
        fundstellen: fundstellen.sort(
          (a, b) => (reihenfolge.get(a) ?? 0) - (reihenfolge.get(b) ?? 0),
        ),
      })),
    )
    .sort(
      (a, b) =>
        b.fundstellen.length - a.fundstellen.length || a.gruppenId.localeCompare(b.gruppenId),
    );
  return {
    gruppen: gruppen.map(({ fundstellen, ...gruppe }) => ({
      ...gruppe,
      anzahl: fundstellen.length,
      beobachteteZielverteilung: zielverteilung(fundstellen),
      beispiele: fundstellen.slice(0, 3),
    })),
    fundstellen: gruppen.flatMap(({ gruppenId, fundstellen }) =>
      fundstellen.map((fundstelle) => ({ gruppenId, ...fundstelle })),
    ),
  };
}
