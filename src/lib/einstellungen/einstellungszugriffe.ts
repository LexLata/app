// Typisierte Laufzeitzugriffe für die im Einstellungsmodul verwalteten Werte.
import type { Plattformart } from '@/lib/plattform/plattformart';
import { aktuellePlattformart } from '@/lib/plattform/plattformart';
import {
  einstellungswerte,
  type DatenbankAktualisierungsintervall,
  type MobileTastaturModus,
} from './einstellungswerte';
import { meldeEinstellungenGeaendert } from './einstellungenBackup';
import { sendeStorageEvents } from './einstellungenXML';
import * as schluessel from './speicherschluessel';
import { parseEuDurchfuehrungsaktSuche } from './euDurchfuehrungsaktSuche';
import { parseEuFassung } from './euFassung';
import { parseNachbereitungBeiImport } from './nachbereitungBeiImport';
import { STANDARD_EU_FASSUNG } from '@/lib/domain/gesetz/euFassungsvertrag';
import { FARBWAHL_STANDARD, istFarbwahl } from './farbpalette';
import {
  BLOCKSATZ_DEFAULT,
  LEISTEN_SCHRIFT_DEFAULT,
  LESBARE_ZEILENLAENGE_BREITE_DEFAULT,
  LESBARE_ZEILENLAENGE_DEFAULT,
  RANDBREITE_DEFAULT,
  SATZ_NEU_ZEILE_DEFAULT,
  SCHRIFTART_DEFAULT,
  SCHRIFTGROESSE_WERTE,
  SILBENTRENNUNG_DEFAULT,
  STRUKTURKONTEXTLEISTE_GROESSE_DEFAULT,
  ZEILENABSTAND_DEFAULT,
  type LesbareZeilenlaengeBreite,
  type Randbreite,
  type Schriftart,
  type Skalierungsstufe,
} from '@/lib/stil/gesetzTextDarstellung';

/** Zugriff auf einen Einstellungswert mit seinem Standard und der Änderungsbeobachtung. */
export interface Einstellung<T> {
  /** Liest den gespeicherten Wert oder den Standard, wenn der Wert fehlt oder die Auswertung ihn verwirft. */
  lese: () => T;
  /** Speichert einen gültigen Wert und veranlasst bei exportierbaren Werten das Backup.
   * Liefert false, wenn die Speicherung scheitert. */
  schreibe(wert: T): boolean;
  /** Beobachtet bestätigte Änderungen aus diesem und anderen Fenstern, einschließlich
   * Import, Zurücksetzen und gebündelter Übernahme. Liefert die Abmeldung. */
  beobachte(empfangen: (wert: T) => void): () => void;
}

/** Interner Zugriff: speichert ohne Meldung, damit gebündelte Übernahmen erst den Endstand melden. */
interface InterneEinstellung<T> extends Einstellung<T> {
  standard: T;
  speichereOhneMeldung(wert: T): { schluessel: string; roh: string } | undefined;
}

function einstellung<T>(
  schluessel: string,
  standard: T,
  parse: (roh: string) => T | undefined,
  serialisiere: (wert: T) => string = String,
): InterneEinstellung<T> {
  const deute = (roh: string | null) => {
    const wert = roh === null ? undefined : parse(roh);
    return wert === undefined ? standard : wert;
  };
  const lese = () => {
    try {
      return deute(localStorage.getItem(schluessel));
    } catch {
      return standard;
    }
  };
  const speichereOhneMeldung = (wert: T) => {
    const roh = serialisiere(wert);
    try {
      localStorage.setItem(schluessel, roh);
    } catch {
      return undefined;
    }
    return { schluessel, roh };
  };
  return {
    lese,
    standard,
    speichereOhneMeldung,
    schreibe(wert) {
      const gespeichert = speichereOhneMeldung(wert);
      if (!gespeichert) return false;
      meldeBestaetigteAenderungen([gespeichert]);
      return true;
    },
    beobachte(empfangen) {
      const listener = (ereignis: StorageEvent) => {
        if (ereignis.key === schluessel) empfangen(deute(ereignis.newValue));
        else if (ereignis.key === null) empfangen(lese());
      };
      window.addEventListener('storage', listener);
      return () => window.removeEventListener('storage', listener);
    },
  };
}

