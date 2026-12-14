// suchzustand.ts
// Reine Übergangsregeln einer Suchsitzung (Suchmodus, Suchbereich, Suchtext, Vorbelegung).
import type { SuchOverlayVorbelegung } from '@/lib/domain/app/appTypes';

type Suchmodus = 'normmodus' | 'volltextmodus';
export type Suchbereich = 'aktivesGesetz' | 'alleGesetze';
export type Suchziel = { modus: 'normmodus' } | { modus: 'volltextmodus'; bereich: Suchbereich };

export interface Suchsitzung {
  readonly modus: Suchmodus;
  /** Gewünschter Volltext-Suchbereich; wirksam erst über wirksamerSuchbereich. */
  readonly bereich: Suchbereich;
  readonly suchtext: string;
  readonly vorbelegung: SuchOverlayVorbelegung;
  /** Kennung des gültigen Ergebnis- und Zielöffnungsauftrags. */
  readonly auftrag: number;
}

export interface Suchkontext {
  /** Tatsächlich aktives Gesetz laut Navigation. */
  gesetzAktiv: boolean;
  /** Laufender Import, gesperrte Ebene oder Einführung. */
  gesperrt?: boolean;
}

let naechsterAuftrag = 1;
const neuerAuftrag = () => naechsterAuftrag++;

export function wirksamerSuchbereich(sitzung: Suchsitzung, gesetzAktiv: boolean): Suchbereich {
  return gesetzAktiv ? sitzung.bereich : 'alleGesetze';
}

const NORMMODUS: Suchziel = { modus: 'normmodus' };
const VOLLTEXT: Record<Suchbereich, Suchziel> = {
  aktivesGesetz: { modus: 'volltextmodus', bereich: 'aktivesGesetz' },
  alleGesetze: { modus: 'volltextmodus', bereich: 'alleGesetze' },
};

export function wirksamesSuchziel(sitzung: Suchsitzung, gesetzAktiv: boolean): Suchziel {
  if (sitzung.modus === 'normmodus') return NORMMODUS;
  return VOLLTEXT[wirksamerSuchbereich(sitzung, gesetzAktiv)];
}

function entsprichtZiel(sitzung: Suchsitzung, ziel: Suchziel, gesetzAktiv: boolean): boolean {
  if (sitzung.modus !== ziel.modus) return false;
  if (ziel.modus === 'normmodus') return true;
  const zielbereich = gesetzAktiv ? ziel.bereich : 'alleGesetze';
  return wirksamerSuchbereich(sitzung, gesetzAktiv) === zielbereich;
}

/**
 * Gemeinsame Kürzelregel einer bestehenden Suchsitzung (Desktop und Mobile): Ein anderes Ziel
 * wechselt Modus bzw. Bereich (sofern nicht gesperrt). Das bereits wirksame Ziel schließt die
 * Suche bei `umschalten`, sonst bleibt es wirkungslos (z. B. Menüaufruf auf Desktop, Suchansicht
 * als mobile Hauptansicht).
 */
export function suchkuerzelWirkung(
  sitzung: Suchsitzung,
  ziel: Suchziel,
  kontext: { gesetzAktiv: boolean; umschalten: boolean },
): 'wechseln' | 'schliessen' | 'keine' {
  if (!entsprichtZiel(sitzung, ziel, kontext.gesetzAktiv)) return 'wechseln';
  return kontext.umschalten ? 'schliessen' : 'keine';
}

/** Gewünschter Bereich eines Ziels; ohne aktives Gesetz gilt sofort „alle Gesetze“. */
function zielbereich(ziel: Suchziel, bisher: Suchbereich, gesetzAktiv: boolean): Suchbereich {
  if (!gesetzAktiv) return 'alleGesetze';
  return ziel.modus === 'volltextmodus' ? ziel.bereich : bisher;
}

function neueSitzung(
  ziel: Suchziel,
  vorbelegung: SuchOverlayVorbelegung,
  gesetzAktiv = true,
): Suchsitzung {
  return {
    modus: ziel.modus,
    bereich: zielbereich(ziel, 'aktivesGesetz', gesetzAktiv),
    suchtext: typeof vorbelegung === 'string' ? vorbelegung : vorbelegung.suchtext,
    vorbelegung,
    auftrag: neuerAuftrag(),
  };
}

/**
 * Ruft ein Suchziel auf. Ohne Sitzung beginnt eine leere Sitzung. Bei bestehender Sitzung gilt
 * die Kürzelregel (`suchkuerzelWirkung`): Ein Wechsel erhält den Suchtext, verwirft die
 * Vorbelegung und entwertet den Auftrag; `schliessen` beendet die Sitzung (null). Gesperrte
 * Wechsel einer bestehenden Sitzung ändern nichts.
 */
export function sucheAufrufen(
  sitzung: Suchsitzung | null,
  ziel: Suchziel,
  kontext: Suchkontext,
  umschalten = false,
): Suchsitzung | null {
  if (!sitzung) return neueSitzung(ziel, '', kontext.gesetzAktiv);
  const wirkung = suchkuerzelWirkung(sitzung, ziel, {
    gesetzAktiv: kontext.gesetzAktiv,
    umschalten,
  });
  if (wirkung === 'schliessen') return null;
  if (wirkung === 'keine' || kontext.gesperrt) return sitzung;
  return {
    ...sitzung,
    modus: ziel.modus,
    bereich: zielbereich(ziel, sitzung.bereich, kontext.gesetzAktiv),
    vorbelegung: '',
    auftrag: neuerAuftrag(),
  };
}

/** Beginnt eine Sitzung in Norm öffnen mit Vorbelegung (ersetzt eine laufende Sitzung). */
export function sucheVorbelegen(vorbelegung: SuchOverlayVorbelegung): Suchsitzung {
  return neueSitzung({ modus: 'normmodus' }, vorbelegung);
}

/** Ändert nur den Suchtext; Ergebnisaufträge prüfen ihn selbst. */
export function suchtextSetzen(sitzung: Suchsitzung, suchtext: string): Suchsitzung {
  return sitzung.suchtext === suchtext ? sitzung : { ...sitzung, suchtext };
}

/**
 * Normalisiert einen ohne aktives Gesetz ungültigen Suchbereich dauerhaft auf alle Gesetze.
 * Nur im Volltextmodus ändert das die tatsächliche Reichweite und entwertet den Auftrag.
 * Gültige Sitzungen bleiben identisch.
 */
export function suchbereichNormalisieren(sitzung: Suchsitzung, gesetzAktiv: boolean): Suchsitzung {
  if (gesetzAktiv || sitzung.bereich === 'alleGesetze') return sitzung;
  const auftrag = sitzung.modus === 'volltextmodus' ? neuerAuftrag() : sitzung.auftrag;
  return { ...sitzung, bereich: 'alleGesetze', auftrag };
}
