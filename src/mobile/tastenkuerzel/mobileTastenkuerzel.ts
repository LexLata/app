// mobileTastenkuerzel.ts
//
// Zentrale mobile Freigabe der Hardwaretastatur-Kürzel (Plan Mobile 1, Phase 1d):
// Welche IDs des gemeinsamen Katalogs auf Mobile gelten. Belegungen stammen
// ausschließlich aus dem Katalog (tastenkuerzelKatalog.json); hier wird keine
// zweite Belegungsliste geführt. Spätere Fachphasen ergänzen weitere IDs,
// sobald ihre Aktion angebunden ist; die Übersicht in Plan 2 liest dieselbe Freigabe.
//
// CmdOrCtrl bedeutet auf iOS/iPadOS Command, auf Android Strg; die Plattform
// wird ausdrücklich aus der bekannten App-Plattform übergeben. Ist sie
// (z. B. außerhalb von Tauri) unbekannt, gilt die Katalogerkennung unverändert.

import { plattformFallsBekannt } from '@/lib/plattform/tauriHelpers';
import { findeTastenkuerzel } from '@/lib/plattform/tastenkuerzel/tastenkuerzel.index';

const PFEILBEDIENUNG = [
  'scrollen-hoch',
  'scrollen-runter',
  'element-vorheriges',
  'element-naechstes',
  'ueberschrift-vorherige',
  'ueberschrift-naechste',
  'elternelement',
  'elternelement-einklappen',
  'element-aufklappen',
  'element-einzeln-aufklappen',
  'klappstufe-zuklappen',
  'klappstufe-aufklappen',
] as const;

/** Kürzel zum Öffnen der Volltextsuche und zum Wechsel ihres Suchbereichs. */
const VOLLTEXTSUCH_MODUS_TASTENKUERZEL = ['volltext-suche', 'volltext-alle'] as const;

/** Auf Mobile freigegebene Katalog-IDs mit angebundener Aktion. */
const MOBILE_APP_TASTENKUERZEL = [
  'overlays-schliessen',
  'oeffnen',
  'gesetzesuebersicht',
  'einstellungen',
  'export',
  'gesetze-aktualisieren',
  'dateien-importieren',
  ...VOLLTEXTSUCH_MODUS_TASTENKUERZEL,
  'gesetz-info',
  'oeffnen-vorbelegt',
  'oeffnen-paragraf',
  'favorit-speichern',
  'lesezeichen-speichern',
  'alle-lesezeichen-entfernen',
  'verlauf-zurueck',
  'verlauf-vor',
  'markierung-rueckgaengig',
  'markierung-wiederholen',
] as const;

const OEFFNEN_TASTENKUERZEL = [
  'oeffnen-vorherige',
  'oeffnen-naechste',
  'oeffnen-eintrag-oeffnen',
] as const;

const VOLLTEXTSUCH_TASTENKUERZEL = [
  'volltextsuche-vorherige',
  'volltextsuche-naechste',
  'volltextsuche-oeffnen',
] as const;

const GESETZESUEBERSICHT_TASTENKUERZEL = [
  'gesetzesuebersicht-vorherige',
  'gesetzesuebersicht-naechste',
  'gesetzesuebersicht-oeffnen',
] as const;

/** Direkte Markierungsaktionen; wirken nur bei sichtbarer Auswahlleiste (Gesetzestextansicht). */
const MARKIERUNGS_TASTENKUERZEL = [
  'unterstreichen',
  'hervorheben',
  'kommentar',
  'verweismarkierung',
] as const;

const MOBILE_TASTENKUERZEL = [
  ...MOBILE_APP_TASTENKUERZEL,
  ...MARKIERUNGS_TASTENKUERZEL,
  ...PFEILBEDIENUNG,
  ...OEFFNEN_TASTENKUERZEL,
  ...VOLLTEXTSUCH_TASTENKUERZEL,
  ...GESETZESUEBERSICHT_TASTENKUERZEL,
] as const;

/** Liefert die freigegebenen IDs für Erkennung und Tastenkürzelübersicht. */
export function mobileTastenkuerzel() {
  return MOBILE_TASTENKUERZEL;
}

export type MobilesAppTastenkuerzelId = (typeof MOBILE_APP_TASTENKUERZEL)[number];

type MobilePlattform = 'ios' | 'android' | null;

type TastenEreignis = Pick<
  KeyboardEvent,
  'key' | 'code' | 'metaKey' | 'ctrlKey' | 'shiftKey' | 'altKey'
