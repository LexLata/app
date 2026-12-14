// Einzige Zustandsquelle der Cloud für Datenquellen und Landesrechtschalter; leitet daraus die Normgeber der Läufe ab.
import {
  IMPORTINDEX_KATEGORIEN,
  NORMGEBER_DE_BUND,
  NORMGEBER_DE_BW,
  NORMGEBER_EU,
  type ImportindexKategorie,
} from '@/lib/domain/gesetz/normgeber';
import type { BundDatenquelle } from './bund-quelle/bund-quelle.index';
import type { Workflow } from './publikation/stagingLesen';

/** Je Normgeber nur Kennungen tatsächlich implementierter Datenquellen; keine Laufzeitwahl.
 * Bund: `quantlaw` (Drittquelle mit Archiv der Originalquelle, Standard) oder `gesetze-im-internet`
 * (Originalquelle); gilt für Gesetzes- und Importindexpflege, kein automatischer Fallback. */
interface Datenquellen {
  [NORMGEBER_DE_BUND]: BundDatenquelle;
  [NORMGEBER_DE_BW]: 'landesrecht-bw';
  [NORMGEBER_EU]: 'eur-lex';
}

export interface CloudKonfiguration {
  /** Schaltet sämtliche Landesnormgeber für Abruf, Integration und Publikation ein oder aus. */
  landesrechtAktiv: boolean;
  datenquellen: Datenquellen;
}

export const CLOUD_KONFIGURATION: Readonly<CloudKonfiguration> = {
  landesrechtAktiv: false,
  datenquellen: {
    [NORMGEBER_DE_BUND]: 'quantlaw',
    [NORMGEBER_DE_BW]: 'landesrecht-bw',
    [NORMGEBER_EU]: 'eur-lex',
  },
};

/** Normgeberzuordnung zum Landesrecht; jede neue Importindex-Kategorie muss hier eingeordnet werden. */
const LANDESRECHT: Record<ImportindexKategorie, boolean> = {
  [NORMGEBER_DE_BUND]: false,
  [NORMGEBER_DE_BW]: true,
  [NORMGEBER_EU]: false,
};

/** Normgeber, die die Cloud abrufen, integrieren und veröffentlichen darf. */
export function aktiveCloudNormgeber(
  konfiguration: Readonly<CloudKonfiguration> = CLOUD_KONFIGURATION,
): readonly ImportindexKategorie[] {
  return IMPORTINDEX_KATEGORIEN.filter(
    (normgeber) => konfiguration.landesrechtAktiv || !LANDESRECHT[normgeber],
  );
}

/** Normgeber, die ein Workflow-Lauf versucht; `--nur-bund` beschränkt den Importindexlauf zusätzlich. */
export function vorgeseheneNormgeber(
  workflow: Workflow,
  nurBund?: boolean,
  konfiguration: Readonly<CloudKonfiguration> = CLOUD_KONFIGURATION,
): readonly ImportindexKategorie[] {
  const aktiv = aktiveCloudNormgeber(konfiguration);
  return workflow === 'importindizes' && nurBund
    ? aktiv.filter((normgeber) => normgeber === NORMGEBER_DE_BUND)
    : aktiv;
}

/** Maschinenlesbare Auskunft für die Workflow-Vorlagen; löst weder Abruf noch Publikation aus. */
export function cloudKonfigurationsauskunft(
  workflow: Workflow,
  nurBund?: boolean,
  konfiguration: Readonly<CloudKonfiguration> = CLOUD_KONFIGURATION,
) {
  const vorgesehen = vorgeseheneNormgeber(workflow, nurBund, konfiguration);
  return {
    landesrechtAktiv: konfiguration.landesrechtAktiv,
    datenquellen: konfiguration.datenquellen,
    vorgeseheneNormgeber: vorgesehen,
    browser: vorgesehen.includes(NORMGEBER_DE_BW),
  };
}
