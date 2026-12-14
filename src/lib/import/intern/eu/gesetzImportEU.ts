// gesetzImportEU.ts
// Erstimport nach der Erstimport-Fassungsrangfolge, Formex-Konvertierung und gemeinsamem
// Speicherabschluss.
import { NORMGEBER_EU } from '@/lib/domain/gesetz/normgeber';
import { leseEuFassung } from '@/lib/einstellungen/einstellungen.index';
import type { EuFassung } from '@/lib/domain/gesetz/euFassungsvertrag';
import {
  erfuelltFassungswunsch,
  erstimportFassungsmangel,
  erstimportFassungsmangelMeldung,
  erstimportRang,
  erstimportRangfolge,
  waehleErstimportFassung,
  type EuFassungsstand,
  type EuNichtBeschaffbar,
} from '@/lib/domain/gesetz/euFassungswahl';
import { meldePersistenzBefund } from '@/lib/persistenz/kern/kern.index';
import {
  pruefeDateibestandVorErstimport,
  taggeUndSpeichereGesetzesXML,
  type ReferenzKontext,
} from '@/lib/import/intern/importabschluss/importabschluss.index';
import type {
  EuRueckfallErsatz,
  ImportEinzelErgebnis,
  ImportFehler,
  ImportFortschritt,
  GesetzImportZielpruefung,
} from '@/lib/import/intern/importvertrag.types';
import type { AktionsMeldungEmpfaenger } from '@/lib/domain/app/aktionsMeldung';
import type { ImportindexSucheEintrag } from '@/lib/import/intern/importindexbestand/importindexbestand.index';
import { erzeugeEuBeschaffung } from './euDownload';
import {
  beschaffeEuFassung,
  type BeschaffteEuFassung,
  type EuFassungsbeschaffung,
} from './euFassungsbeschaffung';

/** Lädt die bestgeeignete verfügbare Fassung nach der Erstimport-Rangfolge; nur 404/406 bzw.
 * fehlende Konsolidierung erlauben den Rückfall. `fassung`: einmal je Importvorgang bestimmter
 * Fassungswunsch. */
export async function importiereVomInternetEU(
  eintrag: ImportindexSucheEintrag,
  fortschritt?: (f: ImportFortschritt) => void,
  zielpruefung?: GesetzImportZielpruefung,
  kontext?: ReferenzKontext,
  meldungEmpfangen?: AktionsMeldungEmpfaenger,
  fassung: EuFassung = leseEuFassung(),
  rueckfallErsatz?: EuRueckfallErsatz,
): Promise<ImportEinzelErgebnis> {
  if (!zielpruefung) {
    const fehler = await pruefeDateibestandVorErstimport(
      { kurztitel: eintrag.kurztitel, normgeber: NORMGEBER_EU },
      meldungEmpfangen,
    );
    if (fehler) return { art: 'fehler', fehler };
  }
  return verarbeiteUndSpeichere(
    eintrag,
    fortschritt,
    zielpruefung,
    kontext,
    meldungEmpfangen,
    fassung,
    rueckfallErsatz,
  );
}

/** Eine den Wunsch erfüllende Fassung wird dem Ersatz nicht vorgeschlagen. */
async function ersetzeRueckfall(
  rueckfallErsatz: EuRueckfallErsatz | undefined,
  stand: EuFassungsstand,
  gewuenscht: EuFassung,
  nichtBeschaffbar: readonly EuNichtBeschaffbar[],
): ReturnType<EuRueckfallErsatz> {
  if (!rueckfallErsatz || erfuelltFassungswunsch(stand, gewuenscht)) return { nichtBeschaffbar };
  return rueckfallErsatz(stand, nichtBeschaffbar);
}

