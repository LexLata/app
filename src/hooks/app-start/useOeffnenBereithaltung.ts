// Gemeinsame Reihenfolge nach der ersten Anzeige: Importindizes vorbereiten und Indexcache
// bereithalten, erst danach zuletzt angezeigte Gesetze vorladen.
import { useImportindizesBereithalten } from './useImportindizesBereithalten';
import { useGesetzeVorladen, type Vorladen } from './useGesetzeVorladen';
import { useSuchverzeichnisVorhanden } from './useSuchverzeichnisVorhanden';
import type { AppStartAufgaben } from './useAppStartAufgaben';

/** Stand der ersten Anzeige (Desktop: Starttabs, Mobile: Startziel bzw. Hauptansicht).
 * `fehlgeschlagen`: Startversuch ohne Abschluss beendet (z. B. Restorefehler). */
export type Fensterstart = 'laeuft' | 'abgeschlossen' | 'fehlgeschlagen';

export interface OeffnenBereithaltungAnschluss {
  fensterstart: Fensterstart;
  /** Startanschluss aus useAppStartAufgaben (Pflicht): Bedarfspfad der Importindexvorbereitung
   * und Zurückhaltung der nachrangigen Startschritte bis zum Ende der Bereithaltung. */
  startaufgaben: Pick<
    AppStartAufgaben,
    'importindizesVorbereiten' | 'nachrangigeSchritteZurueckhalten'
  >;
  /** Vorladen des Fensterbestands; undefined, solange kein Bestand besteht. */
  vorladen: Vorladen | undefined;
  /** Nutzerbedarf an Öffnen-Daten (sichtbare Suchansicht): umgeht die Verzögerung und wiederholt
   * nach Teilfehler, Fehlschlag oder Invalidierung. */
  oeffnenBedarf?: boolean;
}

/**
 * Liefert, ob der vollständige Indexcache der aktuellen Generation bereitsteht. Vorladen beginnt
 * erst danach (nur nach abgeschlossenem Fensterstart) und höchstens einmal je Bestand; fehlt das
 * gespeicherte Suchverzeichnis, zusätzlich erst nach dessen erfolgreichem Aufbau;
 * Invalidierung nimmt die Bereitschaft zurück, ohne abgeschlossenes Vorladen zu wiederholen. Ohne
 * Bedarf genau ein automatischer Versuch nach abgeschlossenem Fensterstart; nach Fehlschlag (auch
 * des Fensterstarts) keine neue Vorratsarbeit, nachrangige Startschritte sind dann sofort frei.
 * Fehler werden protokolliert, nicht geworfen.
 */
export function useOeffnenBereithaltung({
  fensterstart,
  startaufgaben,
  vorladen,
  oeffnenBedarf = false,
}: OeffnenBereithaltungAnschluss): boolean {
  const bereit = useImportindizesBereithalten(fensterstart, startaufgaben, oeffnenBedarf);
  const abgeschlossen = fensterstart === 'abgeschlossen';
  const verzeichnisVorhanden = useSuchverzeichnisVorhanden(abgeschlossen && !!vorladen);
  useGesetzeVorladen(abgeschlossen && bereit && verzeichnisVorhanden, vorladen);
  return bereit;
}
