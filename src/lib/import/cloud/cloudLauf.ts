// Wählt anhand der CLI-Argumente den Cloud-Lauf, prüft dessen Auftrag und gibt das Ergebnis aus.
import { resolve } from 'node:path';
import {
  IMPORTINDEX_KATEGORIEN,
  NORMGEBER_DE_BUND,
  NORMGEBER_DE_BW,
  NORMGEBER_EU,
  type ImportindexKategorie,
} from '@/lib/domain/gesetz/normgeber';
import { liesDatenbankbestand } from './cloudBestand';
import { erzeugeCloudEinzelgesetz } from './cloudBundLauf';
import { bereiteCloudDatenrepositoryVor } from './cloudDatenrepository';
import {
  aktiveCloudNormgeber,
  cloudKonfigurationsauskunft,
  vorgeseheneNormgeber,
} from './cloudKonfiguration';
import type { Durchlauf } from './cloudLaufbericht';
import { fuehreCloudNormgeberlaufAus, fuehreCloudWorkflowAus } from './cloudWorkflow';
import { veroeffentlicheCloudPublikationssatz } from './publikation/gitPublikation';
import { pruefeCloudPruefbranchFreigabe } from './publikation/gitPrueffreigabe';
import { bereiteCloudPublikationssatzVor } from './publikation/publikationssatz';

const BEZEICHNUNG = {
  [NORMGEBER_DE_BUND]: 'Bundesrecht',
  [NORMGEBER_DE_BW]: 'Landesrecht BW',
  [NORMGEBER_EU]: 'Europarecht',
};
const STAGINGOPTION = {
  [NORMGEBER_DE_BUND]: 'staging-bund',
  [NORMGEBER_DE_BW]: 'staging-bw',
  [NORMGEBER_EU]: 'staging-eu',
};
const DATENREPOSITORY = 'LexLata/gesetze';

/** Werte aus `parseArgs` der CLI `scripts/werkzeuge/cloud/cloudLauf.mjs`. Die CLI bildet
 * ihre Normgeberschalter auf `normgeber` (Kategorie) und `importindex` ab. */
export type CloudLaufWerte = Partial<Record<string, string | boolean>>;

interface PruefPRDaten {
  abrufen: typeof fetch;
  token: string;
  release: string;
  berichtspfad: string;
  branch: string;
  basiscommit: string;
  commit: string;
}

interface CloudLaufUmgebung {
  repository: string;
  /** Prozessumgebung; der Workflow-Modus entfernt daraus das Publikationstoken. */
  env: Partial<Record<string, string>>;
  abrufen: typeof fetch;
  signal: AbortSignal;
  ausgeben: (text: string) => void;
  melden: (text: string) => void;
  erstellePruefPR: (daten: PruefPRDaten) => Promise<void>;
}

const text = (wert: string | boolean | undefined) => (typeof wert === 'string' ? wert : undefined);
const istWorkflow = (wert: string | undefined): wert is 'gesetze' | 'importindizes' =>
  wert === 'gesetze' || wert === 'importindizes';

/** Führt den gewählten Lauf aus und liefert den Exitcode. Unvollständige Aufträge werfen. */
export async function fuehreCloudLaufAus(
  werte: CloudLaufWerte,
  umgebung: CloudLaufUmgebung,
): Promise<number> {
  const normgeber = IMPORTINDEX_KATEGORIEN.find((kategorie) => kategorie === werte.normgeber);
  if (werte.normgeber !== undefined && !normgeber) throw new Error('Unbekannter Normgeber.');
  const arbeitsordner = umgebung.env.INIT_CWD ?? process.cwd();
  const pfad = (wert: string) => resolve(arbeitsordner, wert);

  if (werte.konfiguration) {
    const workflow = text(werte.workflow);
    if (!istWorkflow(workflow) || (workflow === 'gesetze' && werte['nur-bund']))
      throw new Error('Für die Konfigurationsabfrage --workflow gesetze|importindizes angeben.');
    umgebung.ausgeben(
      JSON.stringify(cloudKonfigurationsauskunft(workflow, Boolean(werte['nur-bund']))),
    );
    return 0;
  }
  if (werte['datenrepository-vorbereiten']) {
    if (werte.hilfe) {
      umgebung.ausgeben('npm run datenrepository:vorbereiten -- --ausgabe NEUER-ORDNER');
      return 0;
    }
    const ausgabe = text(werte.ausgabe);
    if (!ausgabe) throw new Error('Neuen Ausgabeordner angeben (siehe --hilfe).');
    await bereiteCloudDatenrepositoryVor(umgebung.repository, pfad(ausgabe));
    umgebung.ausgeben(`Anfangsbestand: ${pfad(ausgabe)}`);
    return 0;
  }
  if (werte.workflow !== undefined) return fuehreWorkflowAus(werte, umgebung);
  if (text(werte['pruefbranch-freigabe'])) return pruefeFreigabe(werte, umgebung, pfad);
  if (werte.integration !== undefined || umgebung.env.npm_lifecycle_event === 'cloudpublikation')
    return fuehreIntegrationAus(werte, umgebung, pfad, normgeber !== undefined);
  if (normgeber) return fuehreNormgeberlaufAus(werte, umgebung, pfad, normgeber);
  return erzeugeEinzelgesetz(werte, umgebung);
}

