// Verbindet die Verweismarkierungsbearbeitung und den Zielgesetzimport mit dem Hilfsfenster.
import {
  erzeugeAktionsMeldungsWeiterleitung,
  type AktionsMeldung,
  type AktionsMeldungEmpfaenger,
} from '@/lib/domain/app/aktionsMeldung';
import {
  gesetzesreferenzSchluessel,
  istGleichesGesetz,
} from '@/lib/domain/gesetz/gesetzesreferenz';
import { meldePersistenzBefund } from '@/lib/persistenz/kern/kern.index';
import type { GesetzLader } from '@/lib/gesetz-laden/gesetz-laden.index';
import type { GesetzLadeabschluss } from '@/lib/persistenz/gesetz/gesetz.index';
import type { Gesetzesreferenz } from '@/lib/domain/gesetz/gesetzTypes';
import {
  baueAktualisierungsNachricht,
  type AktualisierungsKategorie,
  type AktualisierungsErgebnis,
  type GesetzesreferenzImportErgebnis,
  type ImportEinzelErgebnis,
} from '@/lib/import/gesetzesimport/gesetzesimport.index';
import {
  speichereVerweismarkierungsEintrag,
  type VerweismarkierungBefund,
} from '@/lib/markierungen/intern/eintragsbearbeitung/eintragsbearbeitung.index';
import type {
  VerweismarkierungKontext,
  VerweismarkierungAnfrage,
} from './markierungen.hilfsfensterKontext';
import {
  schliesseMarkierungsspeicherungAb,
  type DirekteHistorienuebernahme,
} from './speicherAbschluss';
import type { MarkierungsSpeicherAbschluss } from './markierungsUebertragung';

export type SpeichernErgebnisVerweismarkierung =
  VerweismarkierungBefund | MarkierungsSpeicherAbschluss;

/** Speichert gemeinsam; Desktop bestätigt per Fensterübertragung,
 *  Mobile übernimmt die bestätigte Aktion synchron und ohne Fenstertransport. */
export async function speichereVerweismarkierung(
  kontext: VerweismarkierungKontext,
  ladeGesetz: GesetzLader,
  verweistext: string,
  textbezug: boolean,
  ohneElementstand: boolean,
  fehlgeschlageneImports: ReadonlyMap<string, string | undefined>,
  gewaehlt?: Map<string, Gesetzesreferenz>,
  signal?: AbortSignal,
  meldungEmpfangen?: AktionsMeldungEmpfaenger,
): Promise<SpeichernErgebnisVerweismarkierung>;
export async function speichereVerweismarkierung(
  kontext: VerweismarkierungAnfrage & DirekteHistorienuebernahme,
  ladeGesetz: GesetzLader,
  verweistext: string,
  textbezug: boolean,
  ohneElementstand: boolean,
  fehlgeschlageneImports: ReadonlyMap<string, string | undefined>,
  gewaehlt?: Map<string, Gesetzesreferenz>,
  signal?: AbortSignal,
  meldungEmpfangen?: AktionsMeldungEmpfaenger,
): Promise<VerweismarkierungBefund | { art: 'erfolg' }>;
export async function speichereVerweismarkierung(
  kontext: VerweismarkierungKontext | (VerweismarkierungAnfrage & DirekteHistorienuebernahme),
  ladeGesetz: GesetzLader,
  verweistext: string,
  textbezug: boolean,
  ohneElementstand: boolean,
  fehlgeschlageneImports: ReadonlyMap<string, string | undefined>,
  gewaehlt = new Map<string, Gesetzesreferenz>(),
  signal?: AbortSignal,
  meldungEmpfangen?: AktionsMeldungEmpfaenger,
): Promise<SpeichernErgebnisVerweismarkierung> {
  const { gesetz, ausgangsstelle, auswahl, bearbeiten } = kontext;
  const befund = await speichereVerweismarkierungsEintrag(
    { gesetz, ausgangsstelle, auswahl, bearbeiten },
    ladeGesetz,
    verweistext,
    textbezug,
    ohneElementstand,
    fehlgeschlageneImports,
    gewaehlt,
    meldungEmpfangen,
  );
  return schliesseMarkierungsspeicherungAb(befund, kontext, signal);
}

/** Erfolgsantworten gelten ausschließlich für genau die angeforderte Referenz. */
function importFehler(
  gesetz: Gesetzesreferenz,
  ergebnis: ImportEinzelErgebnis,
): string | undefined {
  if (ergebnis.art === 'fehler') return ergebnis.fehler.meldung;
  return istGleichesGesetz(ergebnis.gesetz, gesetz)
    ? undefined
    : 'Das angeforderte Gesetz konnte nicht importiert werden.';
}

// ---------------------------------------------------------------------------
// versucheFehlendeGesetzeImportieren – Kern von importVersuchen()
// ---------------------------------------------------------------------------

