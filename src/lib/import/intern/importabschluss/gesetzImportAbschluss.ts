// gesetzImportAbschluss.ts
// Gemeinsamer Abschluss für noch nicht vertaggtes GesetzesXML aus Bund,
// BW und EU: Verweise taggen, Inhalt prüfen,
// mit dem Bestand vergleichen und speichern.

import type { GesetzAktualisierungsBestand } from '@/lib/domain/gesetz/gesetzTypes';
import { istGleichesGesetz, referenzVon } from '@/lib/domain/gesetz/gesetzesreferenz';
import { pruefeReparaturreferenz } from './gesetzImportZiel';
import {
  gesetzesXMLOhneVeraenderlicheFelder,
  mitGesetzesXMLImportmetadaten,
} from '@/lib/domain/gesetz/gesetzesXMLReferenz';
import { isoZeitstempel } from '@/lib/utils/xmlVerarbeitung';
import type { AktionsMeldungEmpfaenger } from '@/lib/domain/app/aktionsMeldung';
import { pruefeAktualisierungsabbruch } from '@/lib/import/intern/quellenabruf/quellenabruf.index';
import { speichereImportGesetz } from './gesetzImportSpeichern';
import { ladeGesetzesXML, leseGesetz, leseGesetzInfos } from '@/lib/persistenz/gesetz/gesetz.index';
import { parseGesetzesXML } from '@/lib/darstellung/darstellung.index';
import type { Gesetzesreferenz, GesetzDarstellung } from '@/lib/domain/gesetz/gesetzTypes';
import type {
  AktualisierungsErgebnis,
  ImportEinzelErgebnis,
  ImportFehler,
  ImportFortschritt,
  GesetzImportZielpruefung,
} from '@/lib/import/intern/importvertrag.types';

import { mitReferenzKontext } from './referenzKontext';
import type { ReferenzKontext } from './referenzKontext';
import { taggeGesetzesXMLMitKontext } from '@/lib/import/intern/gesetzesxml-nachbereitung/gesetzesxml-nachbereitung.index';

/** Der Speicherabschluss übernimmt oder bestätigt stets; `keineUebernahme` entsteht davor. */
type Abschlussergebnis = Exclude<AktualisierungsErgebnis, { art: 'keineUebernahme' }>;

export async function vergleicheGesetzesXMLMitBestand(
  referenz: Gesetzesreferenz,
  xmlString: string,
  meldungEmpfangen?: AktionsMeldungEmpfaenger,
): Promise<'neu' | 'unveraendert' | 'geaendert'> {
  const gelesen = await leseGesetz(referenz, meldungEmpfangen);
  if (gelesen.status === 'nicht-lesbar')
    throw new Error('Das vorhandene Gesetz konnte nicht verlässlich geprüft werden.');
  if (gelesen.status === 'fehlt') return 'neu';
  const bestehendesXML = await ladeGesetzesXML(referenz, meldungEmpfangen);
  if (bestehendesXML === null)
    throw new Error('Die vorhandene Gesetzesdatei konnte nicht gelesen werden.');
  // Fehlende Zeitstempel der Quelldatei allein sind keine Änderung; der Bestand behält Q und N.
  return gesetzesXMLOhneVeraenderlicheFelder(bestehendesXML, referenz) ===
    gesetzesXMLOhneVeraenderlicheFelder(xmlString, referenz)
    ? 'unveraendert'
    : 'geaendert';
}

/** Validiert den Normgeber vor Quellenwahl, taggt idempotent, prüft und speichert.
 * Referenzfehler verhindern den Abschluss nicht; Format-/Speicherfehler ergeben
 * art:fehler. Gezielte Abbrüche der Reparaturzielprüfung bleiben geworfene Fehler.
 */
