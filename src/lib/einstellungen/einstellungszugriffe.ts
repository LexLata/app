// Typisierte Laufzeitzugriffe für die im Einstellungsmodul verwalteten Werte.
import { meldeEinstellungenGeaendert } from './einstellungenBackup';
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
  SCHRIFTGROESSE_DEFAULT,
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
  /** Liest den gespeicherten Wert oder den Standard, wenn der Speicher fehlt. */
  lese: () => T;
  /** Speichert einen gültigen Wert und veranlasst bei exportierbaren Werten das Backup.
   * Liefert false, wenn die Speicherung scheitert. */
  schreibe(wert: T): boolean;
  /** Beobachtet Änderungen aus anderen Fenstern sowie Import und Zurücksetzen
   * in diesem Fenster. Liefert die Abmeldung. */
  beobachte(empfangen: (wert: T) => void): () => void;
}

function einstellung<T>(
  schluessel: string,
  standard: T,
  parse: (roh: string) => T,
  serialisiere: (wert: T) => string = String,
): Einstellung<T> {
  const deute = (roh: string | null) => (roh === null ? standard : parse(roh));
  const lese = () => {
    try {
      return deute(localStorage.getItem(schluessel));
    } catch {
      return standard;
    }
  };
  return {
    lese,
    schreibe(wert) {
      try {
        localStorage.setItem(schluessel, serialisiere(wert));
      } catch {
        return false;
      }
      meldeEinstellungenGeaendert(schluessel);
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
export type AutoAktualisierungsIntervall = 'taeglich' | 'woechentlich' | 'zweiwoechentlich' | 'nie';
type LinuxTitelleistenPraeferenz = 'nativ' | 'eigene' | null;

const bool = (roh: string) => roh === 'true';
const farbe = (roh: string) => (istFarbwahl(roh) ? roh : FARBWAHL_STANDARD);
const intervall = (roh: string): AutoAktualisierungsIntervall => {
  switch (roh) {
    case 'taeglich':
    case 'zweiwoechentlich':
    case 'nie':
      return roh;
    default:
      return 'woechentlich';
  }
};

/** Typisierte Einstellung je Eigenschaft; Speicheradressen und Rohwerte bleiben intern. */
export const einstellungen = {
  abkuerzungenAktiv: einstellung(schluessel.ABKUERZUNGEN_AKTIV_KEY, true, bool),
  appAkzentfarbe: einstellung(schluessel.APP_AKZENTFARBE_KEY, FARBWAHL_STANDARD, farbe),
  appUpdatesAutomatischSuchen: einstellung(
    schluessel.APP_UPDATES_AUTOMATISCH_SUCHEN_KEY,
    true,
    (roh) => roh !== 'false',
  ),
  autoAktualisierungsIntervall: einstellung(
    schluessel.AUTO_AKTUALISIERUNGS_INTERVALL_KEY,
    'woechentlich',
    intervall,
  ),
  blocksatz: einstellung(schluessel.BLOCKSATZ_KEY, BLOCKSATZ_DEFAULT, bool),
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
  hervorhebungsfarbe: einstellung(schluessel.HERVORHEBUNGSFARBE_KEY, FARBWAHL_STANDARD, farbe),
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
    (roh) => roh as Randbreite,
  ),
  roemischeAbsaetze: einstellung(schluessel.ROEMISCHE_ABSAETZE_KEY, false, bool),
  satzNeuZeile: einstellung(schluessel.SATZ_NEU_ZEILE_KEY, SATZ_NEU_ZEILE_DEFAULT, bool),
  schriftart: einstellung<Schriftart>(
    schluessel.SCHRIFTART_KEY,
    SCHRIFTART_DEFAULT,
    (roh) => roh as Schriftart,
  ),
  schriftgroesse: einstellung(schluessel.SCHRIFT_KEY, SCHRIFTGROESSE_DEFAULT, Number),
  seitenleistenTastenkuerzel: einstellung(schluessel.SEITENLEISTEN_TASTENKUERZEL_KEY, false, bool),
  silbentrennung: einstellung(schluessel.SILBENTRENNUNG_KEY, SILBENTRENNUNG_DEFAULT, bool),
  strukturKontextLeisteGroesse: einstellung<Skalierungsstufe>(
    schluessel.STRUKTURKONTEXTLEISTE_GROESSE_KEY,
    STRUKTURKONTEXTLEISTE_GROESSE_DEFAULT,
    (roh) => roh as Skalierungsstufe,
  ),
  uiGroesse: einstellung<UiGroesse>(schluessel.UI_GROESSE_KEY, 'normal', (roh) => roh as UiGroesse),
  zeilenabstand: einstellung(schluessel.ZEILENABSTAND_KEY, ZEILENABSTAND_DEFAULT, Number),
};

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