/** Vollständige Gesetzesreferenz + der konkrete Fehlertext des zuletzt gescheiterten
 *  Import-/Aktualisierungsversuchs (z.B. FEHLERTEXT_KEINE_VERBINDUNG aus
 *  internetVerbindung.ts, oder "„X“ wurde im Importindex … nicht gefunden.") –
 *  fehler ist optional, da ein völlig unerwarteter Fehlschlag ohne
 *  gesetztes ergebnis.fehler theoretisch möglich bleibt. */
interface FehlgeschlagenerImport {
  gesetz: Gesetzesreferenz;
  fehler?: string;
}

/** Flüchtige Arbeitsabschlüsse, unabhängig von Verweistext-/Verweisspeicherung und Anzeige.
 * Ein Import kann bereits gespeichert sein, obwohl sein frisches Laden scheitert.
 * Ohne bestätigten Abschluss behaupten wir keinen bestimmten Änderungsstand. */
type ImportVersuchAbschluss = { meldungen: AktionsMeldung[] } & (
  | { gesetz: Gesetzesreferenz; art: 'import'; ergebnis: GesetzesreferenzImportErgebnis }
  | { gesetz: Gesetzesreferenz; art: 'aktualisierung'; ergebnis: AktualisierungsErgebnis }
  | { gesetz: Gesetzesreferenz; art: 'nichtAbgeschlossen'; fehler: string }
);

export interface ImportVersuchErgebnis {
  /** Mindestens ein Ziel ist für eine erneute Verweistextprüfung verfügbar;
   * kein Nachweis einer Speicherung oder Inhaltsänderung. */
  mindestensEinErfolg: boolean;
  bestandspruefung: GesetzLadeabschluss;
  /** Zugeordnete Rohbefunde, auch ohne weiterleitenden Empfänger; spätere
   * Folgeläufe ergänzen die Bündel bis zum begrenzten Abschlusswarten. */
  bestandsMeldungen: AktionsMeldung[];
  abschluesse: ImportVersuchAbschluss[];
  aktualisierungsHinweis: string | null;
  /** Gescheiterte Zielvorbereitung, Import-/Aktualisierungsversuche
   *  inkl. konkretem Fehlertext – der Aufrufer trägt diese in seine eigene
   *  fehlgeschlageneImportsRef-Map ein (Mutation bleibt bewusst dort, siehe
   *  Kopfkommentar). */
  neuFehlgeschlagen: FehlgeschlagenerImport[];
}

async function pruefeImportZiel(
  gesetz: Gesetzesreferenz,
  ladeGesetz: GesetzLader,
  bestandspruefung: GesetzLadeabschluss,
  empfangen: AktionsMeldungEmpfaenger | undefined,
) {
  try {
    const geladen = await ladeGesetz(gesetz, empfangen);
    bestandspruefung.befunde.push(...geladen.befunde);
    if (geladen.befunde.some((befund) => befund.status === 'ordner_unlesbar'))
      bestandspruefung.ordnerLesbar = false;
    if (geladen.status === 'geladen') bestandspruefung.liste.push(geladen.gesetz);
    return geladen;
  } catch (fehler) {
    console.error('Zielgesetz konnte nicht geladen werden:', fehler);
    return undefined;
  }
}

/** Ohne geeignete Aktualisierung bleibt das installierte Ziel unverändert verfügbar (kein Fehler). */
function aktualisierungsfehler(gesetz: Gesetzesreferenz, ergebnis: AktualisierungsErgebnis) {
  return ergebnis.art === 'keineUebernahme' ? undefined : importFehler(gesetz, ergebnis);
}

/** Importiert fehlende Ziele und aktualisiert installierte Ziele mit ausdrücklicher Freigabe.
 * Zwischenzeitlich installierte Ziele stehen ohne Aktualisierung zur erneuten Auflösung bereit. */