export function taggeUndSpeichereGesetzesXML(
  xmlString: string,
  kurztitel: string,
  abrufbeginn: Date,
  fortschritt?: (f: ImportFortschritt) => void,
  parseFehlerText?: string,
  istAktualisierung?: false,
  bestehendesGesetz?: GesetzAktualisierungsBestand,
  zielpruefung?: GesetzImportZielpruefung,
  kontext?: ReferenzKontext,
  meldungEmpfangen?: AktionsMeldungEmpfaenger,
  signal?: AbortSignal,
): Promise<ImportEinzelErgebnis>;
export function taggeUndSpeichereGesetzesXML(
  xmlString: string,
  kurztitel: string,
  abrufbeginn: Date,
  fortschritt: ((f: ImportFortschritt) => void) | undefined,
  parseFehlerText: string | undefined,
  istAktualisierung: true,
  bestehendesGesetz?: GesetzAktualisierungsBestand,
  zielpruefung?: GesetzImportZielpruefung,
  kontext?: ReferenzKontext,
  meldungEmpfangen?: AktionsMeldungEmpfaenger,
  signal?: AbortSignal,
): Promise<Abschlussergebnis>;
export async function taggeUndSpeichereGesetzesXML(
  xmlString: string,
  kurztitel: string,
  abrufbeginn: Date,
  fortschritt?: (f: ImportFortschritt) => void,
  parseFehlerText = 'XML konnte nicht gelesen werden.',
  istAktualisierung = false,
  // Für die unveränderte Aktualisierung bleiben geladene Darstellungselemente erhalten.
  bestehendesGesetz?: GesetzAktualisierungsBestand,
  zielpruefung?: GesetzImportZielpruefung,
  kontext?: ReferenzKontext,
  meldungEmpfangen?: AktionsMeldungEmpfaenger,
  signal?: AbortSignal,
): Promise<ImportEinzelErgebnis | Abschlussergebnis> {
  if (!kontext) {
    return mitReferenzKontext((eigenerKontext) => abschliessen(eigenerKontext), meldungEmpfangen);
  }
  return abschliessen(kontext);

  async function abschliessen(
    referenzKontext: ReferenzKontext,
  ): Promise<ImportEinzelErgebnis | Abschlussergebnis> {
    pruefeAktualisierungsabbruch(signal);
    const rohGesetz = parseGesetzesXML(xmlString);
    if (!rohGesetz) {
      return { art: 'fehler', fehler: { grund: 'format', meldung: parseFehlerText } };
    }
    // Leerschutz für alle Quellen: ein Abruf ohne eine einzige Norm (z. B. geänderte
    // Quellstruktur) darf weder einen Bestand überschreiben noch als Gesetz entstehen.
    if (!rohGesetz.elemente.some((element) => element.typ === 'norm')) {
      return {
        art: 'fehler',
        fehler: {
          grund: 'format',
          meldung: `${rohGesetz.kurztitel}: Die Quelle enthält keine Normen.${istAktualisierung ? ' Die bestehende Fassung wurde beibehalten.' : ''}`,
        },
      };
    }
    fortschritt?.({ phase: 'vertaggen', meldung: 'Verweise werden getaggt …' });
    const zeit = isoZeitstempel(abrufbeginn);
    const getaggtesXML = mitGesetzesXMLImportmetadaten(
      await taggeGesetzesXMLMitKontext(xmlString, kurztitel, rohGesetz.normgeber, referenzKontext),
      { quellabrufzeit: zeit, letzteNeuerung: zeit, importweg: 'direkt' },
    );
    pruefeAktualisierungsabbruch(signal);
    const gesetz = parseGesetzesXML(getaggtesXML);
    if (!gesetz) return { art: 'fehler', fehler: { grund: 'format', meldung: parseFehlerText } };

    if (bestehendesGesetz && !istGleichesGesetz(gesetz, bestehendesGesetz)) {
      return {
        art: 'fehler',
        fehler: { grund: 'format', meldung: 'Die Quelle enthält ein anderes Gesetz.' },
      };
    }
    const zielfehler = pruefeImportZiel(gesetz, zielpruefung);
    if (zielfehler) return { art: 'fehler', fehler: zielfehler };

    // Bei gleichem Inhalt bleiben Darstellung und Importweg erhalten.
    if (istAktualisierung) {
      return aktualisiereGesetzesXML(
        gesetz,
        getaggtesXML,
        new Date(zeit),
        fortschritt,
        bestehendesGesetz,
        zielpruefung,
        meldungEmpfangen,
        signal,
      );
    }

    // Erst-Import: keine Vergleichsbasis vorhanden, immer speichern.
    const fehler = await speichereMitFortschritt(
      gesetz,
      getaggtesXML,
      'importiert',
      fortschritt,
      zielpruefung,
      meldungEmpfangen,
    );
    if (fehler) return { art: 'fehler', fehler };

    return { art: 'erfolg', gesetz };
  }
}

function pruefeImportZiel(
  gesetz: GesetzDarstellung,
  zielpruefung?: GesetzImportZielpruefung,
): ImportFehler | null {
  if (!zielpruefung) return null;
  return pruefeReparaturreferenz(zielpruefung.ziel, gesetz);
}

