// Klassifiziert Nutzerdaten samt nichtamtlichen Titeln und Einstellungen.
// Speicherwege bestätigen die Speicherung; meldeAenderung meldet nichtamtliche Titel.

import { importiereAusgewaehlteGesetze } from '@/lib/persistenz/nutzerdaten/ausgewaehlteGesetzeSpeicher';
import {
  erzeugeImportAbschluss,
  beschreibeImportFehler,
  type AktionsMeldung,
  type AktionsMeldungEmpfaenger,
} from '@/lib/domain/app/aktionsMeldung';
import { liesPflichtNormgeber } from '@/lib/domain/gesetz/gesetzesreferenz';
import type { Gesetzesreferenz } from '@/lib/domain/gesetz/gesetzTypes';
import { liesXmlWurzel, xmlKind, xmlOhneZeitstempel } from '@/lib/utils/xmlVerarbeitung';
import {
  zusammenfuehrenFavoriten,
  pruefeFavoritenImport,
  leseFavoritenRohtext,
} from '@/lib/persistenz/nutzerdaten/favoritenSpeicher';
import {
  leseNichtamtlicheTitelRohtext,
  ersetzeNichtamtlicheTitelDatei,
} from '@/lib/persistenz/gesetz/gesetz.index';
import {
  zusammenfuehrenLesezeichen,
  pruefeLesezeichenImport,
  leseLesezeichenRohtext,
} from '@/lib/persistenz/nutzerdaten/lesezeichenSpeicher';
import { klassifiziereMarkierungsDatei } from '@/lib/markierungen/dateiaustausch/dateiaustausch.index';
import {
  zusammenfuehrenGesetzeskurzbefehle,
  ersetzeGesetzeskurzbefehleDatei,
  type GesetzeskurzbefehlImportErgebnis,
  pruefeGesetzeskurzbefehleImport,
  leseGesetzeskurzbefehleRohtext,
} from '@/lib/persistenz/nutzerdaten/gesetzeskurzbefehlSpeicher';
import {
  vergleicheEinstellungsbestand,
  wendeEinstellungenXMLAn,
} from '@/lib/einstellungen/einstellungen.index';

import { ImportAbschlussFehler } from '@/lib/import-export/datei-import/dateiImport.types';
import type {
  BerichtEintrag,
  DateiKonflikt,
} from '@/lib/import-export/datei-import/dateiImport.types';

export { erzeugeImportAbschluss };

export function ohneZeitstempel(xml: string, kategorie: EinfacheKategorie): string {
  return xmlOhneZeitstempel(
    xml,
    kategorie === 'nichtamtlicheTitel' ? 'geaendert' : 'verarbeitungszeit',
  );
}

function liesGesetz(inhalt: string): Gesetzesreferenz {
  const infos = xmlKind(liesXmlWurzel(inhalt), 'infos');
  const el = xmlKind(infos, 'gesetz');
  const kurztitel = el?.textContent?.trim();
  if (!kurztitel) throw new Error('Datei ungültig: Gesetzesreferenz fehlt.');
  return { kurztitel, normgeber: liesPflichtNormgeber(el?.getAttribute('normgeber') ?? undefined) };
}

export type EinfacheKategorie =
  | 'favoriten'
  | 'lesezeichen'
  | 'gesetzeskurzbefehle'
  | 'ausgewaehlteGesetze'
  | 'markierung'
  | 'nichtamtlicheTitel'
  | 'einstellungen';

/** Meldet Änderungen an nichtamtlichen Titeln. */
export async function meldeAenderung(
  _kategorie: 'nichtamtlicheTitel',
  gesetz?: Gesetzesreferenz,
): Promise<void> {
  const { emitTo } = await import('@tauri-apps/api/event');
  await emitTo('*', 'gesetze-geaendert', gesetz ? [gesetz] : []);
}