async function fuehreWorkflowAus(werte: CloudLaufWerte, umgebung: CloudLaufUmgebung) {
  const { env } = umgebung;
  const token = env.LEXLATA_PUBLIKATIONSTOKEN;
  // Nachgelagerter Code und Kindprozesse sehen das Token nicht.
  delete env.LEXLATA_PUBLIKATIONSTOKEN;
  const workflow = text(werte.workflow);
  const [bestand, ausgabe, basiscommit, release] = [
    werte.bestand,
    werte.ausgabe,
    werte.basiscommit,
    werte.release,
  ].map(text);
  const githubRepository = env.GITHUB_REPOSITORY;
  if (
    !istWorkflow(workflow) ||
    (workflow === 'gesetze' && werte['nur-bund']) ||
    !bestand ||
    !ausgabe ||
    !basiscommit ||
    !release ||
    !token ||
    githubRepository?.toLowerCase() !== DATENREPOSITORY.toLowerCase()
  )
    throw new Error('Der Cloud-Workflow ist unvollständig konfiguriert.');
  await fuehreCloudWorkflowAus({
    repository: umgebung.repository,
    workflow,
    basiscommit,
    release,
    bestand: resolve(bestand),
    arbeitsordner: resolve(ausgabe),
    nurBund: Boolean(werte['nur-bund']),
    laufkennung: env.GITHUB_RUN_ID,
    versuch: env.GITHUB_RUN_ATTEMPT,
    datenrepo: { githubRepository, token },
    signal: umgebung.signal,
    abrufen: umgebung.abrufen,
    meldeBericht: (berichtspfad, commit) => {
      umgebung.ausgeben(
        `Laufbericht: https://github.com/${DATENREPOSITORY}/blob/${commit}/${berichtspfad}`,
      );
    },
    erstellePruefPR: async (pruefbranch, berichtspfad) => {
      umgebung.ausgeben(`Prüfbranch: ${pruefbranch.branch} (Basis ${pruefbranch.basiscommit})`);
      await umgebung.erstellePruefPR({
        abrufen: umgebung.abrufen,
        token,
        release,
        berichtspfad,
        ...pruefbranch,
      });
    },
  });
  return 0;
}

async function pruefeFreigabe(
  werte: CloudLaufWerte,
  umgebung: CloudLaufUmgebung,
  pfad: (wert: string) => string,
) {
  const datenrepo = text(werte.datenrepo);
  const basiscommit = text(werte.basiscommit);
  const integration = text(werte.integration);
  if (!datenrepo || !basiscommit || !istWorkflow(integration))
    throw new Error('Datenrepository, ursprünglichen Basiscommit und Workflow angeben.');
  const ergebnis = await pruefeCloudPruefbranchFreigabe({
    repository: umgebung.repository,
    datenrepo: pfad(datenrepo),
    basiscommit,
    branch: String(werte['pruefbranch-freigabe']),
    workflow: integration,
  });
  umgebung.ausgeben(
    `Freigabe geprüft für Basis ${ergebnis.basiscommit} und Prüfcommit ${ergebnis.commit}.`,
  );
  return 0;
}

/** Verlangt Staging genau für die vorgesehenen Normgeber; deaktivierte werden abgelehnt. */
function integrationsstaging(
  werte: CloudLaufWerte,
  vorgesehen: readonly ImportindexKategorie[],
  pfad: (wert: string) => string,
) {
  const staging: Partial<Record<ImportindexKategorie, string>> = {};
  for (const normgeber of IMPORTINDEX_KATEGORIEN) {
    const ordner = text(werte[STAGINGOPTION[normgeber]]);
    if (ordner && !vorgesehen.includes(normgeber))
      throw new Error(`${BEZEICHNUNG[normgeber]} ist in der Cloud-Konfiguration deaktiviert.`);
    if (!ordner && vorgesehen.includes(normgeber))
      throw new Error('Publikationsauftrag unvollständig (siehe --hilfe).');
    if (ordner) staging[normgeber] = pfad(ordner);
  }
  return staging;
}