export type Farbschema = 'system' | 'hell' | 'dunkel';
export type UiGroesse = 'klein' | 'normal' | 'gross';
export type DirektAktualisierungsintervall =
  'taeglich' | 'woechentlich' | 'zweiwoechentlich' | 'nie';
type LinuxTitelleistenPraeferenz = 'nativ' | 'eigene' | null;

const bool = (roh: string) => roh === 'true';
const farbe = (roh: string) => (istFarbwahl(roh) ? roh : FARBWAHL_STANDARD);
const intervall = (roh: string): DirektAktualisierungsintervall => {
  switch (roh) {
    case 'taeglich':
    case 'zweiwoechentlich':
    case 'nie':
      return roh;
    default:
      return 'woechentlich';
  }
};

/** Meldet erst nach allen Schreibvorgängen: gleichfenstrige Beobachter (das native
 * storage-Ereignis erreicht nur andere Fenster) und das verzögerte Backup. */
function meldeBestaetigteAenderungen(gespeichert: readonly { schluessel: string; roh: string }[]) {
  sendeStorageEvents(new Map(gespeichert.map(({ schluessel, roh }) => [schluessel, roh])));
  for (const { schluessel } of gespeichert) meldeEinstellungenGeaendert(schluessel);
}

function schriftgroessenZugriff(plattform: Plattformart): InterneEinstellung<number> {
  const { standard } = SCHRIFTGROESSE_WERTE[plattform];
  return einstellung(schluessel.SCHRIFT_KEY, standard, (roh) =>
    einstellungswerte.schriftgroesse(roh, plattform),
  );
}

const schriftgroesseNachPlattform = {
  desktop: schriftgroessenZugriff('desktop'),
  mobile: schriftgroessenZugriff('mobile'),
};

