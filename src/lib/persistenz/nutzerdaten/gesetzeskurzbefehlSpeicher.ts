// gesetzeskurzbefehlSpeicher.ts
// Speichert Gesetzeskurzbefehle nach Prüfung unter der Dateisperre.
//
// PERSISTENZ (gesetzeskurzbefehle.xml, AppData – analog lesezeichenSpeicher.ts):
// Dateiformat und Plattform-Übersetzung der Modifier siehe
// gesetzeskurzbefehlDateiformat.ts.

import { erzeugeAktionsMeldungsWeiterleitung } from '@/lib/domain/app/aktionsMeldung';
import { GESETZESKURZBEFEHLE_DATEINAME } from '@/lib/persistenz/kern/kern.index';
import type { AktionsMeldungEmpfaenger } from '@/lib/domain/app/aktionsMeldung';
import type { Gesetzesreferenz } from '@/lib/domain/gesetz/gesetzTypes';
import { gesetzesreferenzSchluessel } from '@/lib/domain/gesetz/gesetzesreferenz';
import { nutzerdatenAenderungMelden } from './nutzerdatenAenderungMelden';
import {
  ausDateiFormat,
  baueGesetzeskurzbefehleXML,
  liesDateiEintraegeAusXML,
  zuDateiFormat,
  type GesetzeskurzbefehlDateiEintrag,
} from './gesetzeskurzbefehlDateiformat';
import {
  gesetzeskurzbefehlGleich,
  pruefeGesetzeskurzbefehl,
  type Gesetzeskurzbefehl,
  type KurzbefehlPruefung,
} from '@/lib/plattform/tastenkuerzel/tastenkuerzel.index';
import { holePlattform } from '@/lib/plattform/tauriHelpers';
import {
  EINSTELLUNGEN_ORDNER,
  sicherstelleOrdner,
  appDatenLesen,
  appDatenLesenGeschuetzt,
  appDatenLesenOderNull,
  appDatenLesenOhneBereinigung,
  mitDateiSperre,
  nutzerdatenSchreiben,
  sichereNutzerdatenVorAenderung,
  appDatenLoeschen,
  meldePersistenzBefund,
} from '@/lib/persistenz/kern/kern.index';

// Die Datei liegt im gemeinsamen Einstellungenordner; alte Root-Level-Dateien
// werden nicht migriert (keine Rückwärtskompatibilität).
import {
  GESETZESKURZBEFEHLE_DATEIPFAD as DATEINAME,
  bereinigeGesetzeskurzbefehlBestand,
  bereinigeGesetzeskurzbefehleXML,
} from './gesetzeskurzbefehlBereinigung';
export { bereinigeGesetzeskurzbefehleBeimStart } from './gesetzeskurzbefehlBereinigung';

export type { Gesetzeskurzbefehl } from '@/lib/plattform/tastenkuerzel/tastenkuerzel.index';

// Lesen / Schreiben (gesetzeskurzbefehle.xml, AppData)

function bestandsmeldungenWeiterleiten(empfangen?: AktionsMeldungEmpfaenger) {
  return (
    empfangen &&
    erzeugeAktionsMeldungsWeiterleitung(empfangen, (meldung) =>
      empfangen({ ...meldung, text: `Bestandsdatei „${DATEINAME}“: ${meldung.text}` }),
    )
  );
}

async function ladeDateiEintraege(
  token?: string,
  empfangen?: AktionsMeldungEmpfaenger,
): Promise<Record<string, GesetzeskurzbefehlDateiEintrag>> {
  const meldungEmpfangen = bestandsmeldungenWeiterleiten(empfangen);
  const xml = meldungEmpfangen
    ? await appDatenLesenGeschuetzt(
        DATEINAME,
        'gesetzeskurzbefehle',
        token,
        undefined,
        meldungEmpfangen,
      )
    : await appDatenLesenGeschuetzt(DATEINAME, 'gesetzeskurzbefehle', token);
  if (xml === null) return {};

  const bereinigt = await bereinigeGesetzeskurzbefehlBestand(xml, token, meldungEmpfangen);
  return bereinigt === null ? {} : liesDateiEintraege(bereinigt, meldungEmpfangen);
}

function liesDateiEintraege(xml: string, meldungEmpfangen?: AktionsMeldungEmpfaenger) {
  const { eintraege: alle, normgeberFehlt } = liesDateiEintraegeAusXML(xml);
  if (normgeberFehlt)
    meldePersistenzBefund(
      {
        typ: 'warnung',
        art: 'hinweis',
        anlass: 'lesen',
        aenderungsstand: 'keine',
        text: 'Einträge ohne Normgeber wurden nicht geladen.',
      },
      ...(meldungEmpfangen ? [meldungEmpfangen] : []),
    );
  return alle;
}