async function fuehreIntegrationAus(
  werte: CloudLaufWerte,
  umgebung: CloudLaufUmgebung,
  pfad: (wert: string) => string,
  mitNormgeber: boolean,
) {
  if (werte.hilfe) {
    umgebung.ausgeben(
      'npm run cloudpublikation -- --integration gesetze|importindizes --bestand ORDNER --basiscommit COMMIT --release VERSION_ODER_commit:HASH --staging-bund ORDNER --staging-eu ORDNER [--staging-bw ORDNER, nur bei aktivem Landesrecht] --ausgabe NEUER-ORDNER [--datenrepo LOKALES-BARE-REPOSITORY]',
    );
    umgebung.ausgeben(
      'npm run cloudpublikation -- --pruefbranch-freigabe BRANCH --integration gesetze|importindizes --basiscommit URSPRUENGLICHER-COMMIT --datenrepo LOKALES-BARE-REPOSITORY',
    );
    return 0;
  }
  const integration = text(werte.integration);
  const [bestand, ausgabe, basiscommit, release] = [
    werte.bestand,
    werte.ausgabe,
    werte.basiscommit,
    werte.release,
  ].map(text);
  if (mitNormgeber || !istWorkflow(integration) || !bestand || !ausgabe || !basiscommit || !release)
    throw new Error('Publikationsauftrag unvollständig (siehe --hilfe).');
  const staging = integrationsstaging(werte, vorgeseheneNormgeber(integration), pfad);
  const ergebnis = await bereiteCloudPublikationssatzVor({
    repository: umgebung.repository,
    workflow: integration,
    bestand: pfad(bestand),
    ausgabe: pfad(ausgabe),
    staging,
    basiscommit,
    release,
    laufkennung: umgebung.env.GITHUB_RUN_ID,
    versuch: umgebung.env.GITHUB_RUN_ATTEMPT,
  });
  let exitcode = 0;
  const datenrepo = text(werte.datenrepo);
  if (datenrepo) {
    const publikation = await veroeffentlicheCloudPublikationssatz({
      repository: umgebung.repository,
      datenrepo: pfad(datenrepo),
      satz: ergebnis.gitPublikation,
    });
    umgebung.ausgeben(
      `Laufbericht: ${ergebnis.gitPublikation.berichtspfad} (${publikation.commit})`,
    );
    if ('pruefbranch' in publikation && publikation.pruefbranch)
      umgebung.ausgeben(
        `Prüfbranch: ${publikation.pruefbranch.branch} (Basis ${publikation.pruefbranch.basiscommit})`,
      );
    const blockiert = 'grund' in publikation ? publikation.grund : undefined;
    const prueffehler = 'prueffehler' in publikation ? publikation.prueffehler : undefined;
    if (blockiert || prueffehler) {
      umgebung.melden(prueffehler ?? `Datenpublikation blockiert (${blockiert}).`);
      exitcode = 1;
    }
  } else {
    umgebung.ausgeben(`Laufbericht: ${ergebnis.berichtspfad}`);
  }
  if (ergebnis.fehler) umgebung.melden(ergebnis.fehler);
  return ergebnis.fehler || ergebnis.teilfehler ? 1 : exitcode;
}

