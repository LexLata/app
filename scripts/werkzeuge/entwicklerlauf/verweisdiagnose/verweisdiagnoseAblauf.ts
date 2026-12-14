// verweisdiagnoseAblauf.ts
// Aktion `verweisdiagnose`: untersucht ausgewählte Arbeitsgesetze und erstellt zwei zusammengehörige JSON-Berichte.
import { lstat, mkdir, mkdtemp, readFile, writeFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { isAbsolute, join, relative, resolve, sep } from 'node:path';
import type { Gesetzesreferenz } from '@/lib/domain/gesetz/gesetzTypes';
import { gesetzesreferenzSchluessel } from '@/lib/domain/gesetz/gesetzesreferenz';
import type { Gesetzesbezeichnungen } from '@/lib/domain/verweiserkennung/verweiserkennung.index';
import { mitEntwicklerlaufReferenzen } from '@/lib/import/entwicklerlauf/entwicklerlaufReferenzen';
import type { GesetzeAuswahl } from '@/../scripts/werkzeuge/entwicklerlauf/gesetzeArgumente';
import type { AufgeloesteAuswahl } from '@/../scripts/werkzeuge/entwicklerlauf/gesetzeAuswahl';
import { befundarten, untersucheVerweise } from './verweisdiagnoseBefunde';
import { indexiereArbeitsgesetze, istVerzeichnis, sha256 } from './verweisdiagnoseDateien';
import { hashErkennung } from './verweisdiagnoseErkennungsstand';
import { gruppiereFundstellen } from './verweisdiagnoseGruppen';

/** Aufgelöster Aufruf von `npm run gesetze -- verweisdiagnose`. */
export interface Verweisdiagnoseaufruf {
  repository: string;
  /** Auswahl wie angegeben; bestimmt den Modus im Bericht. */
  aufrufauswahl: GesetzeAuswahl;
  auswahl: AufgeloesteAuswahl;
  /** Ordner exportierter Importindizes unter `arbeitsdaten/`, wie angegeben. */
  importindizes?: string;
  vorschau?: boolean;
  debug?: boolean;
}

function pruefeIndexordner(repository: string, indexordner: string | undefined) {
  if (!indexordner) return;
  const arbeitsdaten = join(repository, 'arbeitsdaten');
  const pfad = relative(arbeitsdaten, resolve(repository, indexordner));
  if (!pfad || isAbsolute(pfad) || pfad.split(sep)[0] === '..') {
    throw new Error(
      'Das Verzeichnis der exportierten Importindizes muss unter arbeitsdaten liegen.',
    );
  }
}

function ausgangsauswahl(aufruf: Verweisdiagnoseaufruf, gespeicherteGesetze: Gesetzesreferenz[]) {
  const { repository, aufrufauswahl, auswahl } = aufruf;
  const referenzen =
    auswahl.art === 'explizit'
      ? auswahl.referenzen
      : gespeicherteGesetze.filter((ref) =>
          (auswahl.normgeber as string[]).includes(ref.normgeber),
        );
  return {
    modus: aufrufauswahl.art,
    normgeber: aufrufauswahl.art === 'normgeber' ? aufrufauswahl.normgeber : undefined,
    liste:
      auswahl.art === 'explizit' && auswahl.liste
        ? {
            pfad: relative(repository, auswahl.liste.pfad).split(sep).join('/'),
            sha256: auswahl.liste.sha256,
          }
        : undefined,
    referenzen: [
      ...new Map(referenzen.map((ref) => [gesetzesreferenzSchluessel(ref), ref])).values(),
    ].sort((a, b) =>
      gesetzesreferenzSchluessel(a).localeCompare(gesetzesreferenzSchluessel(b), 'de'),
    ),
  };
}

async function leseExportiertenIndex(repository: string, pfad: string) {
  const relativeTeile = relative(repository, pfad).split(sep);
  const dateiname = relativeTeile.pop();
  let ordner = repository;
  for (const teil of relativeTeile) {
    ordner = join(ordner, teil);
    if (!(await istVerzeichnis(ordner)))
      throw new Error(`Indexordner fehlt: ${relative(repository, ordner)}`);
  }
  if (!(await lstat(pfad)).isFile()) throw new Error(`Keine reguläre Indexdatei: ${dateiname}`);
  return readFile(pfad);
}

function leseReferenzdateien(repository: string, indexordner: string | undefined) {
  const dateien = new Map<string, Promise<string>>();
  const staende = new Map<string, { sha256?: string; fehler?: string }>();
  function lese(pfad: string) {
    const istExport = indexordner && pfad.startsWith('resources/importindizes/');
    const vollpfad = istExport
      ? resolve(repository, indexordner, pfad.slice('resources/importindizes/'.length))
      : resolve(repository, pfad.startsWith('resources/') ? `src-tauri/${pfad}` : pfad);
    let datei = dateien.get(vollpfad);
    if (!datei) {
      const key = relative(repository, vollpfad).split('\\').join('/');
      datei = (istExport ? leseExportiertenIndex(repository, vollpfad) : readFile(vollpfad))
        .then((daten) => {
          staende.set(key, { sha256: sha256(daten) });
          return new TextDecoder('utf-8', { fatal: true }).decode(daten);
        })
        .catch((fehler: Error) => {
          const meldung = fehler.message.replaceAll(repository + sep, '');
          staende.set(key, { ...staende.get(key), fehler: meldung });
          throw new Error(meldung);
        });
      dateien.set(vollpfad, datei);
    }
    return datei;
  }
  return { lese, staende };
}

async function berichtsordner(repository: string) {
  for (const teil of ['arbeitsdaten', 'arbeitsdaten/berichte', 'arbeitsdaten/berichte/diagnose']) {
    const pfad = join(repository, teil);
    if (!(await istVerzeichnis(pfad))) {
      await mkdir(pfad).catch((fehler: NodeJS.ErrnoException) => {
        if (fehler.code !== 'EEXIST') throw fehler;
      });
      await istVerzeichnis(pfad);
    }
  }
  return mkdtemp(join(repository, 'arbeitsdaten/berichte/diagnose/verweisdiagnose-'));
}

function meldeDateizugriffe(aufruf: Verweisdiagnoseaufruf, ausgabe: (zeile: string) => void) {
  ausgabe('Lese GesetzesXML aus arbeitsdaten/gesetzesxml/ (de-bund, de-bw, eu).');
  if (aufruf.auswahl.art === 'explizit' && aufruf.auswahl.liste)
    ausgabe(`Auswahlliste: ${aufruf.auswahl.liste.pfad}`);
  if (aufruf.importindizes) ausgabe(`Importindizes aus: ${aufruf.importindizes}`);
}

type Arbeitsgesetze = Awaited<ReturnType<typeof indexiereArbeitsgesetze>>;

/** Vorschau: nennt Auswahl und fehlende bzw. ungeeignete Eingaben; schreibt keinen Bericht. */
function zeigeVorschau(
  auswahl: ReturnType<typeof ausgangsauswahl>,
  lesbar: number,
  fehlend: Gesetzesreferenz[],
  nachReferenz: Arbeitsgesetze['nachReferenz'],
  dateifehler: Arbeitsgesetze['dateifehler'],
  ausgabe: (zeile: string) => void,
) {
  ausgabe(`Vorschau verweisdiagnose (${auswahl.modus}): ${auswahl.referenzen.length} ausgewählt`);
  ausgabe(`  lesbare Ausgangsgesetze: ${lesbar}`);
  ausgabe(`  lokale Gesetze als Verweisziele: ${nachReferenz.size}`);
  for (const ref of fehlend)
    ausgabe(`  fehlt: ${ref.normgeber}:${ref.kurztitel}: kein GesetzesXML`);
  let ungeeignet = 0;
  for (const { referenz, ...stand } of nachReferenz.values())
    if ('fehler' in stand) {
      ungeeignet++;
      ausgabe(`  ${stand.fehler}: ${referenz.normgeber}:${referenz.kurztitel}: ${stand.meldung}`);
    }
  for (const { pfad, meldung } of dateifehler) ausgabe(`  Dateifehler: ${pfad}: ${meldung}`);
  ausgabe('  Kein Bericht in der Vorschau.');
  return { vollstaendig: !fehlend.length && !dateifehler.length && !ungeeignet };
}

/**
 * Untersucht die ausgewählten Ausgangsgesetze gegen alle lokalen Zielgesetze der unterstützten
 * Normgeber. Arbeitet ausschließlich auf Dateien; kein Abruf, Appstart oder Retagging. Die Vorschau
 * liest nur und schreibt keinen Bericht (`ziel` fehlt dann).
 */
export async function fuehreVerweisdiagnoseAus(
  aufruf: Verweisdiagnoseaufruf,
  ausgabe: (zeile: string) => void = () => {},
): Promise<{ vollstaendig: boolean; ziel?: string }> {
  const { repository } = aufruf;
  const optionen = { indexordner: aufruf.importindizes };
  pruefeIndexordner(repository, optionen.indexordner);
  if (aufruf.debug) meldeDateizugriffe(aufruf, ausgabe);
  const [erkennungSha256, { nachReferenz, dateifehler }] = await Promise.all([
    // Der Erkennungsstand stammt aus dem Quellstand dieses Werkzeugs, nicht aus dem Arbeitsrepository.
    hashErkennung(fileURLToPath(new URL('../../../../', import.meta.url))),
    indexiereArbeitsgesetze(repository),
  ]);
  const auswahl = ausgangsauswahl(
    aufruf,
    [...nachReferenz.values()].map(({ referenz }) => referenz),
  );
  const ausgangsdateien = auswahl.referenzen.flatMap((ref) => {
    const datei = nachReferenz.get(gesetzesreferenzSchluessel(ref));
    return datei && 'gesetz' in datei ? [datei] : [];
  });
  const fehlendeAusgangsdateien = auswahl.referenzen.filter(
    (ref) => !nachReferenz.has(gesetzesreferenzSchluessel(ref)),
  );
  if (aufruf.vorschau)
    return zeigeVorschau(
      auswahl,
      ausgangsdateien.length,
      fehlendeAusgangsdateien,
      nachReferenz,
      dateifehler,
      ausgabe,
    );
  const { lese, staende } = leseReferenzdateien(repository, optionen.indexordner);
  const einschraenkungen = new Set<string>();
  // Die Untersuchung läuft im Referenzkontext, damit auch Aliasbefunde aus dem
  // Text als Einschränkung erfasst werden. Bezeichnungen und Fremderkennung
  // bestimmt der Kontext je Ausgangsnormgeber wie bei der Nachbereitung.
  const ergebnisse = await mitEntwicklerlaufReferenzen(
    async (kontext) => {
      const bezeichnungen = new Map<string, Gesetzesbezeichnungen>();
      for (const normgeber of new Set(ausgangsdateien.map(({ referenz }) => referenz.normgeber))) {
        bezeichnungen.set(normgeber, await kontext.gesetzesbezeichnungenFuer(normgeber));
      }
      const zielcache = new Map();
      return ausgangsdateien.map(({ gesetz, dateien }) =>
        untersucheVerweise(
          gesetz,
          dateien[0]?.pfad ?? '',
          bezeichnungen.get(gesetz.normgeber)!,
          nachReferenz,
          zielcache,
        ),
      );
    },
    (meldung) => einschraenkungen.add(meldung.detail ?? meldung.text),
    lese,
  );
  const { gruppen, fundstellen } = gruppiereFundstellen(
    ergebnisse.flatMap((ergebnis) => ergebnis.fundstellen),
  );
  const nichtPruefbareZiele = ergebnisse.reduce(
    (gesamt, ergebnis) => {
      gesamt.fehlt += ergebnis.nichtPruefbareZiele.fehlt;
      gesamt.unlesbar += ergebnis.nichtPruefbareZiele.unlesbar;
      gesamt.mehrdeutig += ergebnis.nichtPruefbareZiele.mehrdeutig;
      return gesamt;
    },
    { fehlt: 0, unlesbar: 0, mehrdeutig: 0 },
  );
  const gesetzesdateien = [...nachReferenz.values()].map(({ referenz, dateien, ...stand }) => ({
    referenz,
    dateien,
    ...('fehler' in stand ? stand : {}),
  }));
  const nichtLesbareGesetzesdateien = gesetzesdateien.filter((datei) => 'fehler' in datei);
  const vollstaendig =
    !fehlendeAusgangsdateien.length &&
    !dateifehler.length &&
    !nichtLesbareGesetzesdateien.length &&
    !einschraenkungen.size &&
    Object.values(nichtPruefbareZiele).every((anzahl) => anzahl === 0);
  const referenzgrundlage = {
    importindizes: optionen.indexordner ? 'explizite-exportierte-staende' : 'mitgelieferte-staende',
    mitEntwicklerlaufAbgeglichen: false,
    dateien: Object.fromEntries([...staende].sort(([a], [b]) => a.localeCompare(b, 'de'))),
    einschraenkungen: [...einschraenkungen].sort(),
  };
  const manifest = { auswahl, gesetzesdateien, dateifehler, referenzgrundlage };
  const berichtsstand = {
    version: 1,
    erkennungSha256,
    eingabeSha256: sha256(JSON.stringify(manifest)),
  };
  const bericht = {
    ...berichtsstand,
    vollstaendig,
    auswahl: {
      modus: auswahl.modus,
      normgeber: auswahl.normgeber,
      liste: auswahl.liste,
      anzahl: auswahl.referenzen.length,
      referenzen: auswahl.modus === 'gesetze' ? auswahl.referenzen : undefined,
    },
    abdeckung: {
      geleseneAusgangsgesetze: ausgangsdateien.length,
      geleseneZielgesetze: gesetzesdateien.length - nichtLesbareGesetzesdateien.length,
      gespeicherteVerweise: ergebnisse.reduce((summe, e) => summe + e.gespeicherteVerweise, 0),
      fehlendeAusgangsdateien,
      nichtPruefbareZiele,
      nichtLesbareGesetzesdateien,
      dateifehler,
    },
    referenzgrundlage,
    anzahlJeBefundart: Object.fromEntries(
      befundarten.map((art) => [
        art,
        gruppen.filter((g) => g.art === art).reduce((summe, g) => summe + g.anzahl, 0),
      ]),
    ),
    gruppen,
  };
  const ziel = await berichtsordner(repository);
  const json = (daten: unknown) => JSON.stringify(daten, null, 2) + '\n';
  await Promise.all([
    writeFile(join(ziel, 'verweisdiagnose.gruppen.json'), json(bericht), { flag: 'wx' }),
    writeFile(
      join(ziel, 'verweisdiagnose.fundstellen.json'),
      json({ ...berichtsstand, manifest, fundstellen }),
      { flag: 'wx' },
    ),
  ]);
  return { vollstaendig, ziel: relative(repository, ziel) };
}

/** Aktion `verweisdiagnose` von `npm run gesetze`; Exitcode 1 bei eingeschränkter Abdeckung. */
export async function verweisdiagnose(
  aufruf: Verweisdiagnoseaufruf,
  ausgabe: (zeile: string) => void,
): Promise<number> {
  const { vollstaendig, ziel } = await fuehreVerweisdiagnoseAus(aufruf, ausgabe);
  if (ziel) ausgabe(`Verweisdiagnose: ${ziel}`);
  if (vollstaendig) return 0;
  ausgabe(
    ziel
      ? 'Die Verweisdiagnose ist eingeschränkt. Einzelheiten stehen im Gruppenbericht.'
      : 'Die Verweisdiagnose wäre eingeschränkt.',
  );
  return 1;
}
