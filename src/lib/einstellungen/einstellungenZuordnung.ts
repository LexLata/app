// Ordnet die exportierbaren Einstellungen ihren XML-Tags und Plattformarten zu.
import type { Plattformart } from '@/lib/plattform/plattformart';
import {
  ABKUERZUNGEN_AKTIV_KEY as ZITAT_ABKUERZUNGEN_AKTIV_KEY,
  APP_AKZENTFARBE_KEY,
  APP_UPDATES_AUTOMATISCH_SUCHEN_KEY,
  DIREKT_AKTUALISIERUNGSINTERVALL_KEY as INTERVALL_KEY,
  BLOCKSATZ_KEY,
  DATENBANK_AKTUALISIERUNGSINTERVALL_KEY,
  DATENBANK_VERWENDEN_KEY,
  EU_DURCHFUEHRUNGSAKT_SUCHE_KEY,
  EU_FASSUNG_KEY,
  FARBSCHEMA_KEY,
  GESETZESTEXT_AKZENTFARBE_KEY,
  LEISTEN_SCHRIFT_KEY,
  LEISTEN_TAUSCHEN_KEY,
  LESBARE_ZEILENLAENGE_BREITE_KEY,
  LESBARE_ZEILENLAENGE_KEY,
  LINUX_TITELLEISTEN_KEY,
  MARKIERUNGEN_DEAKTIVIERT_KEY,
  MARKIERUNGSFARBE_KEY,
  MINIMALISTISCHER_MODUS_KEY,
  MOBILE_SEITENLEISTEN_GROESSE_KEY,
  MOBILE_SEITENLEISTE_LINKS_KEY,
  MOBILE_TASTATUR_MODUS_KEY,
  NACHBEREITUNG_BEI_IMPORT_KEY,
  OHNE_PUNKT_KEY as ZITAT_OHNE_PUNKT_KEY,
  PLATTFORMFREMDE_UI_KEY,
  RANDBREITE_KEY,
  ROEMISCHE_ABSAETZE_KEY as ZITAT_ROEMISCHE_ABSAETZE_KEY,
  SATZ_NEU_ZEILE_KEY,
  SCHRIFTART_KEY,
  SCHRIFT_KEY,
  SEITENLEISTEN_TASTENKUERZEL_KEY,
  SILBENTRENNUNG_KEY,
  STRUKTURKONTEXTLEISTE_GROESSE_KEY,
  UI_GROESSE_KEY,
  ZEILENABSTAND_KEY,
} from './speicherschluessel';

/**
 * XML-Tags mit Speicherschlüssel und Übertragbarkeit in Exportreihenfolge.
 * 'plattformuebergreifend' gilt zwischen allen Plattformarten, 'gleichartig'
 * für beide Plattformarten jeweils nur bei gleicher Herkunft und gleichem Ziel.
 */
const einstellungsZuordnung = {
  farbschema: [FARBSCHEMA_KEY, 'plattformuebergreifend'],
  appAkzentfarbe: [APP_AKZENTFARBE_KEY, 'plattformuebergreifend'],
  gesetzestextAkzentfarbe: [GESETZESTEXT_AKZENTFARBE_KEY, 'plattformuebergreifend'],
  markierungsfarbe: [MARKIERUNGSFARBE_KEY, 'plattformuebergreifend'],
  schriftgroesse: [SCHRIFT_KEY, 'gleichartig'],
  leistenSchriftgroesse: [LEISTEN_SCHRIFT_KEY, 'desktop'],
  schriftart: [SCHRIFTART_KEY, 'plattformuebergreifend'],
  zeilenabstand: [ZEILENABSTAND_KEY, 'plattformuebergreifend'],
  satzNeuZeile: [SATZ_NEU_ZEILE_KEY, 'plattformuebergreifend'],
  blocksatz: [BLOCKSATZ_KEY, 'plattformuebergreifend'],
  silbentrennung: [SILBENTRENNUNG_KEY, 'plattformuebergreifend'],
  randbreite: [RANDBREITE_KEY, 'plattformuebergreifend'],
  strukturKontextLeisteGroesse: [STRUKTURKONTEXTLEISTE_GROESSE_KEY, 'plattformuebergreifend'],
  lesbareZeilenlaenge: [LESBARE_ZEILENLAENGE_KEY, 'plattformuebergreifend'],
  lesbareZeilenlaengeBreite: [LESBARE_ZEILENLAENGE_BREITE_KEY, 'plattformuebergreifend'],
  uiGroesse: [UI_GROESSE_KEY, 'plattformuebergreifend'],
  markierungenDeaktiviert: [MARKIERUNGEN_DEAKTIVIERT_KEY, 'plattformuebergreifend'],
  minimalistischerModus: [MINIMALISTISCHER_MODUS_KEY, 'desktop'],
  nachbereitungBeiImport: [NACHBEREITUNG_BEI_IMPORT_KEY, 'plattformuebergreifend'],
  euFassung: [EU_FASSUNG_KEY, 'plattformuebergreifend'],
  euDurchfuehrungsaktSuche: [EU_DURCHFUEHRUNGSAKT_SUCHE_KEY, 'plattformuebergreifend'],
  seitenleistenTastenkuerzel: [SEITENLEISTEN_TASTENKUERZEL_KEY, 'desktop'],
  datenbankVerwenden: [DATENBANK_VERWENDEN_KEY, 'plattformuebergreifend'],
  datenbankAktualisierungsintervall: [
    DATENBANK_AKTUALISIERUNGSINTERVALL_KEY,
    'plattformuebergreifend',
  ],
  direktAktualisierungsintervall: [INTERVALL_KEY, 'plattformuebergreifend'],
  linuxTitelleistenPraeferenz: [LINUX_TITELLEISTEN_KEY, 'desktop'],
  plattformfremdeUiAnzeigen: [PLATTFORMFREMDE_UI_KEY, 'desktop'],
  zitatAbkuerzungenAktiv: [ZITAT_ABKUERZUNGEN_AKTIV_KEY, 'plattformuebergreifend'],
  zitatOhnePunkt: [ZITAT_OHNE_PUNKT_KEY, 'plattformuebergreifend'],
  zitatRoemischeAbsaetze: [ZITAT_ROEMISCHE_ABSAETZE_KEY, 'plattformuebergreifend'],
  leistenTauschen: [LEISTEN_TAUSCHEN_KEY, 'desktop'],
  appUpdatesAutomatischSuchen: [APP_UPDATES_AUTOMATISCH_SUCHEN_KEY, 'desktop'],
  seitenleistenGroesse: [MOBILE_SEITENLEISTEN_GROESSE_KEY, 'mobile'],
  seitenleisteLinks: [MOBILE_SEITENLEISTE_LINKS_KEY, 'mobile'],
  tastaturModus: [MOBILE_TASTATUR_MODUS_KEY, 'mobile'],
} as const;

const einstellungen = Object.entries(einstellungsZuordnung);

export function istEinstellungstag(tag: string): boolean {
  return Object.hasOwn(einstellungsZuordnung, tag);
}

/** Gemeinsame Projektion für Export, Leerprüfung, Vergleich und Übernahme. */
export function einstellungenImUmfang(quelle: Plattformart, ziel: Plattformart) {
  return einstellungen.filter(
    ([, [, uebertragbarkeit]]) =>
      uebertragbarkeit === 'plattformuebergreifend' ||
      (quelle === ziel && (uebertragbarkeit === 'gleichartig' || uebertragbarkeit === ziel)),
  );
}