async function schreibeDateiEintraege(
  alle: Record<string, GesetzeskurzbefehlDateiEintrag>,
  token?: string,
): Promise<void> {
  if (Object.keys(alle).length === 0) {
    await sichereNutzerdatenVorAenderung(DATEINAME, token);
    await appDatenLoeschen(DATEINAME, token);
    return;
  }
  await sicherstelleOrdner(EINSTELLUNGEN_ORDNER);
  await nutzerdatenSchreiben(DATEINAME, baueGesetzeskurzbefehleXML(alle), token);
}

export async function ladeAlleGesetzeskurzbefehle(
  token?: string,
): Promise<Record<string, Gesetzeskurzbefehl>> {
  const istMac = (await holePlattform()) === 'macos';
  const dateiEintraege = await ladeDateiEintraege(token);
  const alle: Record<string, Gesetzeskurzbefehl> = {};
  for (const [schluessel, e] of Object.entries(dateiEintraege)) {
    alle[schluessel] = ausDateiFormat(e, istMac);
  }
  return alle;
}

export async function speichereGesetzeskurzbefehl(
  gesetz: Gesetzesreferenz,
  kurzbefehl: Gesetzeskurzbefehl,
  ereignis?: Pick<KeyboardEvent, 'key' | 'code'>,
): Promise<KurzbefehlPruefung> {
  const plattform = await holePlattform();
  const vorpruefung = pruefeGesetzeskurzbefehl(kurzbefehl, plattform, { ereignis });
  if (vorpruefung !== 'ok') return vorpruefung;

  const istMac = plattform === 'macos';
  const schluessel = gesetzesreferenzSchluessel(gesetz);
  let geaendert = false;

  const ergebnis = await mitDateiSperre(DATEINAME, async (token) => {
    const dateiEintraege = await ladeDateiEintraege(token);
    const bestand = Object.fromEntries(
      Object.entries(dateiEintraege).map(([id, eintrag]) => [id, ausDateiFormat(eintrag, istMac)]),
    );
    const pruefung = pruefeGesetzeskurzbefehl(kurzbefehl, plattform, {
      ereignis,
      bestand,
      gesetzesschluessel: schluessel,
    });
    if (pruefung !== 'ok') return pruefung;
    const bisher = bestand[schluessel];
    if (bisher && gesetzeskurzbefehlGleich(bisher, kurzbefehl)) return 'ok';

    dateiEintraege[schluessel] = zuDateiFormat(kurzbefehl, istMac, gesetz);
    await schreibeDateiEintraege(dateiEintraege, token);
    geaendert = true;
    return 'ok';
  });
  if (geaendert) await nutzerdatenAenderungMelden('gesetzeskurzbefehle-geaendert');
  return ergebnis;
}

export async function loescheGesetzeskurzbefehl(gesetz: Gesetzesreferenz): Promise<void> {
  const schluessel = gesetzesreferenzSchluessel(gesetz);
  const ergebnis = await mitDateiSperre(DATEINAME, async (token) => {
    const dateiEintraege = await ladeDateiEintraege(token);
    if (!(schluessel in dateiEintraege)) return false;
    delete dateiEintraege[schluessel];
    await schreibeDateiEintraege(dateiEintraege, token);
    return true;
  });
  if (ergebnis) await nutzerdatenAenderungMelden('gesetzeskurzbefehle-geaendert');
}

export interface GesetzeskurzbefehlImportErgebnis {
  geaendert: boolean;
  verwendbar: number;
  abgelehnt: number;
}

export function zusammenfuehrenGesetzeskurzbefehle(
  importiertesXML: string,
  behalteBestehendeBeiKonflikt = true,
  meldungEmpfangen?: AktionsMeldungEmpfaenger,
): Promise<GesetzeskurzbefehlImportErgebnis> {
  return importiereGesetzeskurzbefehle(
    importiertesXML,
    'zusammenfuehren',
    behalteBestehendeBeiKonflikt,
    meldungEmpfangen,
  );
}

