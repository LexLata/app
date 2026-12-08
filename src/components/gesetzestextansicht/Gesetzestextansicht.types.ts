// Gesetzestextansicht.types.ts
// Props-Interface von Gesetzestextansicht – ausgelagert, weil reine Typdefinition
// ohne Logik (siehe Gesetzestextansicht.tsx-Kopfkommentar: dort bleibt nur noch
// Verdrahtung + JSX).
import type {
  NichtSpeicherbaresElement,
  SpeicherbareNorm,
} from '@/lib/domain/aktives-element/aktives-element.index';

import type { VerweisKlickziel } from '@/lib/darstellung/darstellung.index';
import type {
  GesetzDarstellung,
  AbsatzDarstellung,
  NormZusatztext,
  NormDarstellung,
} from '@/lib/domain/gesetz/gesetzTypes';
import type { MarkierungsEintrag } from '@/lib/markierungen/markierungsmodell.types';
import type { AuswahlErgebnis, AuswahlFehler } from '@/lib/domain/textpfad/textpfad.index';
import type { gesetzestextDarstellung, Schriftart } from '@/lib/stil/gesetzTextDarstellung';

import type { FavoritenEintrag } from '@/hooks/favoriten/useFavoritenleiste';

export interface GesetzestextansichtProps {
  gesetz: GesetzDarstellung;
  /**
   * xmlId eines expliziten Sprungziels aus dem Öffnen-Overlay (oder einem
   * anderen gesetzesübergreifenden Aufrufer in App.tsx). Einmalig konsumiert,
   * dann über onInitialNormScrolled gelöscht oder per initialNormKennung erneut ausgelöst.
   *
   * Cross-Component-Brücke: dieser Prop ist die einzige Stelle, an der
   * App.tsx eine Norm-Navigation in Gesetzestextansicht auslösen kann. Alle
   * internen Sprünge (Favoriten, Kontextleiste) laufen über normScrollen.
   */
  initialNorm?: string;
  /** Neue Kennung für einen erneuten Auftrag mit derselben XML-ID. */
  initialNormKennung?: number;
  /** Gespeicherter Index des ersten sichtbaren Elements (In-Session-Wiederherstellung) */
  initialScrollIndex?: number;
  /** Vorzeichenbehafteter Abstand der Rohposition zum Elementanfang inklusive Scrollmargin */
  initialScrollOffsetInItem?: number;
  /** Sichtbarer Index unter der Leiste und derselbe vorzeichenbehaftete Restoreabstand. */
  onScrollIndexChange?: (index: number, offsetInItem: number) => void;
  /** Meldet das ausgeführte Sprungziel, damit der Aufrufer genau dieses löscht. */
  onInitialNormScrolled?: (initialNorm: string) => void;
  /** Gespeicherter Einklapp-Zustand (In-Session-Wiederherstellung, z.B. bei Tab-Wechsel) */
  initialEingeklappteUeberschriften?: Set<string>;
  initialEingeklappteNormen?: Set<string>;
  initialAktivesElementId?: string | null;
  /** Textbedienung entwertet ausstehende Navigation auch ohne Aktivwechsel. */
  onBedienung?: () => void;
  onAktivierung?: (meldung: {
    xmlId: string;
    art: 'sprung' | 'schritt' | 'nachfuehrung' | 'vorgegeben';
  }) => void;
  onEinklappZustandChange?: (
    eingeklappteUeberschriften: Set<string>,
    eingeklappteNormen: Set<string>,
    aktivesElementId: string | null,
  ) => void;
  /** Darstellungswerte aus gesetzestextDarstellung(praeferenzen, plattformart); fehlende
   *  Werte erhalten die zentralen Defaults. Schriftart, Zeilenabstand, Blocksatz und
   *  Silbentrennung (je Gesetzessprache, ermittleSpracheUndTrennung) wendet die Ansicht
   *  lokal an. Bei lesbarer Zeilenlänge (Default) deckelt maxTextSpalteBreite (px bei
   *  Schriftgröße 15, proportional skaliert) die Textspalte, sonst nutzt sie die volle
   *  Breite; die Höhenschätzbreite folgt nach 150 ms Resize-Ruhe unter gehaltenem
   *  Scrollanker. randInline ist der horizontale Textrand je Seite (px),
   *  strukturKontextLeisteGroesse der Faktor der Kontextleiste zur Schriftgröße. */
  darstellung?: Partial<ReturnType<typeof gesetzestextDarstellung>>;
  onTabBezeichnung?: (bezeichnung: string | undefined) => void;
  favoritenVersion?: number;
  /** Aktiviert die Seitenleisten-Tastenkürzel; Standard aus. */
  seitenleistenTastenkuerzel?: boolean;
  /** Dieselben Einträge, die die Hauptansicht bereits in ihre Leisten übernommen hat. */
  seitenleistenFavoriten?: FavoritenEintrag[];
  /** Anfangsladen der gesetzesübergreifenden Leiste abgeschlossen, auch wenn leer. */
  lesezeichenGeladen?: boolean;
  /** Einstellung "Markierungen deaktivieren" (siehe useMarkierungenDeaktiviert.ts)
   *  – bei true werden weder bestehende Markierungen geladen/angezeigt noch
   *  können neue hinzugefügt werden (Hinzufügen wird bereits vorher in
   *  useMarkierungen.ts blockiert). Default false, damit bestehende
   *  Verwendungsstellen ohne diesen Prop unverändert funktionieren. */
  markierungenDeaktiviert?: boolean;
  /** false = Ansicht verdeckt/nicht bedienbar (modale Überdeckung); beendet
   *  die Auswahlleiste. Standard true. */
  auswahlBedienbar?: boolean;
  /** Meldet den Abbruch der aktiven App-Auswahl (Leiste sichtbar) bzw. null,
   *  sobald keine aktiv ist – z. B. für mobiles System-Zurück. */
  onAuswahlAbbruchAendern?: (abbrechen: (() => void) | null) => void;

