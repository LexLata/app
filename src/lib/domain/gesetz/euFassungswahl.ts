// Fachliche EU-Fassungswahl: Aktualisierung (vor dem Zeitvergleich, gemeinsam für Datenbank- und
// Direktaktualisierung) und Fassungsrangfolge des Erstimports.
import type { AktionsMeldung } from '@/lib/domain/app/aktionsMeldung';
import type { EuFassung } from './euFassungsvertrag';
import type { GesetzDarstellung } from './gesetzTypes';

/** Fassungsart und Konsolidierungsstichtag eines Angebots oder installierten Gesetzes. */
export interface EuFassungsstand {
  fassung: EuFassung;
  stichtag?: string;
  /** Nur bei bekannter Herkunft der Erwägungsgründe einer Kombination: `false` heißt, die
   * Konsolidierung enthält sie selbst; `true`, sie wurden aus dem Original ergänzt. */
  erwaegungsgruendeErgaenzt?: boolean;
}

/** Fachregel: Die gewünschte Fassungsart erfüllt den Wunsch. Eine Konsolidierung, die
 * Erwägungsgründe enthält, ohne dass sie ergänzt wurden, erfüllt auch den Wunsch
 * „konsolidiert“; eine ergänzte Kombination oder unbekannte Herkunft nicht. */
export function erfuelltFassungswunsch(stand: EuFassungsstand, gewuenscht: EuFassung): boolean {
  return (
    stand.fassung === gewuenscht ||
    (gewuenscht === 'konsolidiert' &&
      stand.fassung === 'konsolidiert-mit-erwaegungsgruenden' &&
      stand.erwaegungsgruendeErgaenzt === false)
  );
}

/** Fassungsrangfolge des Erstimports je gewünschter Fassungsart (Rang 1 zuerst). */
const ERSTIMPORT_RANGFOLGE: Record<EuFassung, readonly EuFassung[]> = {
  'konsolidiert-mit-erwaegungsgruenden': [
    'konsolidiert-mit-erwaegungsgruenden',
    'konsolidiert',
    'original',
  ],
  konsolidiert: ['konsolidiert', 'konsolidiert-mit-erwaegungsgruenden', 'original'],
  original: ['original', 'konsolidiert-mit-erwaegungsgruenden', 'konsolidiert'],
};

/** Rangfolge der Fassungsarten im Erstimport; anders als `waehleEuFassung` mit dritter
 * Ersatzfassung. */
export function erstimportRangfolge(gewuenscht: EuFassung): readonly EuFassung[] {
  return ERSTIMPORT_RANGFOLGE[gewuenscht];
}

/** Rang (0 = bester) einer Fassung im Erstimport: der erste Rang, dessen Fassungsart sie nach
 * `erfuelltFassungswunsch` erfüllt. Eine Konsolidierung mit nachweislich eigenen
 * Erwägungsgründen ist damit beim Wunsch „konsolidiert“ gleichrangig mit der reinen. */
export function erstimportRang(stand: EuFassungsstand, gewuenscht: EuFassung): number {
  return erstimportRangfolge(gewuenscht).findIndex((art) => erfuelltFassungswunsch(stand, art));
}

/** Bestgeeignete Fassung des Erstimports; bei Gleichrangigkeit die zuerst genannte
 * (Aufrufer nennen bereits erfolgreich beschaffte Fassungen zuerst). */
export function waehleErstimportFassung<Angebot extends EuFassungsstand>(
  gewuenscht: EuFassung,
  angebote: readonly Angebot[],
): Angebot | undefined {
  let bestes: Angebot | undefined;
  for (const angebot of angebote)
    if (!bestes || erstimportRang(angebot, gewuenscht) < erstimportRang(bestes, gewuenscht))
      bestes = angebot;
  return bestes;
}

/** Verfügbare reine Konsolidierung, deren gewünschte kombinierte Fassung fehlt: gegenüber
 * einer installierten Kombination nachweislich neuer; beim installierten Originaltext genügt
 * ihre Verfügbarkeit (`originaltext`, kein Datumsvergleich). */
export interface EuFassungsblockade {
  stichtag: string;
  originaltext?: true;
}

export type EuFassungswahl<Angebot extends EuFassungsstand> =
  /** Gewünschte Fassungsart ersetzt eine andere installierte unabhängig von Q/N und Stichtag. */
  | { art: 'wechsel'; angebot: Angebot }
  /** Installierte Fassungsart nach den regulären Q/N-Regeln abgleichen. */
  | { art: 'gleicheFassung'; angebot: Angebot; blockade?: EuFassungsblockade }
  | { art: 'keine'; grund: 'keinAngebot' | 'aelterStichtag'; blockade?: EuFassungsblockade };

