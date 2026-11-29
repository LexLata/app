// Fachlicher Importablauf für MarkierungsXML mit Bestandsvergleich und bestätigter Übernahme.
import {
  beschreibeImportFehler,
  erzeugeAktionsMeldungsWeiterleitung,
  erzeugeImportAbschluss,
  ergaenzeFolgefehler,
  type AktionsMeldung,
} from '@/lib/domain/app/aktionsMeldung';
import type { Gesetzesreferenz } from '@/lib/domain/gesetz/gesetzTypes';
import { sendeMarkierungsAnzeigeAenderung } from '@/lib/markierungen/intern/anzeigeaenderung/anzeigeaenderung.index';
import { xmlOhneZeitstempel } from '@/lib/utils/xmlVerarbeitung';
import { liesMarkierungsGesetz } from '@/lib/markierungen/intern/markierungs-xml/markierungs-xml.index';
import {
  beurteileMarkierungsImport,
  istMarkierungsImportUnveraendert,
  zusammenfuehrenMarkierungen,
  ersetzeMarkierungenDatei,
  leseMarkierungenRohtext,
} from './markierungSpeicher.dateiImport';

interface MarkierungsImportBefunde {
  meldungen?: AktionsMeldung[];
  ausgeschlosseneMarkierungen?: number;
}

interface MarkierungsImportBericht extends MarkierungsImportBefunde {
  name: string;
  aktion: 'nichtUebernommen' | 'unveraendert' | 'ersetzt' | 'zusammengefuehrt';
  abschluss?: ReturnType<typeof erzeugeImportAbschluss>;
}

interface MarkierungsImportAblehnung {
  art: 'fehler';
  fehler: Error;
  bericht?: MarkierungsImportBericht;
}

type MarkierungsImportErstbefund =
  | (MarkierungsImportBefunde & {
      art: 'neu' | 'unveraendert' | 'nichtUebernommen';
      name: string;
      abschluss?: ReturnType<typeof erzeugeImportAbschluss>;
    })
  | (MarkierungsImportBefunde & { art: 'abweichend'; gesetz: Gesetzesreferenz })
  | MarkierungsImportAblehnung;

/** Eingangsdiagnose geht jedem Vergleich und jedem schreibenden Aufruf voraus. */
export async function klassifiziereMarkierungsDatei(
  inhalt: string,
): Promise<MarkierungsImportErstbefund> {
  const gesetz = liesMarkierungsGesetz(inhalt);
  const name = gesetz.kurztitel;
  const gelesen = beurteileMarkierungsImport(inhalt, gesetz);
  const befunde = () => ({
    ...(gelesen.meldungen.length ? { meldungen: gelesen.meldungen } : {}),
    ...(gelesen.ausgeschlossen ? { ausgeschlosseneMarkierungen: gelesen.ausgeschlossen } : {}),
  });
  if (gelesen.ausgeschlossen && gelesen.eintraege.length === 0)
    return { art: 'nichtUebernommen' as const, name, ...befunde() };
  const bestehend = await leseMarkierungenRohtext(gesetz, (meldung) =>
    gelesen.meldungen.push(meldung),
  );
  if (bestehend === null) {
    const abschluss = await uebernehmeNeueMarkierungen(gesetz, gelesen);
    if ('fehler' in abschluss) return abschluss;
    return {
      art: 'neu' as const,
      abschluss,
      name,
      ...befunde(),
      meldungen: gelesen.meldungen,
    };
  }
  if (unveraenderterBestand(gesetz, bestehend, inhalt, gelesen))
    return { art: 'unveraendert' as const, name, ...befunde() };
  return {
    art: 'abweichend',
    gesetz,
    ...befunde(),
  };
}

/** Speicherbestätigung bleibt auch bei anschließender Ereignisablehnung erhalten. */
async function uebernehmeNeueMarkierungen(
  gesetz: Gesetzesreferenz,
  gelesen: ReturnType<typeof beurteileMarkierungsImport>,
): Promise<ReturnType<typeof erzeugeImportAbschluss> | MarkierungsImportAblehnung> {
  const abschluss = erzeugeImportAbschluss(gelesen.meldungen);
  let geschrieben = false;
  try {
    await zusammenfuehrenMarkierungen(
      gesetz,
      gelesen.eintraege,
      true,
      abschluss.meldungEmpfangen,
      () => {
        geschrieben = true;
      },
    );
    await sendeMarkierungsAnzeigeAenderung(gesetz);
  } catch (fehler) {
    if (!geschrieben) {
      await abschluss.warte();
      const bericht = abschluss.hatOffeneFolgelaeufe()
        ? {
            aktion: 'nichtUebernommen' as const,
            name: gesetz.kurztitel,
            meldungen: gelesen.meldungen,
            abschluss,
          }
        : undefined;
      return {
        art: 'fehler',
        fehler: beschreibeImportFehler(fehler, gelesen.meldungen, bericht?.meldungen),
        bericht,
      };
    }
    abschluss.meldungEmpfangen({
      typ: 'fehler',
      art: 'hinweis',
      anlass: 'synchronisation',
      aenderungsstand: 'vollstaendig',
      text: `Die Markierungen wurden gespeichert. Beim anschließenden Abschluss: ${fehler instanceof Error ? fehler.message : String(fehler)}`,
    });
  }
  await abschluss.warte();
  return abschluss;
}