const alleEinstellungen = {
  abkuerzungenAktiv: einstellung(schluessel.ABKUERZUNGEN_AKTIV_KEY, true, bool),
  appAkzentfarbe: einstellung(schluessel.APP_AKZENTFARBE_KEY, FARBWAHL_STANDARD, farbe),
  appUpdatesAutomatischSuchen: einstellung(
    schluessel.APP_UPDATES_AUTOMATISCH_SUCHEN_KEY,
    true,
    (roh) => roh !== 'false',
  ),
  direktAktualisierungsintervall: einstellung(
    schluessel.DIREKT_AKTUALISIERUNGSINTERVALL_KEY,
    'woechentlich',
    intervall,
  ),
  blocksatz: einstellung(schluessel.BLOCKSATZ_KEY, BLOCKSATZ_DEFAULT, bool),
  /** Übergeordnete Freigabe der LexLata-Datenbank; aus: keinerlei Datenbanknutzung. */
  datenbankVerwenden: einstellung(
    schluessel.DATENBANK_VERWENDEN_KEY,
    true,
    einstellungswerte.datenbankVerwenden,
  ),
  /** Bleibt bei ausgeschalteter Datenbank gespeichert und wirkt nach Reaktivierung wieder. */
  datenbankAktualisierungsintervall: einstellung<DatenbankAktualisierungsintervall>(
    schluessel.DATENBANK_AKTUALISIERUNGSINTERVALL_KEY,
    'sechsstuendlich',
    einstellungswerte.datenbankAktualisierungsintervall,
  ),
  euDurchfuehrungsaktSuche: einstellung(
    schluessel.EU_DURCHFUEHRUNGSAKT_SUCHE_KEY,
    false,
    parseEuDurchfuehrungsaktSuche,
  ),
  euFassung: einstellung(schluessel.EU_FASSUNG_KEY, STANDARD_EU_FASSUNG, parseEuFassung),
  farbschema: einstellung<Farbschema>(schluessel.FARBSCHEMA_KEY, 'system', (roh) =>
    roh === 'hell' || roh === 'dunkel' ? roh : 'system',
  ),
  gesetzestextAkzentfarbe: einstellung(
    schluessel.GESETZESTEXT_AKZENTFARBE_KEY,
    FARBWAHL_STANDARD,
    farbe,
  ),
  markierungsfarbe: einstellung(schluessel.MARKIERUNGSFARBE_KEY, FARBWAHL_STANDARD, farbe),
  leistenSchriftgroesse: einstellung(
    schluessel.LEISTEN_SCHRIFT_KEY,
    LEISTEN_SCHRIFT_DEFAULT,
    Number,
  ),
  leistenTauschen: einstellung(schluessel.LEISTEN_TAUSCHEN_KEY, false, bool),
  lesbareZeilenlaenge: einstellung(
    schluessel.LESBARE_ZEILENLAENGE_KEY,
    LESBARE_ZEILENLAENGE_DEFAULT,
    bool,
  ),
  lesbareZeilenlaengeBreite: einstellung<LesbareZeilenlaengeBreite>(
    schluessel.LESBARE_ZEILENLAENGE_BREITE_KEY,
    LESBARE_ZEILENLAENGE_BREITE_DEFAULT,
    (roh) => roh as LesbareZeilenlaengeBreite,
  ),
  linuxTitelleistenPraeferenz: einstellung<LinuxTitelleistenPraeferenz>(
    schluessel.LINUX_TITELLEISTEN_KEY,
    null,
    (roh) => (roh === 'eigene' || roh === 'nativ' ? roh : null),
    (wert) => wert ?? '',
  ),
  markierungenDeaktiviert: einstellung(schluessel.MARKIERUNGEN_DEAKTIVIERT_KEY, false, bool),
  markierungskonfliktErklaerungGelesen: einstellung(
    schluessel.MARKIERUNGSKONFLIKT_ERKLAERUNG_GELESEN_KEY,
    false,
    bool,
  ),
  minimalistischerModus: einstellung(schluessel.MINIMALISTISCHER_MODUS_KEY, false, bool),
  nachbereitungBeiImport: einstellung(
    schluessel.NACHBEREITUNG_BEI_IMPORT_KEY,
    'aus',
    parseNachbereitungBeiImport,
  ),
  ohnePunkt: einstellung(schluessel.OHNE_PUNKT_KEY, false, bool),
  plattformfremdeUiAnzeigen: einstellung(schluessel.PLATTFORMFREMDE_UI_KEY, false, bool),
  randbreite: einstellung<Randbreite>(
    schluessel.RANDBREITE_KEY,
    RANDBREITE_DEFAULT,
    einstellungswerte.randbreite,
  ),
  roemischeAbsaetze: einstellung(schluessel.ROEMISCHE_ABSAETZE_KEY, false, bool),
  satzNeuZeile: einstellung(schluessel.SATZ_NEU_ZEILE_KEY, SATZ_NEU_ZEILE_DEFAULT, bool),
  schriftart: einstellung<Schriftart>(
    schluessel.SCHRIFTART_KEY,
    SCHRIFTART_DEFAULT,
    (roh) => roh as Schriftart,
  ),
  get schriftgroesse() {
    return schriftgroesseNachPlattform[aktuellePlattformart()];
  },
  seitenleistenGroesse: einstellung(
    schluessel.MOBILE_SEITENLEISTEN_GROESSE_KEY,
    44,
    einstellungswerte.seitenleistenGroesse,
  ),
  seitenleisteLinks: einstellung(
    schluessel.MOBILE_SEITENLEISTE_LINKS_KEY,
    false,
    einstellungswerte.seitenleisteLinks,
  ),
  seitenleistenTastenkuerzel: einstellung(schluessel.SEITENLEISTEN_TASTENKUERZEL_KEY, false, bool),
  silbentrennung: einstellung(schluessel.SILBENTRENNUNG_KEY, SILBENTRENNUNG_DEFAULT, bool),
  strukturKontextLeisteGroesse: einstellung<Skalierungsstufe>(
    schluessel.STRUKTURKONTEXTLEISTE_GROESSE_KEY,
    STRUKTURKONTEXTLEISTE_GROESSE_DEFAULT,
    (roh) => roh as Skalierungsstufe,
  ),
  tastaturModus: einstellung<MobileTastaturModus | null>(
    schluessel.MOBILE_TASTATUR_MODUS_KEY,
    null,
    einstellungswerte.tastaturModus,
  ),
  uiGroesse: einstellung<UiGroesse>(schluessel.UI_GROESSE_KEY, 'normal', (roh) => roh as UiGroesse),
  zeilenabstand: einstellung(schluessel.ZEILENABSTAND_KEY, ZEILENABSTAND_DEFAULT, Number),
};

