// Führt die Normgeberläufe auf einer gemeinsamen Basis aus und veröffentlicht ihren Publikationssatz.
import { mkdir, lstat } from 'node:fs/promises';
import { join } from 'node:path';
import {
  NORMGEBER_DE_BUND,
  NORMGEBER_DE_BW,
  NORMGEBER_EU,
  type ImportindexKategorie,
} from '@/lib/domain/gesetz/normgeber';
import { schreibeDatenbankindex } from '@/lib/import/intern/datenbankvertrag/datenbankvertrag.index';
import {
  liesDatenbankbestand,
  schreibeStagingDateien,
  type Datenbankbestand,
} from './cloudBestand';
import { aktualisiereCloudBund } from './cloudBundLauf';
import { aktualisiereCloudBw } from './cloudBwLauf';
import { aktualisiereCloudEu } from './cloudEuLauf';
import { aktualisiereCloudImportindexBund } from './cloudImportindexBund';
import { aktualisiereCloudImportindexBw } from './cloudImportindexBw';
import { aktualisiereCloudImportindexEu } from './cloudImportindexEu';
import { cloudGesetzesergebnis } from './cloudErgebnisse';
import { beginneCloudErgebnisliste, type Durchlauf } from './cloudLaufbericht';
import { CLOUD_KONFIGURATION, vorgeseheneNormgeber } from './cloudKonfiguration';
import { cloudBerichtskennung } from './publikation/publikationsbericht';
import { angebote } from './publikation/publikationsangebote';
import { bereiteCloudPublikationssatzVor } from './publikation/publikationssatz';
import { veroeffentlicheCloudPublikationssatz } from './publikation/gitPublikation';
import { sollangebote, type Workflow } from './publikation/stagingLesen';

type Publikationsauftrag = Parameters<typeof veroeffentlicheCloudPublikationssatz>[0];
type Integrationsauftrag = Parameters<typeof bereiteCloudPublikationssatzVor>[0];
type Pruefbranch = NonNullable<
  Extract<
    Awaited<ReturnType<typeof veroeffentlicheCloudPublikationssatz>>,
    { pruefbranch: unknown }
  >['pruefbranch']
>;

interface CloudWorkflowAuftrag extends Pick<
  Integrationsauftrag,
  | 'repository'
  | 'workflow'
  | 'bestand'
  | 'basiscommit'
  | 'release'
  | 'laufkennung'
  | 'versuch'
  | 'nurBund'
> {
  arbeitsordner: string;
  datenrepo: Publikationsauftrag['datenrepo'];
  signal: AbortSignal;
  abrufen: typeof fetch;
  meldeBericht: (pfad: string, commit: string) => void;
  erstellePruefPR: (branch: Pruefbranch, berichtspfad: string) => Promise<void>;
}

const gesetze = {
  [NORMGEBER_DE_BUND]: aktualisiereCloudBund,
  [NORMGEBER_DE_BW]: async (auftrag: Normgeberauftrag) => ({
    ergebnisse: await aktualisiereCloudBw(auftrag),
  }),
  [NORMGEBER_EU]: async (auftrag: Normgeberauftrag) => ({
    ergebnisse: await aktualisiereCloudEu(auftrag),
  }),
};
const importindizes = {
  [NORMGEBER_DE_BUND]: (auftrag: Normgeberauftrag) => aktualisiereCloudImportindexBund(auftrag),
  [NORMGEBER_DE_BW]: async (auftrag: Normgeberauftrag) => ({
    importindex: await aktualisiereCloudImportindexBw(auftrag),
  }),
  [NORMGEBER_EU]: async (auftrag: Normgeberauftrag) => ({
    importindex: await aktualisiereCloudImportindexEu(auftrag),
  }),
};

interface Normgeberauftrag {
  repository: string;
  bestand: string;
  ausgabe: string;
  signal: AbortSignal;
  abrufen: typeof fetch;
  datenbankbestand: Datenbankbestand;
}

interface NormgeberlaufAuftrag extends Normgeberauftrag {
  workflow: Workflow;
  normgeber: ImportindexKategorie;
  basiscommit?: string;
  release?: string;
}

/** Gemeinsamer Abschluss-/Fehlervertrag für Workflow und Einzellauf: führt einen Normgeberlauf
 * auf geprüfter Basis aus und schreibt `ergebnisse.json`. Wirft der Lauf, ohne Staging begonnen
 * zu haben, entstehen Fehlerergebnisse für alle Sollangebote ohne Q/N-Änderung; ein begonnenes
 * Staging und Benutzerabbruch bleiben strukturelle Fehler (werfen). */
