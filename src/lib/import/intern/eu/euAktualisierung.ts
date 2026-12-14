// euAktualisierung.ts
// Direkte EU-Aktualisierung: Wunschfassung beschaffen, gemeinsame Fassungswahl, ersatzweise die
// installierte Fassungsart; nur die gewählte Fassung über den gemeinsamen Abschluss speichern.
import type { GesetzAktualisierungsBestand } from '@/lib/domain/gesetz/gesetzTypes';
import { NORMGEBER_EU } from '@/lib/domain/gesetz/normgeber';
import type { EuFassung } from '@/lib/domain/gesetz/euFassungsvertrag';
import {
  fassungsblockadeHinweis,
  installierteEuFassung,
  waehleEuFassung,
  type EuFassungsblockade,
} from '@/lib/domain/gesetz/euFassungswahl';
import type { AktionsMeldungEmpfaenger } from '@/lib/domain/app/aktionsMeldung';
import { leseEuFassung } from '@/lib/einstellungen/einstellungen.index';
import {
  sucheImImportindex,
  type ImportindexSucheEintrag,
} from '@/lib/import/intern/importindexbestand/importindexbestand.index';
import {
  taggeUndSpeichereGesetzesXML,
  type ReferenzKontext,
} from '@/lib/import/intern/importabschluss/importabschluss.index';
import type {
  AktualisierungsErgebnis,
  ImportFehler,
  ImportFortschritt,
} from '@/lib/import/intern/importvertrag.types';
import { pruefeAktualisierungsabbruch } from '@/lib/import/intern/quellenabruf/quellenabruf.index';
import { ladeGesetzesXML, leseGesetzInfos } from '@/lib/persistenz/gesetz/gesetz.index';
import { meldePersistenzBefund } from '@/lib/persistenz/kern/kern.index';
import type { GesetzInfos } from '@/lib/domain/gesetz/gesetzInfos';
import type { Konsolidierung } from './cellar';
import { erzeugeEuBeschaffung } from './euDownload';
import {
  beschaffeEuFassung,
  type BeschaffteEuFassung,
  type EuQuellen,
} from './euFassungsbeschaffung';

/** Ergebnis der Beschaffung einer Fassungsart; `fehler`: technisch gescheitert (nicht bloß
 * fachlich nicht verfügbar), einschließlich gescheiterter Ergänzung. Eine brauchbare reine
 * Konsolidierung bleibt auch bei gescheiterter Ergänzung als Fassung erhalten. */
interface Beschaffung {
  fassungen: BeschaffteEuFassung[];
  fehler?: ImportFehler;
}

/** Sucht den aktuellen EU-Indexeintrag und gleicht nach der aktuellen Fassungswahl ab.
 * Ohne geeignete Fassung `keineUebernahme`; technische Fehler nur, wenn die erforderliche
 * Prüfung der installierten (bei unbekannter: der gewünschten) Fassungsart nicht möglich war. */
export async function aktualisierungVomInternetEU(
  gesetz: GesetzAktualisierungsBestand,
  fortschritt?: (f: ImportFortschritt) => void,
  kontext?: ReferenzKontext,
  meldungEmpfangen?: AktionsMeldungEmpfaenger,
  signal?: AbortSignal,
): Promise<AktualisierungsErgebnis> {
  const eintrag = await sucheImImportindex(NORMGEBER_EU, gesetz.kurztitel);
  if (!eintrag)
    return {
      art: 'fehler',
      fehler: {
        grund: 'nichtImIndex',
        meldung: `„${gesetz.kurztitel}“ steht nicht im Importindex Europarecht und kann deshalb nicht aktualisiert werden.`,
      },
    };
  const aktuellerBestand = await ladeAktuelleBestandsinfos(gesetz);
  pruefeAktualisierungsabbruch(signal);
  const installiert = installierteEuFassung({
    fassung: aktuellerBestand?.fassung,
    elemente: gesetz.elemente,
  });
  const gewuenscht = leseEuFassung();
  fortschritt?.({ phase: 'download', meldung: 'Deutsche Fassung von EUR-Lex wird geladen …' });
  const quellen = erzeugeEuBeschaffung(eintrag.abrufkennung, signal);
  const versucht = new Map<EuFassung, Beschaffung>();
  const beschaffe = async (fassung: EuFassung) => {
    versucht.set(fassung, await beschaffeFassung(eintrag, quellen, fassung));
    fortschritt?.({ phase: 'entpacken', meldung: 'Entpacke Formex-Archiv …' });
  };
  const waehle = () =>
    waehleEuFassung(
      installiert,
      gewuenscht,
      [...versucht.values()].flatMap((b) => b.fassungen),
    );

  await beschaffe(gewuenscht);
  let wahl = waehle();
  // Ersatzweise die installierte Fassungsart, sofern noch nicht versucht; nie eine dritte.
  if (wahl.art === 'keine' && installiert && !versucht.has(installiert.fassung)) {
    await beschaffe(installiert.fassung);
    wahl = waehle();
  }
  const blockade = 'blockade' in wahl ? wahl.blockade : undefined;

  if (wahl.art === 'keine') {
    const pflicht = installiert?.fassung ?? gewuenscht;
    const geprueft = [...versucht.values()].some((b) =>
      b.fassungen.some((a) => a.fassung === pflicht),
    );
    const fehler = versucht.get(pflicht)?.fehler ?? versucht.get(gewuenscht)?.fehler;
    if (fehler && !geprueft) return { art: 'fehler', fehler };
    if (blockade) meldeFassungsblockade(eintrag.kurztitel, blockade, false, meldungEmpfangen);
    return { art: 'keineUebernahme' };
  }

  const { angebot } = wahl;
  pruefeAktualisierungsabbruch(signal);
  const ergebnis = await taggeUndSpeichereGesetzesXML(
    angebot.xml,
    eintrag.kurztitel,
    angebot.abrufbeginn,
    fortschritt,
    'Formex konnte nicht gelesen werden.',
    true,
    gesetz,
    undefined,
    kontext,
    meldungEmpfangen,
    signal,
  );
  if (ergebnis.art !== 'erfolg') return ergebnis;
  meldeFassungsabweichung(
    eintrag.kurztitel,
    gewuenscht === 'original' ? 'original' : 'konsolidiert',
    angebot.fassung === 'original' ? undefined : angebot.konsolidierung,
    [...versucht.values()].flatMap((b) => b.fassungen).find((a) => a.konsolidierung)
      ?.konsolidierung,
    angebot.fassungsangabe,
    angebot.gespeicherteFassung,
    aktuellerBestand?.fassung,
    meldungEmpfangen,
  );
  if (blockade)
    meldeFassungsblockade(
      eintrag.kurztitel,
      blockade,
      ergebnis.kategorie === 'aktualisiert',
      meldungEmpfangen,
    );
  return ergebnis;
}

