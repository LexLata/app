// euFassungsbeschaffung.ts
// Beschafft und konvertiert eine EU-Fassungsart über die vorgangsbezogenen Quellen; gemeinsam für
// Erstimport und Direktaktualisierung. Keine Fassungswahl, kein Speichern.
import type { EuFassung } from '@/lib/domain/gesetz/euFassungsvertrag';
import type { EuFassungsstand } from '@/lib/domain/gesetz/euFassungswahl';
import type { GesetzInfos } from '@/lib/domain/gesetz/gesetzInfos';
import type { ImportindexSucheEintrag } from '@/lib/import/intern/importindexbestand/importindexbestand.index';
import type { ImportFehler } from '@/lib/import/intern/importvertrag.types';
import type { Konsolidierung } from './cellar';
import type { erzeugeEuBeschaffung } from './euDownload';
import { konvertiereEuQuelle } from './euKonvertierung';
import { extrahiereEuErwaegungsgruende } from './erwaegungsgruendeEU';

/** Erfolgreich beschaffte und konvertierte Fassung mit seiner tatsächlichen Beschaffenheit. */
export interface BeschaffteEuFassung extends EuFassungsstand {
  xml: string;
  fassungsangabe: string;
  gespeicherteFassung: NonNullable<GesetzInfos['fassung']>;
  /** Quellabrufzeit der tatsächlich verwendeten Basisfassung. */
  abrufbeginn: Date;
  konsolidierung?: Konsolidierung;
}

/** Ergebnis der Beschaffung einer Fassungsart. `fehler`: Basisfassung technisch gescheitert
 * (nicht bloß fachlich nicht verfügbar); `ergaenzungsfehler`: Ergänzung der Erwägungsgründe
 * technisch gescheitert, die reine Konsolidierung bleibt erhalten. `konsolidierung`: gefundene
 * Konsolidierung, auch wenn ihr Archiv nicht verfügbar war. */
export interface EuFassungsbeschaffung {
  fassungen: BeschaffteEuFassung[];
  fehler?: ImportFehler;
  ergaenzungsfehler?: ImportFehler;
  konsolidierung?: Konsolidierung;
}

export type EuQuellen = ReturnType<typeof erzeugeEuBeschaffung>;

/** Beschafft genau die angefragte Fassungsart. Die Kombination mit Erwägungsgründen liefert
 * zusätzlich die zugrunde liegende reine Konsolidierung als Fassung; enthält die Konsolidierung
 * eigene Erwägungsgründe, unterbleibt die Ergänzung. Quellen werden je Vorgang wiederverwendet. */
export async function beschaffeEuFassung(
  eintrag: ImportindexSucheEintrag,
  quellen: EuQuellen,
  fassung: EuFassung,
): Promise<EuFassungsbeschaffung> {
  const basis = {
    basisCelex: eintrag.abrufkennung,
    celex: eintrag.abrufkennung,
    ergaenzung: 'nicht-noetig' as const,
  };
  if (fassung === 'original') {
    const abruf = await quellen.original();
    if ('fehlt' in abruf) return { fassungen: [] };
    if ('fehler' in abruf) return { fassungen: [], fehler: abruf.fehler };
    return beschaffteFassungAus(
      eintrag,
      { archive: { original: abruf.zip }, herkunft: { ...basis, fassung: 'original' } },
      abruf.abrufbeginn,
    );
  }
  const kons = await quellen.konsolidiert();
  if ('fehlt' in kons)
    return { fassungen: [], ...(kons.konsolidierung && { konsolidierung: kons.konsolidierung }) };
  if ('fehler' in kons) return { fassungen: [], fehler: kons.fehler };
  const herkunft = {
    ...basis,
    fassung: 'konsolidiert' as const,
    celex: kons.konsolidierung.celex,
    datum: kons.konsolidierung.datum,
  };
  const rein: EuFassungsbeschaffung = {
    ...beschaffteFassungAus(
      eintrag,
      { archive: { konsolidiert: kons.zip }, herkunft },
      kons.abrufbeginn,
      kons.konsolidierung,
    ),
    konsolidierung: kons.konsolidierung,
  };
  const [reineFassung] = rein.fassungen;
  // Enthält die Konsolidierung eigene Erwägungsgründe, ist keine Ergänzung nötig.
  if (!reineFassung || fassung === 'konsolidiert' || reineFassung.fassung !== 'konsolidiert')
    return rein;

  const original = await quellen.original();
  if ('fehlt' in original) return rein;
  const ergaenzung = 'fehler' in original ? original : extrahiereEuErwaegungsgruende(original.zip);
  if ('fehler' in ergaenzung) return { ...rein, ergaenzungsfehler: ergaenzung.fehler };
  // Ein Original nachweislich ohne Erwägungsgründe bietet keine Kombination an.
  if (!ergaenzung.normen.length || !('zip' in original)) return rein;
  const kombiniert = beschaffteFassungAus(
    eintrag,
    {
      archive: { konsolidiert: kons.zip, original: original.zip },
      herkunft: { ...herkunft, ergaenzung: 'ergaenzt' },
    },
    kons.abrufbeginn,
    kons.konsolidierung,
  );
  if (kombiniert.fehler) return { ...rein, ergaenzungsfehler: kombiniert.fehler };
  return { ...rein, fassungen: [...kombiniert.fassungen, reineFassung] };
}

function beschaffteFassungAus(
  eintrag: ImportindexSucheEintrag,
  quelle: Parameters<typeof konvertiereEuQuelle>[1],
  abrufbeginn: Date,
  konsolidierung?: Konsolidierung,
): EuFassungsbeschaffung {
  const konvertiert = konvertiereEuQuelle(eintrag, quelle, abrufbeginn);
  if ('fehler' in konvertiert) return { fassungen: [], fehler: konvertiert.fehler };
  return {
    fassungen: [
      {
        ...konvertiert.stand,
        xml: konvertiert.xml,
        fassungsangabe: konvertiert.fassungsangabe,
        gespeicherteFassung: konvertiert.fassung,
        abrufbeginn,
        ...(konsolidierung && { konsolidierung }),
      },
    ],
  };
}