/** Formatabhängiger Bestandsvergleich; Einstellungen verwenden localStorage. */
export interface EinfacheFormatKonfiguration {
  kategorie: Exclude<EinfacheKategorie, 'einstellungen'>;
  /** Kurztitel aus dem Inhalt oder fester Name bei appweiten Daten. */
  name: (inhalt: string) => string;
  gesetz?: (inhalt: string) => Gesetzesreferenz | undefined;
  leseRohtext: (
    name: string,
    gesetz?: Gesetzesreferenz,
    meldungEmpfangen?: AktionsMeldungEmpfaenger,
  ) => Promise<string | null>;
  importiere: (
    name: string,
    inhalt: string,
    gesetz?: Gesetzesreferenz,
    meldungEmpfangen?: AktionsMeldungEmpfaenger,
    zielGeschrieben?: () => void,
  ) => Promise<void>;
  pruefeEingang?: (
    inhalt: string,
    empfangen: AktionsMeldungEmpfaenger,
    gesetz?: Gesetzesreferenz,
  ) => number | Promise<number>;
  meldeAenderung?: (name: string, gesetz?: Gesetzesreferenz) => Promise<void>;
  anzeigename: (name: string) => string;
  /** Gesetzsbezogene Daten tragen einen Kurztitel. */
  hatKurztitel: boolean;
}

/** Fehlender Bestand wird übernommen; Abweichungen werden als Konflikt vorgelegt. */
export async function klassifiziereEinfacheDatei(
  inhalt: string,
  konfig: EinfacheFormatKonfiguration,
): Promise<
  | ({ art: BerichtEintrag['aktion']; kategorie: EinfacheKategorie; name: string } & Pick<
      BerichtEintrag,
      'meldungen' | 'ausgeschlosseneMarkierungen' | 'eingangUnvollstaendig' | 'abschluss'
    >)
  | DateiKonflikt
> {
  const name = konfig.name(inhalt);
  const gesetz = konfig.gesetz?.(inhalt);
  const meldungen: AktionsMeldung[] = [];
  const empfangen: AktionsMeldungEmpfaenger = (meldung) => {
    if (!meldungen.some((vorhanden) => JSON.stringify(vorhanden) === JSON.stringify(meldung)))
      meldungen.push(meldung);
  };
  const anzahl = await konfig.pruefeEingang?.(inhalt, empfangen, gesetz);
  const eingangUnvollstaendig = meldungen.length > 0;
  const befunde = () =>
    meldungen.length
      ? { meldungen, ...(eingangUnvollstaendig ? { eingangUnvollstaendig } : {}) }
      : {};
  if (eingangUnvollstaendig && anzahl === 0)
    return { art: 'nichtUebernommen', kategorie: konfig.kategorie, name, ...befunde() };
  const abschluss =
    konfig.kategorie === 'nichtamtlicheTitel' ? erzeugeImportAbschluss(meldungen) : undefined;
  const empfaenger = abschluss?.meldungEmpfangen ?? empfangen;
  let geschrieben = false;
  try {
    const bestehendRoh = await konfig.leseRohtext(name, gesetz, empfaenger);
    if (bestehendRoh === null) {
      if (gesetz) {
        await konfig.importiere(name, inhalt, gesetz, empfaenger, () => {
          geschrieben = true;
        });
        await konfig.meldeAenderung?.(name, gesetz);
      } else {
        await konfig.importiere(name, inhalt, undefined, empfangen);
        await konfig.meldeAenderung?.(name);
      }
      await abschluss?.warte();
      return {
        art: 'neu',
        kategorie: konfig.kategorie,
        name,
        ...befunde(),
        ...(abschluss ? { abschluss, meldungen } : {}),
      };
    }
    if (
      ohneZeitstempel(bestehendRoh, konfig.kategorie) === ohneZeitstempel(inhalt, konfig.kategorie)
    ) {
      return { art: 'unveraendert', kategorie: konfig.kategorie, name, ...befunde() };
    }
    return {
      art: konfig.kategorie,
      anzeigename: konfig.anzeigename(name),
      kurztitel: konfig.hatKurztitel ? name : undefined,
      ...(gesetz ? { gesetz } : {}),
      importInhalt: inhalt,
      ...befunde(),
    };
  } catch (fehler) {
    return behandleEinfacheSpeicherfehler(
      fehler,
      geschrieben,
      konfig.kategorie,
      name,
      meldungen,
      empfaenger,
      abschluss,
    );
  }
}

