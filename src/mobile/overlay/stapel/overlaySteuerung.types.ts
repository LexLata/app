// Ebenen, Oberflächenzustand und öffentliche Bedienung des mobilen Overlay-Stacks.
import type { Schliessvertrag } from './schliessvertrag';

export type OverlayDarstellung = 'vollbild' | 'teiloverlay';

/** Ebene des Stapels; die Overlayarten legt der Aufrufer fest (MobileApp). */
export interface OverlayOberflaeche {
  scrollposition?: number;
  suchtext?: string;
  volltextGesamtmodus?: boolean;
  /** Anfangsmeldung zum vorbelegten Suchtext (Öffnen-Link ohne Treffer oder mit Fehler). */
  meldung?: string;
  /** Suche ohne Bezug zum angezeigten Gesetz (wie die Suche eines Öffnen-Links). */
  ohneAktivesGesetz?: true;
}

export interface OverlayEbene<A extends string = string> {
  id: number;
  art: A;
  darstellung: OverlayDarstellung;
  oberflaeche?: OverlayOberflaeche;
}

interface AngezeigteEbene<A extends string = string> extends OverlayEbene<A> {
  /** Wird gerade ausgeblendet: nicht bedienbar, nicht mehr Teil des Stapels. */
  schliessend: boolean;
}

type WiederherstellbareEbene<A extends string> = Pick<OverlayEbene<A>, 'art' | 'oberflaeche'> & {
  fokuskennung?: string;
};

export type StapelErsatz<A extends string> = {
  ebenen: readonly (WiederherstellbareEbene<A> & {
    /** Wird unmittelbar vor dem Einsetzen geprüft. */
    istWiederherstellbar?: () => boolean;
    beimEntfernen?: (id: number) => void;
    /** Überträgt die Schließaktion von der angegebenen aktuellen Ebene gleicher Art.
     *  Fehlt eine passende Aktion, gilt `beimEntfernen` aus dem Ersatz. */
    uebernehmeSchliessaktionVon?: number;
  })[];
  /** Entwertet die Vorbereitung bei einer Änderung vor dem Einsetzen. */
  istAktuell: () => boolean;
  uebernehmen: () => void;
};

export interface OverlaySteuerung<A extends string = string> {
  /** Liest den fachlichen Stapel synchron, auch zwischen Ereignis und Render. */
  liesStapel: () => readonly OverlayEbene<A>[];
  /** Prüft den aktuellen Stapel auch während der Ausblendung einer entfernten Ebene. */
  istOffen: (id: number) => boolean;
  stapel: readonly OverlayEbene<A>[];
  /** Gerenderte Ebenen einschließlich der gerade ausgeblendeten. */
  anzeige: readonly AngezeigteEbene<A>[];
  /** Legt eine Ebene oben auf; false bei unzulässiger Kombination. `beimEntfernen`
   *  läuft synchron beim Schließen. Beim Stapelersatz kann der Aufrufer die Aktion
   *  auf eine wiederhergestellte Ebene übertragen, um die Nutzung fortzuführen. */
  oeffne(
    this: void,
    art: A,
    beimEntfernen?: (id: number) => void,
    oberflaeche?: OverlayOberflaeche,
  ): boolean;
  /** Öffnet eine Ebene und liefert ihre ID, bei unzulässiger Kombination undefined.
   *  Der Rückruf erfolgt beim Ende ihrer Anzeige, auch ohne Ausblendanimation. */
  oeffneMitId(art: A, nachAusblenden: (id: number) => void): number | undefined;
  /** Meldet entfernte Ebenen synchron, auch nach Wiederherstellung eines Overlay-Stacks. */
  beimEntfernenAnmelden: (rueckruf: (art: A) => void) => () => void;
  /** Schließt die oberste Ebene gemäß Vertrag, optional nur mit passender ID.
   *  Bei Erfolg läuft der Rückruf im selben Übergang wie das Entfernen. */
  schliesseOberste: (id?: number, danach?: () => void) => Promise<boolean>;
  /** Tauscht die angegebene oberste Ebene nach ihrer Freigabe aus. Tiefere Ebenen
   *  und das Rückkehrziel bleiben erhalten. Bei einem veralteten Auftrag false. */
  ersetzeOberste: (
    id: number,
    art: A,
    beimEntfernen?: (id: number) => void,
    oberflaeche?: OverlayOberflaeche,
  ) => Promise<boolean>;
  /** Liest den Oberflächenzustand einer offenen Ebene, vor dem ersten Render die Vorbelegung. */
  liesOberflaeche: (id: number) => OverlayOberflaeche | undefined;
  /** Interne Zurück-Aktion der passenden obersten Ebene, sonst Schließen. */
  zurueck: (id?: number) => Promise<boolean>;
  /** Liest die vorübergehende Sperre einer Ebene synchron. */
  istGesperrt: (id: number) => boolean;
  /** Bindet eine Geste an den aktuellen Stand der obersten Ebene. */
  pruefungFuerGeste: (id: number) => () => boolean;
  /** Prüft den ganzen Stack. Schließt nur nach ausgeführtem Zielwechsel.
   *  Das Signal der Zielabsicht entwertet ausstehende fachliche Entscheidungen. */
  alleSchliessen: (wechsleZiel: () => boolean, absicht?: AbortSignal) => Promise<boolean>;
  /** Erfasst Overlayarten, Oberflächenwerte und stabile Fokuskennungen. */
  erfasseOberflaeche: () => WiederherstellbareEbene<A>[];
  registriereOberflaeche: (id: number, lesen: () => OverlayOberflaeche) => () => void;
  /** Prüft die Schließverträge und ersetzt den Stapel in einem Übergang, wenn der Ersatz noch gilt. */
  ersetzeStapel: (
    vorbereiten: (gueltig: () => boolean) => Promise<StapelErsatz<A> | undefined>,
    absicht: AbortSignal,
  ) => Promise<boolean>;
  meldeVertrag: (id: number, vertrag: Schliessvertrag | null) => void;
}