>;

/** Erkennt ein freigegebenes Kürzel; null, wenn die Taste auf Mobile nicht belegt ist. */
export function erkenneMobilesTastenkuerzel(e: TastenEreignis, plattform: MobilePlattform) {
  return erkenneTastenkuerzel(e, plattform, mobileTastenkuerzel());
}

function erkenneTastenkuerzel<Id extends string>(
  e: TastenEreignis,
  plattform: MobilePlattform,
  ids: readonly Id[],
): Id | null {
  const treffer = findeTastenkuerzel(e, ids);
  if (!treffer) return null;
  if (treffer.accelerator.includes('CmdOrCtrl')) {
    if (plattform === 'ios' && !e.metaKey) return null;
    if (plattform === 'android' && !e.ctrlKey) return null;
  }
  return ids.find((id) => id === treffer.id) ?? null;
}

function mobilePlattform() {
  const plattform = plattformFallsBekannt();
  return plattform === 'ios' || plattform === 'android' ? plattform : null;
}

/** Erkennt ein freigegebenes Kürzel für App- und Sammlungsaktionen. */
export function erkenneMobilesAppTastenkuerzel(e: KeyboardEvent) {
  const id = erkenneMobilesTastenkuerzel(e, mobilePlattform());
  return MOBILE_APP_TASTENKUERZEL.find((appId) => appId === id) ?? null;
}

/** Ordnet freigegebene Pfeilkürzel ihren Aktionen in der Textansicht zu. */
export function erkenneMobilePfeilbedienung(e: KeyboardEvent) {
  const id = erkenneTastenkuerzel(e, mobilePlattform(), PFEILBEDIENUNG);
  if (!id) return null;
  if (id === 'klappstufe-aufklappen') return 'auf';
  if (id === 'klappstufe-zuklappen') return 'zu';
  return 'standard';
}

/** Ordnet Cmd/Strg+U bzw. Cmd/Strg+Shift+U der Markierungsart zu. */
export function erkenneMobilesMarkierungskuerzel(e: KeyboardEvent) {
  const id = erkenneTastenkuerzel(e, mobilePlattform(), MARKIERUNGS_TASTENKUERZEL);
  if (id === 'unterstreichen') return 'unterstreichung';
  if (id === 'hervorheben') return 'hervorhebung';
  if (id === 'kommentar' || id === 'verweismarkierung') return id;
  return null;
}

/** Bedienung einer mobilen Trefferliste per Hardwaretastatur. */
export type MobileTrefferlistenaktion = 'vorherige' | 'naechste' | 'oeffnen';

/** Ordnet die drei Katalog-IDs (vorherige, nächste, öffnen) einer Suche ihren Aktionen zu. */
function erkenneTrefferlistenaktion(
  e: KeyboardEvent,
  ids: readonly [string, string, string],
): MobileTrefferlistenaktion | null {
  const id = erkenneTastenkuerzel(e, mobilePlattform(), ids);
  if (id === ids[0]) return 'vorherige';
  if (id === ids[1]) return 'naechste';
  if (id === ids[2]) return 'oeffnen';
  return null;
}

/** Erkennt die Auswahl- und Öffnen-Aktionen in „Gesetz oder Norm öffnen“. */
export function erkenneMobileOeffnenBedienung(e: KeyboardEvent) {
  return erkenneTrefferlistenaktion(e, OEFFNEN_TASTENKUERZEL);
}

/** Erkennt die Auswahl- und Öffnen-Aktionen der mobilen Volltextsuche. */
export function erkenneMobileVolltextsuchbedienung(e: KeyboardEvent) {
  return erkenneTrefferlistenaktion(e, VOLLTEXTSUCH_TASTENKUERZEL);
}

/** Erkennt in der aktiven Suche die gemeinsamen Kürzel zum Wechsel des Suchbereichs. */
export function erkenneMobileVolltextsuchmodus(e: KeyboardEvent) {
  return erkenneTastenkuerzel(e, mobilePlattform(), VOLLTEXTSUCH_MODUS_TASTENKUERZEL);
}

/** Erkennt die Auswahl- und Öffnen-Aktionen der mobilen Gesetzesübersicht. */
export function erkenneMobileGesetzesuebersichtBedienung(e: KeyboardEvent) {
  return erkenneTrefferlistenaktion(e, GESETZESUEBERSICHT_TASTENKUERZEL);
}