/** Folgefehler ändern die bestätigte Übernahme nicht zurück. */
async function behandleEinfacheSpeicherfehler(
  fehler: unknown,
  geschrieben: boolean,
  kategorie: EinfacheKategorie,
  name: string,
  meldungen: AktionsMeldung[],
  empfaenger: AktionsMeldungEmpfaenger,
  abschluss: ReturnType<typeof erzeugeImportAbschluss> | undefined,
) {
  await abschluss?.warte();
  const bericht: BerichtEintrag = {
    kategorie: kategorie,
    aktion: geschrieben ? 'neu' : 'nichtUebernommen',
    name,
    meldungen,
    ...(abschluss ? { abschluss } : {}),
  };
  if (!geschrieben) throw ergaenzeImportFehler(fehler, meldungen, abschluss ? bericht : undefined);
  const grund = fehler instanceof Error ? fehler.message : String(fehler);
  if (!meldungen.some((m) => m.text.includes(grund)))
    empfaenger({
      typ: 'fehler',
      art: 'hinweis',
      anlass: 'synchronisation',
      aenderungsstand: 'vollstaendig',
      text: `Die Datei wurde gespeichert. Bei der anschließenden Verarbeitung ist ein Fehler aufgetreten: ${grund}`,
    });
  const { aktion, ...rest } = bericht;
  return { art: aktion, ...rest, kategorie: kategorie };
}

/** Bereits empfangene Befunde bleiben auch bei abgebrochenem Speicheraufruf sichtbar. */
export function ergaenzeImportFehler(
  fehler: unknown,
  meldungen: readonly AktionsMeldung[],
  bericht?: BerichtEintrag,
): Error {
  const importfehler = beschreibeImportFehler(fehler, meldungen, bericht?.meldungen);
  return bericht ? new ImportAbschlussFehler(importfehler, bericht) : importfehler;
}

const EINFACHE_FORMAT_KONFIGURATION: Record<
  'favoriten-xml' | 'lesezeichen-xml' | 'nichtamtlicheTitel-xml',
  EinfacheFormatKonfiguration
> = {
  'favoriten-xml': {
    kategorie: 'favoriten',
    name: (inhalt) => {
      const name = xmlKind(xmlKind(liesXmlWurzel(inhalt), 'infos'), 'gesetz')?.textContent?.trim();
      if (!name) throw new Error('Datei ungültig: Gesetzesreferenz fehlt.');
      return name;
    },
    gesetz: (inhalt) =>
      xmlKind(xmlKind(liesXmlWurzel(inhalt), 'infos'), 'gesetz')?.hasAttribute('normgeber')
        ? liesGesetz(inhalt)
        : undefined,
    leseRohtext: (_name, gesetz, empfangen) => leseFavoritenRohtext(gesetz!, empfangen),
    pruefeEingang: (inhalt, empfangen, gesetz) => pruefeFavoritenImport(inhalt, gesetz, empfangen),
    importiere: async (_name, inhalt, gesetz, empfangen) => {
      await zusammenfuehrenFavoriten(gesetz!, inhalt, empfangen);
    },
    anzeigename: (name) => `${name} Favoriten`,
    hatKurztitel: true,
  },
  'lesezeichen-xml': {
    kategorie: 'lesezeichen',
    name: () => 'Lesezeichen',
    leseRohtext: (_name, _gesetz, empfangen) => leseLesezeichenRohtext(empfangen),
    pruefeEingang: (inhalt, empfangen) => pruefeLesezeichenImport(inhalt, empfangen),
    importiere: async (_name, inhalt, _gesetz, empfangen) => {
      await zusammenfuehrenLesezeichen(inhalt, empfangen);
    },
    anzeigename: () => 'Lesezeichen',
    hatKurztitel: false,
  },
  'nichtamtlicheTitel-xml': {
    kategorie: 'nichtamtlicheTitel',
    name: (inhalt) => liesGesetz(inhalt).kurztitel,
    gesetz: liesGesetz,
    leseRohtext: (_name, gesetz, empfangen) => leseNichtamtlicheTitelRohtext(gesetz!, empfangen),
    importiere: (_name, inhalt, gesetz, empfangen, geschrieben) =>
      ersetzeNichtamtlicheTitelDatei(gesetz!, inhalt, empfangen, geschrieben),
    meldeAenderung: (_name, gesetz) => meldeAenderung('nichtamtlicheTitel', gesetz),
    anzeigename: (name) => `${name} nichtamtliche Titel`,
    hatKurztitel: true,
  },
};

