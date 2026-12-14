// Alleiniger Besitzer des Laufberichtformats: Kennung, Pfad und Inhalt aus geprüften Ergebnisdaten.
import { randomUUID } from 'node:crypto';
import { join } from 'node:path';
import {
  NORMGEBER_EU,
  IMPORTINDEX_KATEGORIEN,
  type ImportindexKategorie,
} from '@/lib/domain/gesetz/normgeber';
import { beschreibeArchivfehler, beschreibeFehler } from '@/lib/import/cloud/cloudErgebnisse';
import { aktiveCloudNormgeber, vorgeseheneNormgeber } from '@/lib/import/cloud/cloudKonfiguration';
import { zeitangaben, angebote } from './publikationsangebote';
import { sollangebote, type leseStaging, type Workflow } from './stagingLesen';

type Staging = Awaited<ReturnType<typeof leseStaging>>;
type Ergebnis = Staging['ergebnisse'][number];
type Berichtsart = Ergebnis['art'] | 'nicht-versucht';
type Berichtsergebnis = Pick<Ergebnis, 'normgeber' | 'kurztitel' | 'fassung'> & {
  art: Berichtsart;
  publikation: string;
  letztesBestaetigtesQ: string | null;
  alt?: ReturnType<typeof zeitangaben>;
  neu?: ReturnType<typeof zeitangaben>;
  plausibilitaet?: ReturnType<typeof plausibilitaet>;
  fehler?: ReturnType<typeof fehlerbefund>;
  permalinkFehlgeschlagen?: number;
};

export function cloudBerichtskennung({
  basiscommit,
  release,
  laufkennung = randomUUID(),
  versuch = '1',
}: {
  basiscommit?: string;
  release?: string;
  laufkennung?: string;
  versuch?: string;
}) {
  if (!/^[\da-z-]{1,64}$/iu.test(laufkennung) || !/^[1-9]\d{0,8}$/u.test(versuch)) {
    throw new Error('Laufkennung oder Versuch ungültig.');
  }
  if (basiscommit !== undefined && !/^[\da-f]{40}$/iu.test(basiscommit)) {
    throw new Error('Basiscommit muss ein vollständiger Git-Commit-Hash sein.');
  }
  // Das bestehende Berichtsfeld bezeichnet bei manuellen Läufen optional den exakten App-Commit.
  if (release !== undefined && !/^(?:v?\d+\.\d+\.\d+|commit:[0-9a-f]{40})$/u.test(release)) {
    throw new Error(
      'Release muss eine stabile App-Version oder commit: mit vollständigem Git-Hash sein.',
    );
  }
  return { basiscommit: basiscommit ?? null, release: release ?? null, laufkennung, versuch };
}

export function cloudBerichtspfad(
  workflow: Workflow,
  beginn: Date,
  laufkennung: string,
  versuch: string,
) {
  const datum = beginn.toISOString().slice(0, 10);
  return join(
    'laufberichte',
    workflow,
    datum.slice(0, 4),
    datum.slice(5, 7),
    `${datum}-${laufkennung}-${versuch}.json`,
  );
}

type Ergebnismengen = Partial<Record<Berichtsart, number>>;
const ERFOLGE: readonly string[] = ['neu', 'geaendert', 'unveraendert'];

function zaehle(ergebnisse: readonly { art: Berichtsart }[]) {
  return {
    soll: ergebnisse.length,
    erfolg: ergebnisse.filter(({ art }) => ERFOLGE.includes(art)).length,
    aenderungen: ergebnisse.filter(({ art }) => art === 'neu' || art === 'geaendert').length,
    ergebnisse: ergebnisse.reduce<Ergebnismengen>((mengen, { art }) => {
      mengen[art] = (mengen[art] ?? 0) + 1;
      return mengen;
    }, {}),
  };
}