export async function fuehreCloudNormgeberlaufAus(auftrag: NormgeberlaufAuftrag) {
  const { workflow, normgeber, bestand, ausgabe, signal, basiscommit, release } = auftrag;
  const basis = auftrag.datenbankbestand;
  const abschliessen = beginneCloudErgebnisliste({ basiscommit, release, normgeber });
  let durchlauf: Durchlauf;
  try {
    durchlauf =
      workflow === 'gesetze'
        ? await gesetze[normgeber](auftrag)
        : await importindizes[normgeber](auftrag);
  } catch (ursache) {
    signal.throwIfAborted();
    // Nach einem Fehler beim Schreiben bleibt die unvollständige Stufe für die Vorprüfung sichtbar.
    const vorhanden = await lstat(ausgabe).catch((fehler: unknown) => {
      if (fehler instanceof Error && 'code' in fehler && fehler.code === 'ENOENT') return undefined;
      throw fehler;
    });
    if (vorhanden)
      throw new Error(`Staging für ${normgeber} konnte nicht abgeschlossen werden.`, {
        cause: ursache,
      });
    const herkunft =
      normgeber === NORMGEBER_DE_BUND
        ? {
            datenquelle: CLOUD_KONFIGURATION.datenquellen[NORMGEBER_DE_BUND],
            status: 'ausgewaehlt' as const,
          }
        : undefined;
    if (workflow === 'gesetze') {
      const basisangebote = angebote(basis.index);
      const ergebnisse = sollangebote(
        workflow,
        normgeber,
        basis.grundbestand.gesetze[normgeber] ?? [],
      ).flatMap(({ pfad, kurztitel, fassung }) => {
        if (kurztitel === undefined) return [];
        const alt = basisangebote.get(pfad);
        return [
          cloudGesetzesergebnis(
            normgeber,
            kurztitel,
            { art: 'fehler', meldung: 'Normgeberlauf fehlgeschlagen.' },
            alt?.art === 'fassungsangebot' ? alt.fassung : alt?.eintrag,
            fassung,
          ),
        ];
      });
      await schreibeStagingDateien(
        ausgabe,
        new Map(),
        schreibeDatenbankindex(basis.index, new Date()),
      );
      durchlauf = { ergebnisse, ...(herkunft && { herkunft }) };
    } else {
      const alt = basis.index.importindizes.find((eintrag) => eintrag.normgeber === normgeber);
      durchlauf = {
        importindex: { normgeber, art: 'fehler', alt },
        ...(herkunft && { herkunft }),
      };
    }
  }
  return { durchlauf, pfad: await abschliessen(bestand, ausgabe, durchlauf) };
}

async function sammleErgebnisse(
  auftrag: CloudWorkflowAuftrag,
  staging: Record<ImportindexKategorie, string>,
  basis: Datenbankbestand,
) {
  const { workflow, repository, bestand, signal, abrufen, basiscommit, release } = auftrag;
  const laeufe = await Promise.allSettled(
    vorgeseheneNormgeber(workflow, auftrag.nurBund).map((normgeber) =>
      fuehreCloudNormgeberlaufAus({
        workflow,
        normgeber,
        repository,
        bestand,
        signal,
        abrufen,
        basiscommit,
        release,
        ausgabe: staging[normgeber],
        datenbankbestand: basis,
      }),
    ),
  );
  return laeufe.some(({ status }) => status === 'rejected');
}

export async function fuehreCloudWorkflowAus(auftrag: CloudWorkflowAuftrag) {
  const { arbeitsordner, repository, datenrepo, workflow, bestand, basiscommit, release, nurBund } =
    auftrag;
  const beginn = new Date();
  const kennung = cloudBerichtskennung(auftrag);
  await mkdir(arbeitsordner, { recursive: false });
  const staging = {
    [NORMGEBER_DE_BUND]: join(arbeitsordner, 'staging-bund'),
    [NORMGEBER_DE_BW]: join(arbeitsordner, 'staging-bw'),
    [NORMGEBER_EU]: join(arbeitsordner, 'staging-eu'),
  };
  // Der Bestand wird je Lauf einmal gelesen und geprüft; Fehler dabei blockieren die Publikation.
  const datenbankbestand = await liesDatenbankbestand(auftrag, beginn).catch(() => undefined);
  const laufFehler = datenbankbestand
    ? await sammleErgebnisse(auftrag, staging, datenbankbestand).catch(() => true)
    : true;
  const ergebnis = await bereiteCloudPublikationssatzVor({
    datenbankbestand,
    repository,
    workflow,
    bestand,
    basiscommit,
    release,
    nurBund,
    beginn,
    staging,
    ausgabe: join(arbeitsordner, 'publikationssatz'),
    laufkennung: kennung.laufkennung,
    versuch: kennung.versuch,
  });
  const { gitPublikation: satz } = ergebnis;
  const publikation = await veroeffentlicheCloudPublikationssatz({ repository, datenrepo, satz });
  auftrag.meldeBericht(satz.berichtspfad, publikation.commit);
  if ('grund' in publikation) throw new Error(`Datenpublikation blockiert (${publikation.grund}).`);
  if (publikation.prueffehler) throw new Error(publikation.prueffehler);
  if (publikation.pruefbranch)
    await auftrag.erstellePruefPR(publikation.pruefbranch, satz.berichtspfad);
  if (ergebnis.fehler) throw new Error(ergebnis.fehler);
  if (laufFehler || ergebnis.teilfehler)
    throw new Error(
      'Der Lauf enthält Quellen- oder Verarbeitungsfehler. Einzelheiten stehen im Laufbericht.',
    );
}
