// Automatische Sammelläufe: Direktweg mit Erreichbarkeitsvorprüfung und Datenbankweg
// mit Importindexabgleich. Beide starten nur nach erfolgreicher Registrierung.
import { istVorAktualisierungGeschuetzt } from '@/lib/domain/gesetz/gesetzInfos';
import type { LesbarerSuchverzeichniseintrag } from '@/lib/domain/app/oeffnen/oeffnen.index';
import {
  IMPORTINDEX_KATEGORIEN,
  NORMGEBER_DE_BUND,
  NORMGEBER_DE_BW,
  NORMGEBER_EU,
  type ImportindexKategorie,
} from '@/lib/domain/gesetz/normgeber';
import { istGleichesGesetz } from '@/lib/domain/gesetz/gesetzesreferenz';
import { mitReferenzKontext } from '@/lib/import/intern/importabschluss/importabschluss.index';
import type { AktionsMeldungEmpfaenger } from '@/lib/domain/app/aktionsMeldung';
import { mitAutomatischemImportVorgang } from '@/lib/import/gesetzesimport/importvorgang/importvorgang.index';
import {
  AktualisierungAbgebrochen,
  pruefeAktualisierungsabbruch,
  pruefeQuelleErreichbar,
} from '@/lib/import/intern/quellenabruf/quellenabruf.index';
import {
  ermittleAktualisierbareGesetze,
  ermittleUngeschuetzteGesetze,
} from './aktualisierungsKandidaten';
import type { ImportFehler } from '@/lib/import/intern/importvertrag.types';
import type {
  AutomatischeAktualisierungErgebnis,
  AutomatischeDatenbankaktualisierungErgebnis,
} from './aktualisierung.types';
import {
  istDatenbankFreigegeben,
  liesGespeichertenDatenbankindex,
  rufeDatenbankindexAb,
} from '@/lib/import/intern/datenbankzugriff/datenbankzugriff.index';
import { gleicheImportindizesMitDatenbankAb } from '@/lib/import/importindex/importindex.index';
import {
  aktualisierungsfehlerGrund,
  neueSammelaktualisierung,
  type SammelFortschritt,
} from './gesetzAktualisierung';

interface Beobachtung {
  kandidatenFestgelegt: (kandidaten: LesbarerSuchverzeichniseintrag[]) => void;
  fortschritt: SammelFortschritt;
}

/** Verbindungsausfälle sind still. Jede benötigte Quelle wird einmal geprüft. */
async function filtereErreichbareQuellen(
  gesetze: LesbarerSuchverzeichniseintrag[],
  signal?: AbortSignal,
): Promise<LesbarerSuchverzeichniseintrag[]> {
  const erreichbar = new Set<string>();
  for (const normgeber of IMPORTINDEX_KATEGORIEN) {
    if (!gesetze.some((gesetz) => gesetz.normgeber === normgeber)) continue;
    pruefeAktualisierungsabbruch(signal);
    if (!(await pruefeQuelleErreichbar(normgeber, signal)).fehler) erreichbar.add(normgeber);
  }
  return gesetze.filter((gesetz) => erreichbar.has(gesetz.normgeber));
}

export async function aktualisiereGesetzeAutomatisch(
  faelligeGesetze: LesbarerSuchverzeichniseintrag[],
  meldungEmpfangen?: AktionsMeldungEmpfaenger,
  signal?: AbortSignal,
  beobachtung?: Beobachtung,
): Promise<AutomatischeAktualisierungErgebnis> {
  if (signal?.aborted) return { art: 'abgebrochen' };
  const gesetze = faelligeGesetze.filter((gesetz) => !istVorAktualisierungGeschuetzt(gesetz));
  const vorgang = await mitAutomatischemImportVorgang<AutomatischeAktualisierungErgebnis>(
    async () => {
      try {
        const erreichbare = await filtereErreichbareQuellen(gesetze, signal);
        pruefeAktualisierungsabbruch(signal);
        if (erreichbare.length === 0) return { art: 'keineVerbindung' };
        const auswahl = await ermittleAktualisierbareGesetze(erreichbare);
        pruefeAktualisierungsabbruch(signal);
        if (auswahl.art === 'importindexNichtLesbar') return auswahl;
        beobachtung?.kandidatenFestgelegt(auswahl.kandidaten);
        const auftrag = neueSammelaktualisierung(auswahl.kandidaten);
        const ergebnis = await mitReferenzKontext(
          (kontext) =>
            auftrag.ausfuehren(kontext, beobachtung?.fortschritt, meldungEmpfangen, signal),
          meldungEmpfangen,
        );
        return {
          art: 'ausgefuehrt',
          ergebnis,
          nichtErreichbar: gesetze.length - erreichbare.length,
        };
      } catch (ursache) {
        if (ursache instanceof AktualisierungAbgebrochen) return { art: 'abgebrochen' };
        throw ursache;
      }
    },
  );
  return vorgang.gestartet ? vorgang.ergebnis : { art: 'zurueckgestellt' };
}

