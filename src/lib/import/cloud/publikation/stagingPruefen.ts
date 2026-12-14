// Prüft Indexänderungen und Artefakte pro Ergebnis anhand der gemeinsamen Ausgangsbasis.
import type { ImportindexKategorie } from '@/lib/domain/gesetz/normgeber';
import { pruefeSchreibschema } from '@/lib/import/cloud/cloudBestand';
import { importindexXmlFuerReferenzen } from '@/lib/import/intern/importindexbestand/importindexbestand.index';
import { angebote, zeitangaben } from './publikationsangebote';
import type { leseStaging, Workflow } from './stagingLesen';

type Angebote = ReturnType<typeof angebote>;
type Staging = Awaited<ReturnType<typeof leseStaging>>;
type Ergebnis = Staging['ergebnisse'][number];

function pruefeZeitangaben(rohdaten: unknown, erwartet: ReturnType<typeof zeitangaben>) {
  if (!erwartet) return rohdaten === undefined;
  if (typeof rohdaten !== 'object' || rohdaten === null) return false;
  const felder = Object.fromEntries<unknown>(Object.entries(rohdaten));
  return (
    felder.quellabrufzeit === erwartet.quellabrufzeit &&
    felder.letzteNeuerung === erwartet.letzteNeuerung &&
    felder.stichtag === erwartet.stichtag
  );
}

function gleicherStand(alt: Angebote, neu: Angebote) {
  return (
    alt.size === neu.size &&
    [...alt].every(([pfad, angebot]) => {
      const vergleich = neu.get(pfad);
      return (
        vergleich?.art === angebot.art &&
        JSON.stringify(zeitangaben(angebot)) === JSON.stringify(zeitangaben(vergleich))
      );
    })
  );
}

interface StagingPruefauftrag {
  staging: Staging;
  basisangebote: Angebote;
  basisdateien: ReadonlyMap<string, string>;
  manuelleErstfreigabe: (normgeber: ImportindexKategorie) => boolean;
  schema: string;
  workflow: Workflow;
}

function pruefeUebergang(
  ergebnis: Ergebnis,
  alt: ReturnType<typeof zeitangaben>,
  neu: ReturnType<typeof zeitangaben>,
  workflow: Workflow,
) {
  const { art, pfad } = ergebnis;
  if (!pruefeZeitangaben(ergebnis.ergebnis.alt, alt))
    throw new Error(`Staging-Altstand stimmt nicht überein: ${pfad}.`);
  if (art === 'fehler' || art === 'nicht-verfuegbar') {
    if (ergebnis.ergebnis.neu !== undefined || ergebnis.ergebnis.datei !== undefined)
      throw new Error(`Fehlerergebnis enthält einen neuen Stand: ${pfad}.`);
    return false;
  }
  if (
    !neu ||
    !pruefeZeitangaben(ergebnis.ergebnis.neu, neu) ||
    (art === 'neu' && alt) ||
    (art !== 'neu' && !alt && !(art === 'auffaellig' && workflow === 'importindizes')) ||
    (alt && neu.quellabrufzeit < alt.quellabrufzeit) ||
    (art === 'unveraendert' &&
      (neu.letzteNeuerung !== alt?.letzteNeuerung || neu.stichtag !== alt.stichtag))
  ) {
    throw new Error(`Ungültiger Staging-Übergang: ${pfad}.`);
  }
  return true;
}

async function pruefeErgebnisdatei(
  { art, pfad, ergebnis }: Ergebnis,
  { staging, basisdateien, schema, workflow }: StagingPruefauftrag,
) {
  const auffaellig = art === 'auffaellig';
  const dateipfad = auffaellig ? `pruefung/${pfad}` : pfad;
  const neueDatei = staging.dateien.get(dateipfad);
  const dateiErforderlich =
    art === 'geaendert' || auffaellig || (art === 'neu' && !basisdateien.has(pfad));
  if (
    (dateiErforderlich && neueDatei === undefined) ||
    (art === 'unveraendert' && neueDatei !== undefined) ||
    ergebnis.datei !== (neueDatei === undefined ? undefined : pfad)
  ) {
    throw new Error(`Staging-Datei fehlt oder passt nicht zum Ergebnis: ${pfad}.`);
  }
  if (neueDatei !== undefined) {
    await pruefeSchreibschema(
      workflow === 'importindizes' ? importindexXmlFuerReferenzen(neueDatei) : neueDatei,
      schema,
    ).catch((ursache: unknown) => {
      throw new Error(`Staging-Datei entspricht nicht dem Schreibschema: ${pfad}.`, {
        cause: ursache,
      });
    });
    staging.dateien.delete(dateipfad);
  }
  return neueDatei;
}

export async function pruefeStaging(auftrag: StagingPruefauftrag) {
  const { staging, basisangebote, manuelleErstfreigabe, workflow } = auftrag;
  const erwartetNormal = new Map(basisangebote);
  const aenderungen = [];
  for (const eintrag of staging.ergebnisse) {
    const { art, pfad, normgeber } = eintrag;
    const auffaellig = art === 'auffaellig';
    const neu = (auffaellig ? staging.pruefung : staging.normal)?.get(pfad);
    const alt = zeitangaben(basisangebote.get(pfad));
    const zeit = zeitangaben(neu);
    if (!pruefeUebergang(eintrag, alt, zeit, workflow) || !neu) continue;
    if (!auffaellig) erwartetNormal.set(pfad, neu);

    const neueDatei = await pruefeErgebnisdatei(eintrag, auftrag);
    if (art === 'unveraendert' && alt?.quellabrufzeit === zeit?.quellabrufzeit) continue;
    aenderungen.push({
      pfad,
      angebot: neu,
      datei: neueDatei,
      pruefen: auffaellig || manuelleErstfreigabe(normgeber),
      auffaellig,
    });
  }
  const erwartetPruefung = new Map(erwartetNormal);
  const auffaellige = aenderungen.filter(({ auffaellig }) => auffaellig);
  for (const { pfad, angebot } of auffaellige) erwartetPruefung.set(pfad, angebot);
  const hatPruefindex = auffaellige.length > 0;
  if (
    (staging.normal && !gleicherStand(erwartetNormal, staging.normal)) ||
    Boolean(staging.pruefung) !== hatPruefindex ||
    (staging.pruefung && !gleicherStand(erwartetPruefung, staging.pruefung))
  ) {
    throw new Error('Staging-Index enthält nicht zugeordnete Angebote oder Änderungen.');
  }
  if (staging.dateien.size) {
    throw new Error(
      `Unerlaubte oder nicht zugeordnete Staging-Datei: ${staging.dateien.keys().next().value}.`,
    );
  }
  return aenderungen;
}