export async function versucheFehlendeGesetzeImportieren(
  zielgesetze: Gesetzesreferenz[],
  ladeGesetz: GesetzLader,
  meldungEmpfangen?: AktionsMeldungEmpfaenger,
  aktualisierungsfreigaben: readonly Gesetzesreferenz[] = [],
): Promise<ImportVersuchErgebnis> {
  const { importiereGesetzesreferenz, aktualisiereGesetz } =
    await import('@/lib/import/gesetzesimport/gesetzesimport.index');
  // Originalbefunde bleiben beim jeweiligen Arbeitsabschluss. Die Weiterleitung
  // erhält insbesondere die Folgelaufregistrierung; Anzeige und Deduplizierung
  // entscheidet ausschließlich die Ergebnisaufbereitung im Hilfsfenster.
  const empfaengerFuer = (meldungen: AktionsMeldung[]) =>
    erzeugeAktionsMeldungsWeiterleitung(meldungEmpfangen ?? (() => {}), (meldung) => {
      meldungen.push(meldung);
      meldePersistenzBefund(meldung, meldungEmpfangen);
    });
  const bestandsMeldungen: AktionsMeldung[] = [];
  const bestandspruefung: GesetzLadeabschluss = { liste: [], befunde: [], ordnerLesbar: true };
  const abschluesse: ImportVersuchAbschluss[] = [];

  let mindestensEinErfolg = false;
  const neuFehlgeschlagen: FehlgeschlagenerImport[] = [];
  const aktualisierungsErgebnisse: {
    kurztitel: string;
    kategorie: AktualisierungsKategorie;
  }[] = [];
  const neuZuImportieren: Gesetzesreferenz[] = [];

  const nichtAbgeschlossen = (
    gesetz: Gesetzesreferenz,
    fehler: string,
    meldungen: AktionsMeldung[] = [],
  ) => {
    abschluesse.push({ gesetz, meldungen, art: 'nichtAbgeschlossen', fehler });
    neuFehlgeschlagen.push({ gesetz, fehler });
  };

  const freigaben = new Set(aktualisierungsfreigaben.map(gesetzesreferenzSchluessel));
  for (const gesetz of zielgesetze) {
    const geladen = await pruefeImportZiel(
      gesetz,
      ladeGesetz,
      bestandspruefung,
      empfaengerFuer(bestandsMeldungen),
    );
    if (!geladen || geladen.status === 'nicht-lesbar') {
      nichtAbgeschlossen(gesetz, 'Das Gesetz konnte nicht verlässlich geladen werden.');
      continue;
    }
    const bestehendesGesetz = geladen.status === 'geladen' ? geladen.gesetz : undefined;
    if (!bestehendesGesetz) {
      neuZuImportieren.push(gesetz);
      continue;
    }

    if (!freigaben.has(gesetzesreferenzSchluessel(gesetz))) {
      mindestensEinErfolg = true;
      continue;
    }

    const meldungen: AktionsMeldung[] = [];
    let ergebnis: AktualisierungsErgebnis;
    try {
      ergebnis = await aktualisiereGesetz(bestehendesGesetz, undefined, empfaengerFuer(meldungen));
    } catch (fehler) {
      console.error('Gesetzesaktualisierung konnte nicht abgeschlossen werden:', fehler);
      nichtAbgeschlossen(
        gesetz,
        'Die Aktualisierung konnte nicht abgeschlossen werden.',
        meldungen,
      );
      continue;
    }
    abschluesse.push({ gesetz, art: 'aktualisierung', ergebnis, meldungen });
    const fehler = aktualisierungsfehler(gesetz, ergebnis);
    if (fehler !== undefined) {
      // Siehe ImportVersuchErgebnis.neuFehlgeschlagen: merkt sich den
      // ECHTEN Fehlschlag samt konkretem Fehlertext für die nächste
      // speichern()-Fehlermeldung beim Aufrufer.
      neuFehlgeschlagen.push({ gesetz, fehler });
      continue;
    }
    mindestensEinErfolg = true;
    if (ergebnis.art === 'erfolg')
      aktualisierungsErgebnisse.push({
        kurztitel: bestehendesGesetz.kurztitel,
        kategorie: ergebnis.kategorie,
      });
  }

  const importErgebnisse = await Promise.all(
    neuZuImportieren.map(
      async (gesetz): Promise<Exclude<ImportVersuchAbschluss, { art: 'aktualisierung' }>> => {
        const meldungen: AktionsMeldung[] = [];
        try {
          const ergebnis = await importiereGesetzesreferenz(
            gesetz,
            undefined,
            empfaengerFuer(meldungen),
          );
          return { gesetz, art: 'import', ergebnis, meldungen };
        } catch (fehler) {
          // Alle gestarteten Worker werden abgewartet. Ein unerwarteter Abbruch
          // darf weder andere Abschlüsse noch ihre wichtigen Hinweise verlieren.
          console.error('Gesetzesimport konnte nicht abgeschlossen werden:', fehler);
          return {
            gesetz,
            art: 'nichtAbgeschlossen',
            meldungen,
            fehler: 'Der Import konnte nicht abgeschlossen werden.',
          };
        }
      },
    ),
  );
  importErgebnisse.forEach((abschluss) => {
    abschluesse.push(abschluss);
    const fehler =
      abschluss.art === 'nichtAbgeschlossen'
        ? abschluss.fehler
        : importFehler(abschluss.gesetz, abschluss.ergebnis);
    if (fehler === undefined) {
      mindestensEinErfolg = true;
      return;
    }
    neuFehlgeschlagen.push({ gesetz: abschluss.gesetz, fehler });
  });

  // Hinweis nur, wenn tatsächlich mindestens ein bereits installiertes
  // Gesetz aktualisiert wurde (Neu-Importe haben ihre eigene Erfolgs-
  // Rückmeldung über speichern()/fehler). Wird hinter der bestehenden
  // Fehlermeldung angezeigt (siehe VerweismarkierungFormular.tsx).
  return {
    mindestensEinErfolg,
    bestandspruefung,
    bestandsMeldungen,
    abschluesse,
    aktualisierungsHinweis: baueAktualisierungsNachricht(aktualisierungsErgebnisse),
    neuFehlgeschlagen,
  };
}