const GESETZESKURZBEFEHLE = 'Gesetzeskurzbefehle';

async function klassifiziereGesetzeskurzbefehle(inhalt: string) {
  const meldungen: AktionsMeldung[] = [];
  const empfangen = (meldung: AktionsMeldung) => meldungen.push(meldung);
  const anzahl = await pruefeGesetzeskurzbefehleImport(inhalt, empfangen);
  const eingangUnvollstaendig = meldungen.length > 0;
  try {
    if (anzahl > 0) {
      const bestehend = await leseGesetzeskurzbefehleRohtext(empfangen);
      if (
        bestehend !== null &&
        ohneZeitstempel(bestehend, 'gesetzeskurzbefehle') !==
          ohneZeitstempel(inhalt, 'gesetzeskurzbefehle')
      ) {
        return {
          art: 'gesetzeskurzbefehle' as const,
          anzeigename: GESETZESKURZBEFEHLE,
          importInhalt: inhalt,
          ...(meldungen.length ? { meldungen, eingangUnvollstaendig } : {}),
        };
      }
    }
    const { aktion, ...bericht } = await importiereGesetzeskurzbefehleMitBericht(
      inhalt,
      'neu',
      true,
      { meldungen, eingangUnvollstaendig },
    );
    return { art: aktion, ...bericht, kategorie: 'gesetzeskurzbefehle' as const };
  } catch (fehler) {
    throw ergaenzeImportFehler(fehler, meldungen);
  }
}

/** Gemeinsamer Bericht für unmittelbare Importe und entschiedene Importkonflikte. */
export async function importiereGesetzeskurzbefehleMitBericht(
  inhalt: string,
  aktion: 'neu' | 'zusammengefuehrt' | 'ersetzt',
  behalteBestehendeBeiKonflikt: boolean,
  {
    meldungen,
    eingangUnvollstaendig = false,
  }: {
    meldungen: AktionsMeldung[];
    eingangUnvollstaendig?: boolean;
  },
): Promise<BerichtEintrag> {
  const empfangen = (meldung: AktionsMeldung) => {
    if (!meldungen.some((vorhanden) => JSON.stringify(vorhanden) === JSON.stringify(meldung)))
      meldungen.push(meldung);
  };
  const ergebnis =
    aktion === 'ersetzt'
      ? await ersetzeGesetzeskurzbefehleDatei(inhalt, empfangen)
      : await zusammenfuehrenGesetzeskurzbefehle(inhalt, behalteBestehendeBeiKonflikt, empfangen);
  const meldung = kurzbefehlImportMeldung(ergebnis, eingangUnvollstaendig);
  if (meldung) meldungen.push(meldung);
  return {
    kategorie: 'gesetzeskurzbefehle',
    name: GESETZESKURZBEFEHLE,
    aktion:
      ergebnis.verwendbar === 0 ? 'nichtUebernommen' : ergebnis.geaendert ? aktion : 'unveraendert',
    ...(meldungen.length
      ? { meldungen, eingangUnvollstaendig: eingangUnvollstaendig || ergebnis.abgelehnt > 0 }
      : {}),
  };
}

function kurzbefehlImportMeldung(
  { verwendbar, abgelehnt, geaendert }: GesetzeskurzbefehlImportErgebnis,
  eingangUnvollstaendig: boolean,
): AktionsMeldung | undefined {
  if (verwendbar === 0) {
    if (abgelehnt === 0 && eingangUnvollstaendig) return undefined;
    return {
      typ: 'fehler',
      art: 'fehler',
      anlass: 'import',
      aenderungsstand: 'keine',
      text:
        abgelehnt === 0
          ? 'Die Datei enthält keine Gesetzeskurzbefehle.'
          : 'Keine Gesetzeskurzbefehle übernommen. Die enthaltenen Tastenkombinationen sind nicht zulässig oder bereits belegt.',
    };
  }
  if (abgelehnt === 0) return undefined;
  return {
    typ: 'warnung',
    art: 'hinweis',
    anlass: 'import',
    aenderungsstand: geaendert ? 'teilweise' : 'keine',
    text:
      abgelehnt === 1
        ? '1 Gesetzeskurzbefehl konnte nicht übernommen werden, da er nicht zulässig oder bereits belegt ist.'
        : `${abgelehnt} Gesetzeskurzbefehle konnten nicht übernommen werden, da sie nicht zulässig oder bereits belegt sind.`,
  };
}