async function importiereGesetzeskurzbefehle(
  importiertesXML: string,
  aktion: 'zusammenfuehren' | 'ersetzen',
  behalteBestehendeBeiKonflikt: boolean,
  meldungEmpfangen?: AktionsMeldungEmpfaenger,
): Promise<GesetzeskurzbefehlImportErgebnis> {
  const importiert = Object.entries(liesDateiEintraege(importiertesXML, meldungEmpfangen));
  if (importiert.length === 0) return { geaendert: false, verwendbar: 0, abgelehnt: 0 };

  const plattform = await holePlattform();
  const istMac = plattform === 'macos';
  const ergebnis = await mitDateiSperre(
    DATEINAME,
    async (token) => {
      const ergebnis = { geaendert: false, verwendbar: 0, abgelehnt: 0 };

      const ersetzen = aktion === 'ersetzen';
      const bestehende = await leseBestandFuerImport(meldungEmpfangen);
      const ziel = ersetzen ? {} : { ...bestehende };
      const bestand = Object.fromEntries(
        Object.entries(ziel).map(([id, eintrag]) => [id, ausDateiFormat(eintrag, istMac)]),
      );

      for (const [schluessel, eintrag] of importiert) {
        const kurzbefehl = ausDateiFormat(eintrag, istMac);
        const bisher = bestand[schluessel];
        const identisch = bisher && gesetzeskurzbefehlGleich(bisher, kurzbefehl);
        if (bisher && !identisch && behalteBestehendeBeiKonflikt) {
          ergebnis.verwendbar++;
          continue;
        }
        const pruefung = pruefeGesetzeskurzbefehl(kurzbefehl, plattform, {
          bestand,
          gesetzesschluessel: schluessel,
        });
        if (pruefung !== 'ok') {
          ergebnis.abgelehnt++;
          continue;
        }
        ergebnis.verwendbar++;
        if (identisch) continue;
        ziel[schluessel] = eintrag;
        bestand[schluessel] = kurzbefehl;
      }
      if (
        ergebnis.verwendbar > 0 &&
        (Object.keys(bestehende).length !== Object.keys(ziel).length ||
          Object.entries(ziel).some(([schluessel, eintrag]) => {
            const bisher = bestehende[schluessel];
            return (
              !bisher ||
              !gesetzeskurzbefehlGleich(
                ausDateiFormat(bisher, istMac),
                ausDateiFormat(eintrag, istMac),
              )
            );
          }))
      ) {
        await ladeDateiEintraege(token, meldungEmpfangen);
        await schreibeDateiEintraege(ziel, token);
        ergebnis.geaendert = true;
      }
      return ergebnis;
    },
    ...(meldungEmpfangen ? [meldungEmpfangen] : []),
  );
  if (ergebnis.geaendert)
    await nutzerdatenAenderungMelden('gesetzeskurzbefehle-geaendert', meldungEmpfangen);
  return ergebnis;
}

/** Prüft den Bestand vor einer möglichen Übernahme ohne Schreibnebenwirkungen. */
async function leseBestandFuerImport(meldungEmpfangen?: AktionsMeldungEmpfaenger) {
  const rohtext = await appDatenLesenOhneBereinigung(
    DATEINAME,
    bestandsmeldungenWeiterleiten(meldungEmpfangen),
  );
  if (rohtext === null) return {};
  try {
    const bereinigt = bereinigeGesetzeskurzbefehleXML(rohtext);
    return liesDateiEintraegeAusXML(bereinigt).eintraege;
  } catch {
    // Ein beschädigter Bestand geht vor dem Schreiben durch den geschützten Lader.
    return {};
  }
}

/**
 * Liest den rohen Gesetzeskurzbefehle-XML-Text, oder null wenn keine Datei
 * existiert. Für den Datei-Import-Inhaltsvergleich (siehe
 * dateiImport.ts).
 */
export async function leseGesetzeskurzbefehleRohtext(
  meldungEmpfangen?: AktionsMeldungEmpfaenger,
): Promise<string | null> {
  return appDatenLesenOderNull(DATEINAME, meldungEmpfangen);
}

export function ersetzeGesetzeskurzbefehleDatei(
  importiertesXML: string,
  meldungEmpfangen?: AktionsMeldungEmpfaenger,
): Promise<GesetzeskurzbefehlImportErgebnis> {
  return importiereGesetzeskurzbefehle(importiertesXML, 'ersetzen', false, meldungEmpfangen);
}

/** Liest die Exportdatei roh und ohne Archivierungs-/Schreibnebenwirkungen. */
export async function leseGesetzeskurzbefehleFuerExport(): Promise<
  Array<{ name: string; inhalt: string }>
> {
  try {
    return [{ name: GESETZESKURZBEFEHLE_DATEINAME, inhalt: await appDatenLesen(DATEINAME) }];
  } catch {
    return [];
  }
}

/** Schreibfreie Eingangsdiagnose für Vergleich und Ersetzen beim Dateiimport. */
export function pruefeGesetzeskurzbefehleImport(
  xml: string,
  meldungEmpfangen: AktionsMeldungEmpfaenger,
): Promise<number> {
  return Promise.resolve().then(
    () => Object.keys(liesDateiEintraege(xml, meldungEmpfangen)).length,
  );
}
