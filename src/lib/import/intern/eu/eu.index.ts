// eu.index.ts
// Fassade der EU-Quellenkonvertierung; Verzeichnisverwaltung liegt in importindex.
// Verzeichniszugriff und Speicherung liegen hinter ihren jeweiligen Fassaden.

/** Importiert verfügbare deutsche Formex-Fassungen und speichert mit Nachbereitung.
 * Liefert das gemeinsame Importergebnis; trennt Format-, Download-, Verbindungs-
 * und Verfügbarkeitsfehler. Beschafft nach der Erstimport-Fassungsrangfolge des übergebenen
 * Fassungswunschs; nur 404/406 bzw. fehlende Konsolidierung erlauben den Rückfall, den ein
 * optionaler Ersatz vor dem Speichern abwenden kann; nach erfolgreichem Speichern meldet der
 * vorhandene Bannerweg nur einen belegten Fassungsmangel, keine bloße Abweichung vom Wunsch.
 */
export { importiereVomInternetEU } from './gesetzImportEU';

/** Direkte Aktualisierung: gewünschte Fassungsart gezielt beschaffen, sonst die installierte
 * Art regulär prüfen (keine dritte). Ohne geeignetes Angebot `keineUebernahme`, bei
 * Fassungsblockade ein Hinweis über den Meldungskanal. */
export { aktualisierungVomInternetEU } from './euAktualisierung';

/** Speicherfreie Beschaffung mit unterscheidbaren Ergänzungsursachen und Offline-Konvertierung. */
export { ladeEuQuelle } from './euDownload';
export type { EuHerkunft, EuQuelle, EuDownload } from './euDownload';
export { konvertiereEuKonsolidierung, konvertiereEuQuelle } from './euKonvertierung';

export { extrahiereEuErwaegungsgruende } from './erwaegungsgruendeEU';

export { ladeFormex, ladeKonsolidierungen, waehleKonsolidierung } from './cellar';