/** Leitet die Fassungsart aus der tatsächlichen Beschaffenheit des Gesetzes ab. */
export function installierteEuFassung(
  gesetz: Pick<GesetzDarstellung, 'fassung'> & Partial<Pick<GesetzDarstellung, 'elemente'>>,
): EuFassungsstand | undefined {
  const fassung = gesetz.fassung;
  if (!fassung) return undefined;
  if (fassung.art === 'original') return { fassung: 'original' };
  const ergaenzt = Boolean(fassung.erwaegungsgruendeErgaenzt);
  const kombiniert =
    ergaenzt ||
    (gesetz.elemente ?? []).some(
      (element) => element.typ === 'norm' && element.data.art === 'erwaegungsgrund',
    );
  return {
    fassung: kombiniert ? 'konsolidiert-mit-erwaegungsgruenden' : 'konsolidiert',
    ...(fassung.stichtag ? { stichtag: fassung.stichtag } : {}),
    ...(kombiniert ? { erwaegungsgruendeErgaenzt: ergaenzt } : {}),
  };
}

/** Wunsch erfüllt (`erfuelltFassungswunsch`): gegen das Angebot der gewünschten Art
 * abgleichen, ersatzweise gegen das der installierten Art. Sonst gewünschte übernehmen, wenn
 * angeboten, andernfalls nur eine nicht ältere Fassung der installierten Art; nie eine dritte.
 * `nichtBeschaffbar`: Fassungsarten, deren Angebot technisch nicht beschafft werden konnte;
 * sie scheiden für die Wahl aus, gelten für die Blockade aber weiter als angeboten. */
export function waehleEuFassung<Angebot extends EuFassungsstand>(
  installiert: EuFassungsstand | undefined,
  gewuenscht: EuFassung,
  angebote: readonly Angebot[],
  nichtBeschaffbar: readonly EuFassung[] = [],
): EuFassungswahl<Angebot> {
  const nutzbar = angebote.filter((a) => !nichtBeschaffbar.includes(a.fassung));
  const angebotFuer = (fassung: EuFassung) => nutzbar.find((a) => a.fassung === fassung);
  // Ohne Angebot der Wunschart genügt ein Angebot, das den Wunsch nachweislich erfüllt.
  const gewuenschtesAngebot =
    angebotFuer(gewuenscht) ?? nutzbar.find((a) => erfuelltFassungswunsch(a, gewuenscht));
  const erfuellt = installiert !== undefined && erfuelltFassungswunsch(installiert, gewuenscht);
  if (!erfuellt && gewuenschtesAngebot) return { art: 'wechsel', angebot: gewuenschtesAngebot };
  if (!installiert) return { art: 'keine', grund: 'keinAngebot' };

  const angebot = (erfuellt ? gewuenschtesAngebot : undefined) ?? angebotFuer(installiert.fassung);
  const geeignet = angebot && !istAelter(angebot.stichtag, installiert.stichtag);
  const blockade =
    gewuenscht === 'konsolidiert-mit-erwaegungsgruenden'
      ? fassungsblockade(installiert, angebote, geeignet ? angebot : undefined)
      : undefined;
  const mitBlockade = blockade ? { blockade } : {};
  if (geeignet) return { art: 'gleicheFassung', angebot, ...mitBlockade };
  return { art: 'keine', grund: angebot ? 'aelterStichtag' : 'keinAngebot', ...mitBlockade };
}

/** Nur beim Wunsch „mit Erwägungsgründen“. Bezugsstand einer installierten Kombination ist
 * der spätere von installiertem und geeignetem Angebot; ohne ihn keine Blockade. */
function fassungsblockade(
  installiert: EuFassungsstand,
  angebote: readonly EuFassungsstand[],
  geeignet: EuFassungsstand | undefined,
): EuFassungsblockade | undefined {
  const rein = angebote.find((a) => a.fassung === 'konsolidiert');
  if (installiert.fassung === 'original') {
    // Ein Angebot der Wunschart, auch ein technisch nicht beschaffbares, ist keine Blockade.
    const kombiniertAngeboten = angebote.some(
      (a) => a.fassung === 'konsolidiert-mit-erwaegungsgruenden',
    );
    return rein?.stichtag && !kombiniertAngeboten
      ? { stichtag: rein.stichtag, originaltext: true }
      : undefined;
  }
  if (installiert.fassung !== 'konsolidiert-mit-erwaegungsgruenden') return undefined;
  return neuereReineKonsolidierung(rein, spaeterer(installiert.stichtag, geeignet?.stichtag));
}

/** Im Erstimport belegt nicht beschaffbare Fassung: bekannte, aber nicht ladbare Konsolidierung,
 * technisch gescheiterte Beschaffung oder Ergänzung oder ein nicht ladbares, im Datenbankindex
 * angebotenes Angebot. `ursache`: technisches Detail, sofern bekannt. */
export interface EuNichtBeschaffbar extends EuFassungsstand {
  ursache?: string;
}

/** Bestandteil, der der übernommenen Fassung gegenüber einer besseren, belegt nicht
 * beschaffbaren Fassung fehlt. */
export type EuFassungsmangel = 'konsolidierung' | 'originaltext' | 'erwaegungsgruende';

/** Fachregel der Erstimport-Hinweise: Nur eine belegt nicht beschaffbare, nach der Rangfolge
 * bessere Fassung begründet einen Hinweis; maßgeblich ist die beste. Eine Abweichung vom Wunsch
 * allein oder reguläre Nichtverfügbarkeit genügt nicht. Fehlt der übernommenen Fassung
 * gegenüber der besseren kein Bestandteil (ergänzte Kombination statt reiner Konsolidierung),
 * entfällt der Hinweis. */