const IMPORTINDEX_NAMEN: Record<ImportindexKategorie, string> = {
  [NORMGEBER_DE_BUND]: 'Importindex Bundesrecht',
  [NORMGEBER_DE_BW]: 'Importindex Landesrecht BW',
  [NORMGEBER_EU]: 'Importindex Europarecht',
};

function meldeImportindexfehler(
  kategorie: ImportindexKategorie,
  fehler: ImportFehler,
  empfaenger?: AktionsMeldungEmpfaenger,
): void {
  const name = IMPORTINDEX_NAMEN[kategorie];
  empfaenger?.({
    grund: aktualisierungsfehlerGrund(fehler.grund),
    betroffen: name,
    detail: fehler.meldung,
    text: `${name}: ${fehler.meldung}`,
    typ: 'fehler',
    art: 'fehler',
    anlass: 'import',
    aenderungsstand: 'keine',
  });
}

/** Regulärer automatischer Datenbanklauf: genau ein Indexabruf (außer Konsistenzabruf),
 * damit zuerst alle drei Importindizes unabhängig, dann alle ungeschützten Gesetze mit
 * Angebot ohne zeitlichen Vorfilter und ohne Direktabruf. Ein Indexfehler bleibt still.
 * Ohne Datenbankfreigabe, auch bei Abschalten während des Laufs, endet der Lauf als
 * Abbruch (kein Fortschreiben des Laufzeitpunkts).
 * `importindizes: false` (gezielte Prüfung) lässt den Importindexabgleich aus. */
export async function aktualisiereGesetzeUeberDatenbankAutomatisch(
  gesetze: readonly LesbarerSuchverzeichniseintrag[],
  meldungEmpfangen?: AktionsMeldungEmpfaenger,
  signal?: AbortSignal,
  beobachtung?: Beobachtung,
  { importindizes: mitImportindizes = true }: { importindizes?: boolean } = {},
): Promise<AutomatischeDatenbankaktualisierungErgebnis> {
  if (signal?.aborted || !istDatenbankFreigegeben()) return { art: 'abgebrochen' };
  const vorgang = await mitAutomatischemImportVorgang<AutomatischeDatenbankaktualisierungErgebnis>(
    async () => {
      // Vor dem Abruf lesen: Vergleichsstand für neue EU-Blockaden.
      const vorher = await liesGespeichertenDatenbankindex();
      const abruf = await rufeDatenbankindexAb(signal);
      if (abruf.art === 'fehler') {
        if (abruf.fehler.art === 'abbruch' || signal?.aborted) return { art: 'abgebrochen' };
        console.error('Datenbankindex nicht abrufbar:', abruf.fehler);
        return { art: 'datenbankindexFehler' };
      }
      const { index } = abruf;
      const importindizes = mitImportindizes
        ? await gleicheImportindizesMitDatenbankAb(index, signal)
        : [];
      for (const teil of importindizes)
        if (teil.art === 'fehler')
          meldeImportindexfehler(teil.kategorie, teil.fehler, meldungEmpfangen);
      if (signal?.aborted) return { art: 'abgebrochen' };

      const kandidaten = ermittleUngeschuetzteGesetze(gesetze).filter((gesetz) =>
        index.gesetze.some((eintrag) => istGleichesGesetz(eintrag, gesetz)),
      );
      beobachtung?.kandidatenFestgelegt(kandidaten);
      const auftrag = neueSammelaktualisierung(kandidaten);
      const ergebnis = await mitReferenzKontext(
        (kontext) =>
          auftrag.ausfuehren(kontext, beobachtung?.fortschritt, meldungEmpfangen, signal, {
            index,
            nurDatenbank: { vorherigerIndex: vorher.art === 'gueltig' ? vorher.index : null },
          }),
        meldungEmpfangen,
      );
      return {
        art: 'ausgefuehrt',
        ergebnis,
        importindizes,
      };
    },
  );
  return vorgang.gestartet ? vorgang.ergebnis : { art: 'zurueckgestellt' };
}