/** Download, XML-Aufbau und Speicherabschluss des Erstimports. */
async function verarbeiteUndSpeichere(
  eintrag: ImportindexSucheEintrag,
  fortschritt: ((f: ImportFortschritt) => void) | undefined,
  zielpruefung: GesetzImportZielpruefung | undefined,
  kontext: ReferenzKontext | undefined,
  meldungEmpfangen: AktionsMeldungEmpfaenger | undefined,
  fassung: EuFassung,
  rueckfallErsatz?: EuRueckfallErsatz,
): Promise<ImportEinzelErgebnis> {
  fortschritt?.({ phase: 'download', meldung: 'Deutsche Fassung von EUR-Lex wird geladen …' });
  const beschafft = await beschaffeNachRangfolge(eintrag, fassung, () =>
    fortschritt?.({ phase: 'entpacken', meldung: 'Entpacke Formex-Archiv …' }),
  );
  if ('fehler' in beschafft) return { art: 'fehler', fehler: beschafft.fehler };
  const { gewaehlt } = beschafft;
  const ersatz = await ersetzeRueckfall(
    rueckfallErsatz,
    gewaehlt,
    fassung,
    beschafft.nichtBeschaffbar,
  );
  if (ersatz.ergebnis) return ersatz.ergebnis;
  const ergebnis = await taggeUndSpeichereGesetzesXML(
    gewaehlt.xml,
    eintrag.kurztitel,
    gewaehlt.abrufbeginn,
    fortschritt,
    'Formex konnte nicht gelesen werden.',
    false,
    undefined,
    zielpruefung,
    kontext,
    meldungEmpfangen,
  );
  const mangel =
    ergebnis.art === 'erfolg'
      ? erstimportFassungsmangel(fassung, gewaehlt, ersatz.nichtBeschaffbar)
      : undefined;
  if (mangel)
    meldePersistenzBefund(
      erstimportFassungsmangelMeldung(eintrag.kurztitel, mangel),
      meldungEmpfangen,
    );
  return ergebnis;
}

/** Direktbeschaffung nach der Erstimport-Rangfolge: Fassungsarten in Rangfolge, bis eine Fassung
 * mindestens dieses Rangs vorliegt. Jede Quelle wird je Vorgang höchstens einmal angefragt. Nur
 * Nichtverfügbarkeit (404/406, keine Konsolidierung) führt zum nächsten Rang; ein technischer
 * Basisfehler ohne brauchbare Fassung beendet die Beschaffung mit diesem Fehler; er ist kein
 * Beleg, weil er die Direktbeschaffung beendet (danach übernimmt ggf. der Datenbankweg).
 * `nichtBeschaffbar`: Belege ohne Zusatzanfrage – bekannte Konsolidierung ohne ladbares Archiv,
 * technisch gescheiterte Ergänzung oder Konvertierung. Keine Belege sind reguläre
 * Nichtverfügbarkeit: fehlende Konsolidierung, nicht bereitgestellter (404/406) Originaltext oder ein
 * Original ohne lesbare Erwägungsgründe. */
async function beschaffeNachRangfolge(
  eintrag: ImportindexSucheEintrag,
  gewuenscht: EuFassung,
  beschafft: () => void,
): Promise<
  | { gewaehlt: BeschaffteEuFassung; nichtBeschaffbar: EuNichtBeschaffbar[] }
  | { fehler: ImportFehler }
> {
  const quellen = erzeugeEuBeschaffung(eintrag.abrufkennung);
  const fassungen: BeschaffteEuFassung[] = [];
  const nichtBeschaffbar: EuNichtBeschaffbar[] = [];
  for (const [rang, art] of erstimportRangfolge(gewuenscht).entries()) {
    const bestes = waehleErstimportFassung(gewuenscht, fassungen);
    if (bestes && erstimportRang(bestes, gewuenscht) <= rang) break;
    const ergebnis = await beschaffeEuFassung(eintrag, quellen, art);
    beschafft();
    if (ergebnis.fehler && !fassungen.length && !ergebnis.fassungen.length)
      return { fehler: ergebnis.fehler };
    fassungen.push(...ergebnis.fassungen);
    // Wiederverwendete Quellen liefern denselben Beleg für mehrere Ränge nur einmal.
    for (const beleg of belegeAus(art, ergebnis))
      if (!nichtBeschaffbar.some((bekannt) => bekannt.fassung === beleg.fassung))
        nichtBeschaffbar.push(beleg);
  }
  const gewaehlt = waehleErstimportFassung(gewuenscht, fassungen);
  if (!gewaehlt)
    return { fehler: { grund: 'nichtVerfuegbar', meldung: 'Fassung nicht verfügbar.' } };
  return { gewaehlt, nichtBeschaffbar };
}

function belegeAus(art: EuFassung, ergebnis: EuFassungsbeschaffung): EuNichtBeschaffbar[] {
  const belege: EuNichtBeschaffbar[] = [];
  if (art !== 'original' && !ergebnis.fassungen.length && ergebnis.konsolidierung)
    belege.push({ fassung: 'konsolidiert' });
  if (ergebnis.ergaenzungsfehler)
    belege.push({
      fassung: 'konsolidiert-mit-erwaegungsgruenden',
      ursache: ergebnis.ergaenzungsfehler.meldung,
    });
  return belege;
}