/** Name einer typisierten Einstellung. */
export type Einstellungsname = keyof typeof alleEinstellungen;
/** Wertetyp je Einstellung. */
export type Einstellungswerte = {
  [N in Einstellungsname]: (typeof alleEinstellungen)[N] extends Einstellung<infer T> ? T : never;
};
const einstellungenIntern: {
  readonly [N in Einstellungsname]: InterneEinstellung<Einstellungswerte[N]>;
} = alleEinstellungen;

/** Typisierte Einstellung je Eigenschaft; Speicheradressen und Rohwerte bleiben intern. */
export const einstellungen: {
  readonly [N in Einstellungsname]: Einstellung<Einstellungswerte[N]>;
} = alleEinstellungen;

function istEinstellungsname(name: string): name is Einstellungsname {
  return Object.hasOwn(alleEinstellungen, name);
}

function speichereOhneMeldung<N extends Einstellungsname>(name: N, wert: Einstellungswerte[N]) {
  return einstellungenIntern[name].speichereOhneMeldung(wert);
}

/** Ergebnis einer gebündelten Übernahme; fehlgeschlagene Werte bleiben unverändert gespeichert. */
export interface Einstellungsuebernahme {
  uebernommen: Einstellungsname[];
  fehlgeschlagen: Einstellungsname[];
}

/** Standardwert einer Einstellung auf dieser Plattform (Wert ohne ausdrückliche Wahl). */
export function standardwert<N extends Einstellungsname>(name: N): Einstellungswerte[N] {
  return einstellungenIntern[name].standard;
}

/** Speichert mehrere Werte ohne Meldung; der Aufrufer meldet die gespeicherten Rohwerte. */
export function speichereEinstellungenOhneMeldung(aenderungen: Partial<Einstellungswerte>): {
  ergebnis: Einstellungsuebernahme;
  gespeichert: { schluessel: string; roh: string }[];
} {
  const ergebnis: Einstellungsuebernahme = { uebernommen: [], fehlgeschlagen: [] };
  const gespeichert: { schluessel: string; roh: string }[] = [];
  for (const name of Object.keys(aenderungen)) {
    if (!istEinstellungsname(name)) continue;
    const wert = aenderungen[name];
    if (wert === undefined) continue;
    const stand = speichereOhneMeldung(name, wert);
    if (stand) {
      gespeichert.push(stand);
      ergebnis.uebernommen.push(name);
    } else ergebnis.fehlgeschlagen.push(name);
  }
  return { ergebnis, gespeichert };
}

/** Speichert mehrere Werte gebündelt. Beobachter in allen Fenstern und das Backup
 * erfahren die übernommenen Werte erst nach dem letzten Schreibvorgang, also nur
 * den Endstand. Scheitert ein Wert, werden die übrigen dennoch übernommen; das
 * Ergebnis trennt bestätigte von nicht gespeicherten Werten. Kein Werfen. */
export function uebernehmeEinstellungen(
  aenderungen: Partial<Einstellungswerte>,
): Einstellungsuebernahme {
  const { ergebnis, gespeichert } = speichereEinstellungenOhneMeldung(aenderungen);
  if (gespeichert.length > 0) meldeBestaetigteAenderungen(gespeichert);
  return ergebnis;
}

/** Liest die aktuelle EU-Import-/Suchpräferenz. */
export const leseEuFassung = einstellungen.euFassung.lese;
/** Liest die aktuelle Nachbereitung beim Import. */
export const leseNachbereitungBeiImport = einstellungen.nachbereitungBeiImport.lese;

const letzterExportOrdner = einstellung<string | null>(
  schluessel.LETZTER_EXPORT_ORDNER_KEY,
  null,
  (roh) => roh,
);

/** Liest den auf diesem Rechner gemerkten Exportordner. */
export const leseLetztenExportOrdner = letzterExportOrdner.lese;
/** Merkt den bestätigten Exportordner ausschließlich auf diesem Rechner. */
export function merkeLetztenExportOrdner(ordner: string): void {
  letzterExportOrdner.schreibe(ordner);
}