function gesetzesmengen(ergebnisse: readonly { kurztitel: string; art: Berichtsart }[]) {
  const gesetze = new Map<string, Berichtsart[]>();
  for (const { kurztitel, art } of ergebnisse) {
    const menge = gesetze.get(kurztitel) ?? [];
    menge.push(art);
    gesetze.set(kurztitel, menge);
  }
  return {
    soll: gesetze.size,
    // Jede Kategorie zählt verschiedene Gesetzesreferenzen. EU-Kategorien können sich überschneiden.
    erfolg: [...gesetze.values()].filter((arten) => arten.some((art) => ERFOLGE.includes(art)))
      .length,
    aenderungen: [...gesetze.values()].filter((arten) =>
      arten.some((art) => art === 'neu' || art === 'geaendert'),
    ).length,
    ergebnisse: zaehle(
      [...gesetze.values()].flatMap((arten) => [...new Set(arten)].map((art) => ({ art }))),
    ).ergebnisse,
  };
}

const kriterien = [
  'zeichenAlt',
  'zeichenNeu',
  'saetzeAlt',
  'saetzeNeu',
  'gleicheSaetze',
  'anzahlAlt',
  'anzahlNeu',
  'gleicheEintraege',
  'neuAlsMoeglicherweiseEntferntMarkiert',
];
const pruefgruende = [
  'zeichenlaenge',
  'satzueberlappung',
  'anzahlabweichung',
  'ueberlappung',
  'moeglicherweise-entfernt',
];

function plausibilitaet(eintrag: Ergebnis) {
  const roh = eintrag.ergebnis.plausibilitaet;
  if (typeof roh !== 'object' || roh === null) return undefined;
  const felder = Object.fromEntries<unknown>(Object.entries(roh));
  const gruende = felder.gruende;
  return {
    ...Object.fromEntries(
      kriterien.flatMap((name) => {
        const wert = felder[name];
        return typeof wert === 'number' && Number.isFinite(wert) && wert >= 0 ? [[name, wert]] : [];
      }),
    ),
    gruende: Array.isArray(gruende) ? pruefgruende.filter((grund) => gruende.includes(grund)) : [],
  };
}

function fehlerbefund({ art, ergebnis }: Ergebnis) {
  if (art !== 'fehler') return undefined;
  const { meldung, fehler, archivfehler } = ergebnis;
  const archivbefund = beschreibeArchivfehler(archivfehler);
  if (archivbefund) return archivbefund;
  if (typeof meldung === 'string') return beschreibeFehler(meldung);
  return beschreibeFehler(
    typeof fehler === 'object' && fehler !== null ? Object.fromEntries(Object.entries(fehler)) : {},
  );
}

function permalinkFehlgeschlagen({ ergebnis }: Ergebnis) {
  const anzahl = ergebnis.permalinkFehlgeschlagen;
  return typeof anzahl === 'number' && Number.isSafeInteger(anzahl) && anzahl > 0
    ? anzahl
    : undefined;
}

export interface Berichtsgrundlage {
  staging: readonly Staging[];
  basis: ReturnType<typeof angebote>;
  soll?: Partial<Record<ImportindexKategorie, readonly string[]>>;
}

interface PublikationsberichtAuftrag extends Berichtsgrundlage {
  workflow: Workflow;
  normal: ReturnType<typeof angebote>;
  pruefung: ReturnType<typeof angebote>;
  pruefpfade: ReadonlySet<string>;
  erstfreigabe: boolean;
  blockiert: boolean;
  nurBund?: boolean;
}