/** Gleiche Eingangsdiagnose für beide Overlayaktionen; Nullübernahme schreibt niemals. */
export async function wendeMarkierungsImportEntscheidungAn(
  inhalt: string,
  aktion: 'ersetzen' | 'zusammenfuehren',
  behalteBestehende: boolean,
): Promise<MarkierungsImportBericht | MarkierungsImportAblehnung> {
  const gesetz = liesMarkierungsGesetz(inhalt);
  const gelesen = beurteileMarkierungsImport(inhalt, gesetz);
  const meldungen = [...gelesen.meldungen];
  const bericht: MarkierungsImportBericht = {
    aktion: 'nichtUebernommen',
    name: gesetz.kurztitel,
    ...(gelesen.ausgeschlossen
      ? { meldungen, ausgeschlosseneMarkierungen: gelesen.ausgeschlossen }
      : {}),
  };
  if (gelesen.ausgeschlossen && gelesen.eintraege.length === 0) return bericht;
  // Beim Ersetzen liegt dieser Vergleich vor der Schreibsperre.
  // Zwei parallele Importe können denselben Bestand prüfen und danach
  // nacheinander schreiben. Der letzte erfolgreiche Schreibvorgang bestimmt den Bestand.
  const bestehend = await leseMarkierungenRohtext(gesetz, (meldung) => {
    (bericht.meldungen ??= meldungen).push(meldung);
  });
  if (bestehend !== null && unveraenderterBestand(gesetz, bestehend, inhalt, gelesen))
    return { ...bericht, aktion: 'unveraendert' };
  const abschluss = erzeugeImportAbschluss(meldungen);
  const empfangen = erzeugeAktionsMeldungsWeiterleitung(abschluss.meldungEmpfangen, (meldung) => {
    if (meldung.anlass !== 'import') abschluss.meldungEmpfangen(meldung);
  });
  let geschrieben = false;
  let geaendert: boolean;
  const bestaetigeSchreiben = () => {
    geschrieben = true;
  };
  try {
    geaendert =
      aktion === 'ersetzen'
        ? await ersetzeMarkierungenDatei(gesetz, inhalt, empfangen, bestaetigeSchreiben)
        : await zusammenfuehrenMarkierungen(
            gesetz,
            gelesen.eintraege,
            behalteBestehende,
            empfangen,
            bestaetigeSchreiben,
          );
    if (geaendert) {
      geschrieben = true;
      await sendeMarkierungsAnzeigeAenderung(gesetz);
    }
  } catch (fehler) {
    if (!geschrieben) {
      await abschluss.warte();
      const fehlerbericht = abschluss.hatOffeneFolgelaeufe()
        ? { ...bericht, meldungen, abschluss }
        : undefined;
      return {
        art: 'fehler',
        fehler: beschreibeImportFehler(fehler, meldungen, fehlerbericht?.meldungen),
        bericht: fehlerbericht,
      };
    }
    geaendert = true;
    ergaenzeFolgefehler(meldungen, fehler);
  }
  void abschluss.warte();
  const erfolgsAktion = aktion === 'ersetzen' ? 'ersetzt' : 'zusammengefuehrt';
  return {
    ...bericht,
    abschluss,
    meldungen,
    aktion: geaendert ? erfolgsAktion : 'unveraendert',
  };
}

/** Teilweise lesbare Eingänge werden anhand ihrer lesbaren Einträge verglichen. */
function unveraenderterBestand(
  gesetz: Gesetzesreferenz,
  bestehend: string,
  inhalt: string,
  gelesen: ReturnType<typeof beurteileMarkierungsImport>,
): boolean {
  return gelesen.ausgeschlossen
    ? istMarkierungsImportUnveraendert(gesetz, bestehend, gelesen.eintraege)
    : xmlOhneZeitstempel(bestehend, 'verarbeitungszeit') ===
        xmlOhneZeitstempel(inhalt, 'verarbeitungszeit');
}