export function erstimportFassungsmangel(
  gewuenscht: EuFassung,
  uebernommen: EuFassungsstand,
  nichtBeschaffbar: readonly EuNichtBeschaffbar[],
): { mangel: EuFassungsmangel; ursache?: string } | undefined {
  const rang = erstimportRang(uebernommen, gewuenscht);
  const besser = nichtBeschaffbar.filter((stand) => erstimportRang(stand, gewuenscht) < rang);
  const bessere = waehleErstimportFassung(gewuenscht, besser);
  if (!bessere) return undefined;
  const mangel: EuFassungsmangel | undefined =
    uebernommen.fassung === 'original'
      ? 'konsolidierung'
      : bessere.fassung === 'original'
        ? 'originaltext'
        : bessere.fassung === 'konsolidiert-mit-erwaegungsgruenden' &&
            uebernommen.fassung === 'konsolidiert'
          ? 'erwaegungsgruende'
          : undefined;
  return mangel && { mangel, ...(bessere.ursache && { ursache: bessere.ursache }) };
}

/** Hinweis des Erstimports nach bestätigter Übernahme zu einem Fassungsmangel. */
export function erstimportFassungsmangelMeldung(
  kurztitel: string,
  befund: { mangel: EuFassungsmangel; ursache?: string },
): AktionsMeldung {
  const angaben: Record<
    EuFassungsmangel,
    { grund: NonNullable<AktionsMeldung['grund']>; detail: string; folge: string }
  > = {
    konsolidierung: {
      grund: 'euKonsolidierteFassungNichtGeladen',
      detail: 'Die konsolidierte Fassung konnte nicht geladen werden.',
      folge: ' Importiert wurde der Originaltext; spätere Änderungen können fehlen.',
    },
    originaltext: {
      grund: 'euOriginaltextNichtGeladen',
      detail: 'Der Originaltext konnte nicht geladen werden.',
      folge: ' Importiert wurde eine konsolidierte Fassung.',
    },
    erwaegungsgruende: {
      grund: 'euOhneErwaegungsgruende',
      detail: befund.ursache
        ? `Erwägungsgründe konnten nicht geladen werden: ${befund.ursache}`
        : 'Erwägungsgründe konnten nicht geladen werden.',
      folge: '',
    },
  };
  const { grund, detail, folge } = angaben[befund.mangel];
  return {
    typ: 'warnung',
    art: 'hinweis',
    anlass: 'import',
    aenderungsstand: 'vollstaendig',
    grund,
    betroffen: kurztitel,
    detail,
    text: `${kurztitel}: ${detail}${folge}`,
  };
}

/** Gemeinsamer Hinweistext zur Fassungsblockade nach dem tatsächlichen Abschluss.
 * `quelle`: Beleg aus dem Datenbankindex oder tatsächlich von EUR-Lex beschaffte Konsolidierung
 * (keine Aussage über die jeweils andere Quelle). `aktualisiert`: Der Bestand wurde geändert. */
export function fassungsblockadeHinweis(
  blockade: EuFassungsblockade,
  quelle: 'datenbank' | 'eurLex',
  aktualisiert: boolean,
): string {
  const datum = blockade.stichtag.split('-').reverse().join('.');
  const neuere = blockade.originaltext ? '' : 'neuere ';
  const angebot =
    quelle === 'datenbank'
      ? `Die LexLata-Datenbank bietet die ${neuere}konsolidierte Fassung vom ${datum} nicht mit Erwägungsgründen an.`
      : blockade.originaltext
        ? `Eine konsolidierte Fassung vom ${datum} ist verfügbar, konnte jedoch nicht um Erwägungsgründe ergänzt werden.`
        : `Die neuere konsolidierte Fassung vom ${datum} konnte nicht um Erwägungsgründe ergänzt werden.`;
  const bestand = blockade.originaltext
    ? `Der Originaltext wurde ${aktualisiert ? 'aktualisiert' : 'beibehalten'}.`
    : aktualisiert
      ? 'Stattdessen wurde ein älterer Stand mit Erwägungsgründen übernommen.'
      : 'Die installierte Fassung wurde beibehalten.';
  return `${angebot} ${bestand} In den Einstellungen unter „Fassung bei Import und Aktualisierung“ kann die Fassung ohne Erwägungsgründe gewählt werden.`;
}

function neuereReineKonsolidierung(
  rein: EuFassungsstand | undefined,
  bezug: string | undefined,
): EuFassungsblockade | undefined {
  return rein?.stichtag && bezug && rein.stichtag > bezug ? { stichtag: rein.stichtag } : undefined;
}

function istAelter(stichtag: string | undefined, bezug: string | undefined): boolean {
  return Boolean(stichtag && bezug && stichtag < bezug);
}

function spaeterer(a: string | undefined, b: string | undefined): string | undefined {
  return a && b ? (a > b ? a : b) : (a ?? b);
}