export function publikationsbericht(auftrag: PublikationsberichtAuftrag) {
  const { workflow, staging, basis, normal, pruefung, pruefpfade, erstfreigabe, blockiert } =
    auftrag;
  const nachNormgeber = new Map(staging.map((stufe) => [stufe.normgeber, stufe]));
  const vorgesehen = vorgeseheneNormgeber(workflow, auftrag.nurBund);
  // Deaktivierte Normgeber haben weder Soll noch Ergebnisse; nur --nur-bund behält die Sollangebote.
  const aktiv = aktiveCloudNormgeber();
  const ergebnisse = aktiv.flatMap<Berichtsergebnis>((normgeber) => {
    const stufe = nachNormgeber.get(normgeber);
    if (!stufe) {
      return sollangebote(workflow, normgeber, auftrag.soll?.[normgeber] ?? []).map(
        ({ pfad, kurztitel, fassung }) => ({
          normgeber,
          kurztitel,
          fassung,
          art: 'nicht-versucht' as const,
          publikation: vorgesehen.includes(normgeber) ? 'blockiert' : 'nicht-vorgesehen',
          letztesBestaetigtesQ: zeitangaben(basis.get(pfad))?.quellabrufzeit ?? null,
        }),
      );
    }
    return stufe.ergebnisse.map((eintrag) => {
      const { art, normgeber, kurztitel, fassung, pfad } = eintrag;
      const zuPruefen = pruefpfade.has(pfad);
      const alt = zeitangaben(basis.get(pfad));
      const neu =
        blockiert || art === 'fehler' || art === 'nicht-verfuegbar'
          ? undefined
          : zeitangaben((zuPruefen ? pruefung : normal).get(pfad));
      let publikation = 'altstand-beibehalten';
      if (blockiert) publikation = 'blockiert';
      else if (art === 'auffaellig') publikation = 'zur-pruefung-zurueckgehalten';
      else if (zuPruefen) publikation = 'erstfreigabe-erforderlich';
      else if (art !== 'fehler' && art !== 'nicht-verfuegbar') publikation = 'staged';
      return {
        art,
        normgeber,
        kurztitel,
        fassung,
        alt,
        neu,
        publikation,
        letztesBestaetigtesQ: zeitangaben(normal.get(pfad))?.quellabrufzeit ?? null,
        plausibilitaet: plausibilitaet(eintrag),
        fehler: fehlerbefund(eintrag),
        permalinkFehlgeschlagen: permalinkFehlgeschlagen(eintrag),
      };
    });
  });
  const normgeber = Object.fromEntries<object>(
    IMPORTINDEX_KATEGORIEN.map((normgeber): [string, object] => {
      if (!aktiv.includes(normgeber))
        return [normgeber, { status: 'nicht-vorgesehen', grund: 'landesrecht-deaktiviert' }];
      const ergebnisseNormgeber = ergebnisse.filter((eintrag) => eintrag.normgeber === normgeber);
      return [
        normgeber,
        {
          dauerMs: nachNormgeber.get(normgeber)?.dauerMs ?? null,
          // Geprüfter Herkunftsnachweis des Bundeslaufs (Datenquelle, ggf. Archivcommit und Q).
          ...(nachNormgeber.get(normgeber)?.herkunft && {
            herkunft: nachNormgeber.get(normgeber)?.herkunft,
          }),
          ...(workflow === 'importindizes'
            ? { importindizes: zaehle(ergebnisseNormgeber) }
            : {
                gesetze: {
                  ...gesetzesmengen(
                    ergebnisseNormgeber.flatMap(({ kurztitel, art }) =>
                      kurztitel === undefined ? [] : [{ kurztitel, art }],
                    ),
                  ),
                  ...(blockiert && !auftrag.soll && { soll: null }),
                },
                ...(normgeber === NORMGEBER_EU && {
                  fassungsangebote: zaehle(ergebnisseNormgeber),
                }),
              }),
        },
      ];
    }),
  );
  return {
    normgeber,
    publikation: {
      status: blockiert ? 'blockiert' : 'in-vorbereitung',
      erstfreigabe,
      zurueckgehalten: pruefpfade.size,
    },
    ergebnisse,
    ...(blockiert && {
      fehler: {
        kategorie: 'staging',
        meldung: 'Der Lauf konnte keinen geprüften Publikationssatz bereitstellen.',
      },
    }),
  };
}