async function klassifiziereAusgewaehlteGesetze(inhalt: string) {
  const meldungen: AktionsMeldung[] = [];
  const art = await importiereAusgewaehlteGesetze(inhalt, (meldung) => meldungen.push(meldung));
  const name = 'Ausgewählte Gesetze';
  return art === 'konflikt'
    ? { art: 'ausgewaehlteGesetze' as const, anzeigename: name, importInhalt: inhalt }
    : { art, kategorie: 'ausgewaehlteGesetze' as const, name, meldungen };
}

/** Bestandsvergleich; Einstellungen verwenden den aktuellen localStorage. */
export async function verarbeiteEinfacheDatei(
  format:
    | 'favoriten-xml'
    | 'lesezeichen-xml'
    | 'gesetzeskurzbefehle-xml'
    | 'ausgewaehlteGesetze-xml'
    | 'markierung-xml'
    | 'nichtamtlicheTitel-xml'
    | 'einstellungen-xml',
  inhalt: string,
): Promise<
  | ({ art: BerichtEintrag['aktion']; kategorie: EinfacheKategorie; name: string } & Pick<
      BerichtEintrag,
      'meldungen' | 'ausgeschlosseneMarkierungen' | 'eingangUnvollstaendig' | 'abschluss'
    >)
  | DateiKonflikt
> {
  if (format === 'markierung-xml') {
    const ergebnis = await klassifiziereMarkierungsDatei(inhalt);
    if (ergebnis.art === 'fehler') {
      if (!ergebnis.bericht) throw ergebnis.fehler;
      throw new ImportAbschlussFehler(ergebnis.fehler, {
        ...ergebnis.bericht,
        kategorie: 'markierung',
      });
    }
    if (ergebnis.art === 'abweichend') {
      const { art: _art, gesetz, ...befunde } = ergebnis;
      return {
        art: 'markierung',
        anzeigename: `${gesetz.kurztitel} Markierungen`,
        kurztitel: gesetz.kurztitel,
        gesetz,
        importInhalt: inhalt,
        ...befunde,
      };
    }
    return { ...ergebnis, kategorie: 'markierung' };
  }
  if (format === 'einstellungen-xml') {
    const vergleich = vergleicheEinstellungsbestand(inhalt);
    if (vergleich === 'leer' || vergleich === 'nicht-uebertragbar') {
      const { bericht } = await importiereEinstellungen(inhalt, 'neu');
      const { aktion, ...befunde } = bericht;
      return { art: aktion, ...befunde, kategorie: 'einstellungen' };
    }
    if (vergleich === 'gleich') {
      return { art: 'unveraendert', kategorie: 'einstellungen', name: 'Einstellungen' };
    }
    return { art: 'einstellungen', anzeigename: 'Einstellungen', importInhalt: inhalt };
  }
  if (format === 'gesetzeskurzbefehle-xml') return klassifiziereGesetzeskurzbefehle(inhalt);
  if (format === 'ausgewaehlteGesetze-xml') return klassifiziereAusgewaehlteGesetze(inhalt);
  return klassifiziereEinfacheDatei(inhalt, EINFACHE_FORMAT_KONFIGURATION[format]);
}

/** Übernahme und Backup gehören demselben Bericht; ihr Ergebnis bleibt getrennt. */
export async function importiereEinstellungen(inhalt: string, aktion: 'neu' | 'ersetzt') {
  const meldungen: AktionsMeldung[] = [];
  const abschluss = erzeugeImportAbschluss(
    meldungen,
    'Bitte die Einstellungen erneut ändern, um das Backup neu anzustoßen.',
  );
  const ergebnis = await wendeEinstellungenXMLAn(inhalt, abschluss.meldungEmpfangen);
  await abschluss.warte();
  const bericht: BerichtEintrag = {
    kategorie: 'einstellungen',
    name: 'Einstellungen',
    aktion: ergebnis.aenderungsstand === 'keine' ? 'nichtUebernommen' : aktion,
    eingangUnvollstaendig: ergebnis.fehler.length > 0,
    meldungen,
    abschluss,
  };
  return {
    bericht,
    abgelehnt: ergebnis.abgelehnt === true,
  };
}