/** Liest unter der Gesetzsperre des Dispatchers die maßgebliche gespeicherte Fassung.
 * Bei fehlender oder unlesbarer Datei bleibt die bekannte Bestandsangabe erhalten. */
async function ladeAktuelleBestandsinfos(bestand: GesetzAktualisierungsBestand) {
  const xml = await ladeGesetzesXML(bestand);
  return (xml ? leseGesetzInfos(xml) : null) ?? bestand;
}

/** Beschafft genau die angefragte Fassungsart (gemeinsame Beschaffung); eine gescheiterte
 * Ergänzung gilt hier als Fehler der Fassungsart. */
async function beschaffeFassung(
  eintrag: ImportindexSucheEintrag,
  quellen: EuQuellen,
  fassung: EuFassung,
): Promise<Beschaffung> {
  const beschafft = await beschaffeEuFassung(eintrag, quellen, fassung);
  const fehler =
    beschafft.fehler ??
    (beschafft.ergaenzungsfehler && ergaenzungsfehler(beschafft.ergaenzungsfehler));
  return { fassungen: beschafft.fassungen, ...(fehler && { fehler }) };
}

function ergaenzungsfehler(fehler: ImportFehler): ImportFehler {
  return {
    ...fehler,
    meldung: `Erwägungsgründe konnten nicht geladen werden: ${fehler.meldung} Bestehende Fassung wurde beibehalten.`,
  };
}

/** Hinweis nach dem tatsächlichen Abschluss; Beleg ist eine tatsächlich beschaffte Konsolidierung. */
function meldeFassungsblockade(
  kurztitel: string,
  blockade: EuFassungsblockade,
  aktualisiert: boolean,
  meldungEmpfangen?: AktionsMeldungEmpfaenger,
) {
  const detail = fassungsblockadeHinweis(blockade, 'eurLex', aktualisiert);
  meldePersistenzBefund(
    {
      typ: 'info',
      art: 'hinweis',
      anlass: 'import',
      aenderungsstand: aktualisiert ? 'vollstaendig' : 'keine',
      betroffen: kurztitel,
      detail,
      text: `${kurztitel}: ${detail}`,
    },
    meldungEmpfangen,
  );
}

/** Einmaliger Hinweis erst nach bestätigter Aktualisierung; die Metadaten bleiben die dauerhafte Angabe. */
function meldeFassungsabweichung(
  kurztitel: string,
  fassung: EuFassung,
  verwendet: Konsolidierung | undefined,
  konsolidierung: Konsolidierung | undefined,
  fassungsangabe: string,
  neueFassung: GesetzInfos['fassung'],
  bisherigeFassung: GesetzInfos['fassung'],
  meldungEmpfangen?: AktionsMeldungEmpfaenger,
) {
  const tatsaechlicheFassung = verwendet ? 'konsolidiert' : 'original';
  if (
    tatsaechlicheFassung !== fassung &&
    (neueFassung?.art !== bisherigeFassung?.art ||
      neueFassung?.stichtag !== bisherigeFassung?.stichtag)
  ) {
    const rueckfallgrund = verwendet
      ? 'Der gewählte Originaltext konnte bei EUR-Lex nicht abgerufen werden.'
      : konsolidierung
        ? 'Die gewählte konsolidierte Fassung konnte bei EUR-Lex nicht abgerufen werden.'
        : 'Es ist keine konsolidierte Fassung verfügbar.';
    meldePersistenzBefund(
      {
        typ: 'info',
        art: 'hinweis',
        anlass: 'import',
        aenderungsstand: 'vollstaendig',
        grund: verwendet ? 'euKonsolidiertStattOriginal' : 'euOriginalStattKonsolidiert',
        betroffen: kurztitel,
        detail: rueckfallgrund,
        text: `${kurztitel}: ${fassungsangabe} importiert. ${rueckfallgrund}${verwendet ? '' : ' Spätere Änderungen können fehlen.'}`,
      },
      meldungEmpfangen,
    );
  }
}
