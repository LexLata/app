// Mobile Overlayarten, ihre Darstellung und der daraus abgeleitete Bedienkontext für Tastenkürzel.
import type { Suchziel } from '@/hooks/suchsteuerung/suchsteuerung.index';
/** Mobile Overlays und ihre Darstellungsform (Plan Mobile 1, Phasen 1a, 1c, 4 und 5). */
export const OVERLAY_DARSTELLUNG = {
  /** Suchoverlay: eine Ebene für Norm öffnen und Volltextsuche (Suchmodus im Suchzustand). */
  suche: 'vollbild',
  menue: 'vollbild',
  dateiaustausch: 'vollbild',
  dateiImport: 'vollbild',
  kommentar: 'vollbild',
  verweis: 'vollbild',
  datenschutz: 'vollbild',
  tastenkuerzel: 'vollbild',
  ueber: 'vollbild',
  einstellungen: 'vollbild',
  gesetzesinformation: 'vollbild',
  aktualisieren: 'vollbild',
  aktualisierungsinfos: 'teiloverlay',
  markierungskonflikte: 'vollbild',
  konfliktaktionen: 'teiloverlay',
  konfliktdetail: 'teiloverlay',
  gesetzesuebersicht: 'vollbild',
  gesetzesuebersichtsaktionen: 'teiloverlay',
  favoriten: 'teiloverlay',
  lesezeichen: 'teiloverlay',
  ausgewaehlteGesetze: 'teiloverlay',
} as const;

export type MobileOverlayArt = keyof typeof OVERLAY_DARSTELLUNG;

/**
 * Oberste bedienbare Ansicht für Tastenkürzelfreigaben: Overlayart, beim Suchoverlay sein
 * Suchmodus; `undefined` = Hauptansicht, sofern sie nicht in der Volltextsuche ist.
 */
export type MobileBedienkontext =
  Exclude<MobileOverlayArt, 'suche'> | 'normmodus' | 'volltextmodus' | undefined;

/**
 * Bedienkontext für Tastenkürzel und Freigaben: Art der obersten Ebene, bei der Suchebene ihr
 * Suchmodus; ohne Ebene nur die Volltextsuche der Hauptansicht.
 */
export function mobilerBedienkontext(
  oberste: { id: number; art: MobileOverlayArt } | undefined,
  liesSuchmodus: (id: number) => Suchziel['modus'] | undefined,
  hauptsuchmodus: Suchziel['modus'] | undefined,
): MobileBedienkontext {
  if (!oberste) return hauptsuchmodus === 'volltextmodus' ? 'volltextmodus' : undefined;
  if (oberste.art === 'suche') return liesSuchmodus(oberste.id) ?? 'normmodus';
  return oberste.art;
}

/** Bedarf der Norm-öffnen-Daten: Norm öffnen ist sichtbar oder die Hauptansicht ist die Suche. */
export function oeffnenBedarfImKontext(kontext: MobileBedienkontext, hauptIstSuche: boolean) {
  return kontext === 'normmodus' || hauptIstSuche;
}

/** Listenoverlays (Gesetzesübersicht, Export, Einstellungen) per Taste nur über Hauptansicht, Norm öffnen oder Menü. */
export function listenoverlayImKontext(bedienbar: boolean, kontext: MobileBedienkontext): boolean {
  if (!bedienbar) return false;
  return kontext === undefined || kontext === 'normmodus' || kontext === 'menue';
}

/** Suchziel der Volltextsuche im aktiven Gesetz oder in allen Gesetzen. */
export const volltextIn = (alleGesetze: boolean): Suchziel => ({
  modus: 'volltextmodus',
  bereich: alleGesetze ? 'alleGesetze' : 'aktivesGesetz',
});

/** Volltextsuche per Taste über dem Menü oder der sichtbaren Textansicht. */
export function volltextsucheImKontext(
  kontext: MobileBedienkontext,
  textansichtAktiv: boolean,
): boolean {
  return kontext === 'menue' || textansichtAktiv;
}