  /** Klick auf einen (getaggten oder manuell markierten) Verweis – siehe
   *  MarkierungCtx.onVerweisKlick / App.tsx: handleVerweisKlick. */
  onVerweisKlick?: (ausgangsXmlId: string, zielnorm: VerweisKlickziel, neuerTab: boolean) => void;
  /** "Verweis bearbeiten" im Rechtsklick-Kontextmenü eines
   *  'verweismarkierung'-Eintrags (siehe MarkierungCtx.onMarkierungRechtsklick /
   *  useMarkierungen.ts: handleVerweismarkierungBearbeiten). Das
   *  Zusammenstellen/Öffnen des Menüs selbst lebt lokal in dieser Komponente
   *  (markierungValue unten) – dieser Prop wird erst beim tatsächlichen
   *  Klick auf "Bearbeiten" aufgerufen. */
  onVerweisBearbeiten?: (ausgangsXmlId: string, eintrag: MarkierungsEintrag) => void;
  /** Klick auf das Infosymbol (ⓘ) eines Kommentars – öffnet SOFORT das
   *  Kommentar-Hilfsfenster im Bearbeiten-Modus (siehe MarkierungCtx.onKommentarKlick
   *  / useMarkierungen.ts: handleKommentarBearbeiten). Anders als bei
   *  Verweismarkierungen zusätzlich (nicht statt) zum Rechtsklick-Kontextmenü. */
  onKommentarKlick?: (ausgangsXmlId: string, eintrag: MarkierungsEintrag) => void;
  /** "Markierung löschen" im Rechtsklick-Kontextmenü – für ALLE
   *  Markierungstypen (siehe MarkierungCtx.onMarkierungRechtsklick /
   *  useMarkierungen.ts: handleMarkierungLoeschen). */
  onMarkierungLoeschen?: (ausgangsXmlId: string, eintrag: MarkierungsEintrag) => void;
  /** Symbol "U" in der Auswahlleiste (siehe
   *  auswahlleiste.tsx / useAuswahlleiste.ts)
   *  – identischer Handler wie bei ⌘U (useMarkierungen.ts: handleUnterstreichen).
   *  Erhält den beim Anzeigen der Leiste erfassten Auswahlkontext
   *  (überspannende Auswahl als Fehler); Desktop liest weiterhin die
   *  DOM-Auswahl, Mobile nutzt den erfassten Kontext. */
  onUnterstreichen?: (auswahl: AuswahlErgebnis | AuswahlFehler) => void;
  /** Symbol "H" in der Auswahlleiste – identisch zu ⇧⌘U
   *  (useMarkierungen.ts: handleHervorheben); Auswahlkontext wie oben. */
  onHervorheben?: (auswahl: AuswahlErgebnis | AuswahlFehler) => void;
  /** Symbol "§" in der Auswahlleiste – identisch zu ⌘K
   *  (useVerweismarkierungUndKommentarHilfsfenster.ts: handleVerweismarkierungAnfrage). */
  onVerweismarkierungAnfrage?: () => void;
  /** Sprechblasen-Symbol in der Auswahlleiste – identisch zu ⇧⌘K
   *  (useVerweismarkierungUndKommentarHilfsfenster.ts: handleKommentarAnfrage). */
  onKommentarAnfrage?: () => void;
  /** Mobile Anfrage auf Basis der erfassten Textauswahl oder des aktiven Elements. */
  onMobilerVerweisAnfrage?: GesetzestextansichtProps['onMobilerKommentarAnfrage'];
  onMobilerKommentarAnfrage?: (
    auswahl: AuswahlErgebnis | AuswahlFehler | undefined,
    aktivesElementId: string | null | undefined,
    istAktuell: () => boolean,
  ) => void;
  /** Reduziert Einzüge und Bedienelemente der Gesetzestextansicht. */
  minimalistischerModus?: boolean;
  /** Meldet die speicherbare aktive Norm, sonst null und die Bewertung eines nicht speicherbaren
   * aktiven Elements; beim Verdecken oder Abbau folgt null. */
  onSpeicherbareNormAendern?: (
    norm: SpeicherbareNorm | null,
    nichtSpeicherbar?: NichtSpeicherbaresElement | null,
  ) => void;
  /** Meldet der Hauptansicht Favoriten, Aktivzustand und stabile Sprungfunktion.
   * Beim Abbau folgt ein leerer Stand mit wirkungsloser Sprungfunktion. */
  onFavoritenStatusAendern?: (status: {
    istAktuellFavorit: boolean;
    favoritenleisteSichtbar: boolean;
    favoritenEintraege: FavoritenEintrag[];
    favoritAufrufen: (xmlId: string) => void;
  }) => void;
  /** Meldet App.tsx bei jeder Änderung die ⌘→/⌘←-Auslöser + ob bereits
   *  alles auf-/zugeklappt ist (siehe useKlappstufenNavigation.ts) – für die
   *  Auf-/Zuklapp-Buttons in Lesezeichenleiste.tsx. */
  onKlappstufenStatusAendern?: (status: {
    zuklappen: () => void;
    aufklappen: () => void;
    kannZuklappen: boolean;
    kannAufklappen: boolean;
  }) => void;
  /** Mobile Freigabe der Pfeiltasten für die bedienbare Textansicht.
   * standard verwendet die gemeinsame Pfeilaktion, auf/zu die globale Klappstufe.
   * null lässt das Ereignis unberührt. Ohne Freigabefunktion gelten Desktop-Regeln. */
  mobilePfeilbedienung?: (ereignis: KeyboardEvent) => 'standard' | 'auf' | 'zu' | null;
  /** Mobile Freigabe der Markierungskürzel (Cmd/Strg+U, Cmd/Strg+Shift+U).
   * Wirkt nur bei sichtbarer Auswahlleiste und genau wie deren Symbole U/H
   * (onUnterstreichen/onHervorheben); sonst bleibt das Ereignis unberührt.
   * Ohne Freigabefunktion (Desktop) gelten Menü und useMarkierungen. */
  mobileMarkierungskuerzel?: (
    ereignis: KeyboardEvent,
  ) => 'unterstreichung' | 'hervorhebung' | 'kommentar' | 'verweismarkierung' | null;
  /** Sperr-Zustand während der Einführung (useEinfuehrung.ts) – blockiert
   *  gezielt Überschriften-Auswahl/-Einklappen bzw. Normwechsel, damit der
   *  Nutzer nicht versehentlich von dem im aktuellen Schritt erklärten
   *  Element abweicht. undefined außerhalb der Einführung (keine Sperre). */
  einfuehrungSperren?: {
    ueberschriftenGesperrt: boolean;
    einklappenGesperrt: boolean;
    normAuswahlGesperrt: boolean;
  };
}

/** Eigenständiger Norminhalt mit lokal angewendeten Textwerten. */
export interface AbsatzListeProps {
  zusatztexte?: NormZusatztext[];
  absaetze: AbsatzDarstellung[];
  schrift: number;
  satzNeuZeile: boolean;
  markierungen?: MarkierungsEintrag[];
  ausgangsXmlId?: string;
  schriftart?: Schriftart;
  zeilenabstand?: number;
  blocksatz?: boolean;
  silbentrennungAktiviert?: boolean;
  sprache?: string;
}

/** Eigenständige Normvorschau mit den Darstellungsparametern der Ansicht; nutzt die
 *  volle Breite des Elternelements (begrenzt nur durch Textränder und Zeilenlängendeckel). */
export interface NormVorschauProps {
  norm: NormDarstellung;
  /** Ergebnis von gesetzestextDarstellung(praeferenzen, plattformart). */
  darstellung: ReturnType<typeof gesetzestextDarstellung>;
}