async function aktualisiereGesetzesXML(
  gesetz: GesetzDarstellung,
  getaggtesXML: string,
  abrufbeginn: Date,
  fortschritt?: (f: ImportFortschritt) => void,
  bestehendesGesetz?: GesetzAktualisierungsBestand,
  zielpruefung?: GesetzImportZielpruefung,
  meldungEmpfangen?: AktionsMeldungEmpfaenger,
  signal?: AbortSignal,
): Promise<Abschlussergebnis> {
  const gelesen = await leseGesetz(referenzVon(gesetz), meldungEmpfangen);
  if (gelesen.status === 'nicht-lesbar')
    return {
      art: 'fehler',
      fehler: {
        grund: 'laden',
        meldung: 'Das vorhandene Gesetz konnte nicht verlässlich geprüft werden.',
      },
    };
  const altesXML =
    gelesen.status === 'fehlt'
      ? null
      : await ladeGesetzesXML(referenzVon(gesetz), meldungEmpfangen);
  if (gelesen.status === 'geladen' && altesXML === null)
    return {
      art: 'fehler',
      fehler: {
        grund: 'laden',
        meldung: 'Die vorhandene Gesetzesdatei konnte nicht gelesen werden.',
      },
    };

  if (
    altesXML !== null &&
    gesetzesXMLOhneVeraenderlicheFelder(altesXML, gesetz) ===
      gesetzesXMLOhneVeraenderlicheFelder(getaggtesXML, gesetz)
  ) {
    return bestaetigeUnveraendertesGesetz(
      gesetz,
      altesXML,
      abrufbeginn,
      bestehendesGesetz,
      gelesen.status === 'geladen' ? gelesen.gesetz : undefined,
      fortschritt,
      zielpruefung,
      meldungEmpfangen,
      signal,
    );
  }

  const fehler = await speichereMitFortschritt(
    gesetz,
    getaggtesXML,
    'aktualisiert',
    fortschritt,
    zielpruefung,
    meldungEmpfangen,
    signal,
  );
  if (fehler) return { art: 'fehler', fehler };

  return { art: 'erfolg', gesetz, kategorie: 'aktualisiert' };
}

async function bestaetigeUnveraendertesGesetz(
  gesetz: GesetzDarstellung,
  altesXML: string,
  quellabrufzeit: Date,
  bestehendesGesetz?: GesetzAktualisierungsBestand,
  bestand?: GesetzDarstellung,
  fortschritt?: (f: ImportFortschritt) => void,
  zielpruefung?: GesetzImportZielpruefung,
  meldungEmpfangen?: AktionsMeldungEmpfaenger,
  signal?: AbortSignal,
): Promise<Abschlussergebnis> {
  const infos = leseGesetzInfos(altesXML);
  const altesN = infos?.letzteNeuerung;
  const letzteNeuerung = altesN && altesN <= quellabrufzeit ? altesN : quellabrufzeit;
  const aufgefrischtesXML = mitGesetzesXMLImportmetadaten(altesXML, {
    quellabrufzeit: isoZeitstempel(quellabrufzeit),
    letzteNeuerung: isoZeitstempel(letzteNeuerung),
  });

  fortschritt?.({ phase: 'speichern', meldung: 'Prüfzeitpunkt wird aktualisiert …' });
  // Die native Metadatenoperation erspart eine neue Prüfung der Markierungen.
  const fehler = await speichereMitFehlerErgebnis(
    gesetz,
    aufgefrischtesXML,
    zielpruefung,
    meldungEmpfangen,
    signal,
    altesXML,
  );
  if (fehler) return { art: 'fehler', fehler };

  fortschritt?.({ phase: 'fertig', meldung: `${gesetz.kurztitel}: keine Neuerungen.` });

  const unveraendertesGesetz = {
    ...(bestehendesGesetz?.elemente ? bestehendesGesetz : (bestand ?? gesetz)),
    ...referenzVon(gesetz),
    elemente: bestehendesGesetz?.elemente ?? bestand?.elemente ?? gesetz.elemente,
    quellabrufzeit,
    letzteNeuerung,
    quellabrufzeitVorhanden: true as const,
    letzteNeuerungVorhanden: true as const,
    importweg: infos?.importweg,
  };
  return { art: 'erfolg', gesetz: unveraendertesGesetz, kategorie: 'unveraendert' };
}

async function speichereMitFortschritt(
  gesetz: GesetzDarstellung,
  xml: string,
  aktion: 'importiert' | 'aktualisiert',
  fortschritt?: (f: ImportFortschritt) => void,
  zielpruefung?: GesetzImportZielpruefung,
  meldungEmpfangen?: AktionsMeldungEmpfaenger,
  signal?: AbortSignal,
): Promise<ImportFehler | null> {
  fortschritt?.({ phase: 'speichern', meldung: 'Wird gespeichert …' });
  const fehler = await speichereMitFehlerErgebnis(
    gesetz,
    xml,
    zielpruefung,
    meldungEmpfangen,
    signal,
  );
  if (fehler) return fehler;
  fortschritt?.({ phase: 'fertig', meldung: `${gesetz.kurztitel} erfolgreich ${aktion}.` });
  return null;
}

async function speichereMitFehlerErgebnis(
  gesetz: GesetzDarstellung,
  xml: string,
  zielpruefung?: GesetzImportZielpruefung,
  meldungEmpfangen?: AktionsMeldungEmpfaenger,
  signal?: AbortSignal,
  erwartetesXML?: string,
): Promise<ImportFehler | null> {
  // Gezielte Prüfungsabbrüche bleiben erkennbar; sie sind keine Speicherfehler.
  await zielpruefung?.vorSchreiben();
  pruefeAktualisierungsabbruch(signal);
  return speichereImportGesetz(
    gesetz,
    xml,
    meldungEmpfangen,
    erwartetesXML === undefined ? undefined : { erwartetesXML },
  );
}