async function fuehreNormgeberlaufAus(
  werte: CloudLaufWerte,
  umgebung: CloudLaufUmgebung,
  pfad: (wert: string) => string,
  normgeber: ImportindexKategorie,
) {
  if (werte.hilfe) {
    umgebung.ausgeben(
      `npm run ${umgebung.env.npm_lifecycle_event ?? 'SKRIPT'} -- --ausgabe NEUER-ORDNER [--bestand ORDNER]\n` +
        'Der Bestand (standardmäßig das Arbeitsverzeichnis) enthält grundbestand.xml und vorhandene Datenbankdateien.\n' +
        'Die Ergebnisliste ergebnisse.json im Ausgabeordner dient der späteren Publikation (Optionen: --basiscommit COMMIT --release VERSION_ODER_commit:HASH).',
    );
    return 0;
  }
  // Deaktivierte Normgeber vor jedem Abruf und Browserstart ablehnen.
  if (!aktiveCloudNormgeber().includes(normgeber))
    throw new Error(
      `${BEZEICHNUNG[normgeber]} ist in der Cloud-Konfiguration deaktiviert; der Lauf wird nicht ausgeführt.`,
    );
  const ausgabe = text(werte.ausgabe);
  if (!ausgabe || werte.quelle || werte.kurztitel || werte.abrufbeginn)
    throw new Error('Ausgabe und optional Bestand angeben (siehe --hilfe).');
  const staging = pfad(ausgabe);
  const bestand = pfad(text(werte.bestand) ?? '.');
  // Strukturfehler des Bestands brechen vor Staging und Ergebnisliste ab.
  const datenbankbestand = await liesDatenbankbestand(
    { repository: umgebung.repository, bestand },
    new Date(),
  );
  const { durchlauf, pfad: liste } = await fuehreCloudNormgeberlaufAus({
    workflow: werte.importindex ? 'importindizes' : 'gesetze',
    normgeber,
    repository: umgebung.repository,
    bestand,
    ausgabe: staging,
    abrufen: umgebung.abrufen,
    signal: umgebung.signal,
    basiscommit: text(werte.basiscommit),
    release: text(werte.release),
    datenbankbestand,
  });
  umgebung.ausgeben(`Ergebnisliste: ${liste}`);
  const { herkunft } = durchlauf;
  if (herkunft?.status === 'quellenfehler')
    umgebung.melden(
      `Bundesquelle ${herkunft.datenquelle}: ${herkunft.fehler.art} – ${herkunft.fehler.beschreibung}`,
    );
  else if (herkunft)
    umgebung.ausgeben(
      `Bundesquelle ${herkunft.datenquelle}${'archiv' in herkunft ? ` (Commit ${herkunft.archiv.commit}, Archivierungsbeginn ${herkunft.archiv.archivierungsbeginn})` : ''}`,
    );
  if ('importindex' in durchlauf) {
    const ergebnis = durchlauf.importindex;
    const bezeichnung = BEZEICHNUNG[normgeber];
    if (ergebnis.art === 'fehler') {
      umgebung.melden(`Importindex ${bezeichnung}: ${JSON.stringify(ergebnis.fehler)}`);
      return 1;
    }
    umgebung.ausgeben(`Importindex ${bezeichnung}: ${ergebnis.art}`);
    return 0;
  }
  return meldeGesetzesergebnisse(durchlauf.ergebnisse, umgebung);
}

function meldeGesetzesergebnisse(
  ergebnisse: Extract<Durchlauf, { ergebnisse: unknown }>['ergebnisse'],
  umgebung: CloudLaufUmgebung,
) {
  for (const ergebnis of ergebnisse) {
    const bezeichnung =
      'fassung' in ergebnis ? `${ergebnis.kurztitel} (${ergebnis.fassung})` : ergebnis.kurztitel;
    const meldung = 'meldung' in ergebnis ? ergebnis.meldung : undefined;
    if (ergebnis.art === 'fehler') umgebung.melden(`${bezeichnung}: ${meldung}`);
    else umgebung.ausgeben(`${bezeichnung}: ${ergebnis.art}${meldung ? ` (${meldung})` : ''}`);
  }
  return ergebnisse.some(({ art }) => art === 'fehler') ? 1 : 0;
}

async function erzeugeEinzelgesetz(werte: CloudLaufWerte, umgebung: CloudLaufUmgebung) {
  if (werte.hilfe) {
    umgebung.ausgeben(
      [
        'npm run cloudaktualisierung:fixture -- --bestand ORDNER --quelle DATEI --kurztitel TITEL --abrufbeginn UTC-ZEITSTEMPEL --ausgabe NEUER-ORDNER',
        '',
        'ORDNER enthält grundbestand.xml und, bei einer Folgeprüfung, datenbankindex.xml samt den darin erfassten Dateien.',
        'DATEI ist das Quellen-XML eines Bundesgesetzes. Der Abrufbeginn hat die Form JJJJ-MM-TTThh:mm:ssZ.',
        'Der neue Ausgabeordner erhält den Staging-Index und bei neuem oder geändertem Inhalt das GesetzesXML.',
      ].join('\n'),
    );
    return 0;
  }
  const [bestand, quelle, kurztitel, abrufbeginn, ausgabe] = [
    werte.bestand,
    werte.quelle,
    werte.kurztitel,
    werte.abrufbeginn,
    werte.ausgabe,
  ].map(text);
  if (!bestand || !quelle || !kurztitel || !abrufbeginn || !ausgabe)
    throw new Error('Bestand, Quelle, Kurztitel, Abrufbeginn und Ausgabe angeben (siehe --hilfe).');
  umgebung.ausgeben(
    await erzeugeCloudEinzelgesetz({
      repository: umgebung.repository,
      bestand,
      quelle,
      kurztitel,
      abrufbeginn,
      ausgabe,
    }),
  );
  return 0;
}
