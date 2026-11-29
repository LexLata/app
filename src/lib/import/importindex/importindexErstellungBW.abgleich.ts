// Bestimmt die fachlichen Änderungen im BW-Importindex anhand der Übersichtsseiten.
//
// Kernprinzip des Abgleichs (siehe Absprache, "Prinzip 4.4"): ein
// bestehender Eintrag wird nur dann ERSETZT (umbenannt), wenn sein
// bisheriger Kurz- UND Langtitel auf den aktuell gescrapten Seiten
// NIRGENDS mehr auftaucht. Taucht er dort weiterhin auf, ist er weiterhin
// gültig – ein neuer Kandidat mit demselben Permalink wird dann als
// ZUSÄTZLICHER Eintrag ERGÄNZT statt etwas zu ersetzen (landesrecht-bw.de:
// ein Permalink kann zu mehreren gültigen Fassungen führen, siehe
// importindexErstellung.ts). Es wird nie mehr ersetzt/hinzugefügt, als auf den
// Seiten tatsächlich neu bzw. geändert ist.

import {
  schluesselBWTitel,
  type ImportindexEintrag,
} from '@/lib/import/intern/importindexbestand/importindexbestand.index';

// ---------------------------------------------------------------------------
// Schritt 1: neue/abweichende Kandidaten ermitteln
// ---------------------------------------------------------------------------

/** Vergleicht `kandidaten` (frisch von den Übersichtsseiten gelesen, mit
 *  "schlechten" Links) gegen `bestehende` (aktueller Importindex-Inhalt): exakte
 *  Übereinstimmung in Kurz- UND Langtitel (whitespace-/case-insensitiv) ->
 *  Kandidat wird ausgeschlossen (schon bekannt, unverändert). Alle
 *  übrigen Kandidaten weichen in mindestens einem der beiden Titel ab und
 *  werden zurückgegeben – die endgültige Entscheidung (ersetzen oder
 *  ergänzen) trifft erst `erstelleAbgleichsplan`, NACHDEM der gute
 *  Permalink für diese Kandidaten nachgeladen wurde (siehe
 *  importindexErstellungBW.ts). */
export function ermittleNeueEintraege(
  kandidaten: ImportindexEintrag[],
  bestehende: ImportindexEintrag[],
): ImportindexEintrag[] {
  const bekannteTitel = new Set(bestehende.map(schluesselBWTitel));
  return kandidaten.filter((kandidat) => !bekannteTitel.has(schluesselBWTitel(kandidat)));
}

// ---------------------------------------------------------------------------
// Änderungsplan nach dem Permalink-Nachladen
// ---------------------------------------------------------------------------

interface Ersetzung {
  alt: ImportindexEintrag;
  neu: ImportindexEintrag;
}

/**
 * Entscheidet für jeden Kandidaten mit erfolgreich geladenem (gutem)
 * Permalink, ob er einen bestehenden Eintrag ERSETZT oder als
 * zusätzlicher Eintrag ERGÄNZT wird (Prinzip 4.4, siehe Dateikopf).
 *
 * Ablauf pro Abrufkennungsgruppe (alle `kandidaten`, die auf denselben Permalink
 * verweisen, zusammen mit den `bestehende`-Einträgen mit demselben `abrufkennung`):
 * 1. Von den bestehenden Treffern werden die "verschwundenen" ermittelt –
 *    ihr Kurz- UND Langtitel kommt nirgends mehr in `sortiert` vor (der
 *    VOLLSTÄNDIGEN frischen Kandidatenliste aller Übersichtsseiten, nicht
 *    nur der abweichenden).
 * 2. Verschwundene und neue Kandidaten werden paarweise (stabil nach
 *    Kurztitel sortiert) einander zugeordnet – jeweils
 *    min(Anzahl verschwunden, Anzahl neu) Paare werden ERSETZT.
 * 3. Unpaarige neue Kandidaten werden ERGÄNZT. Unpaarige verschwundene
 *    Alteinträge bleiben hier unangetastet (siehe
 *    die separate Prüfung der Entfernungsmarkierung).
 * Kandidaten ohne bestehenden Treffer (Abrufkennung vollständig neu) werden immer
 * ergänzt.
 */
export function erstelleAbgleichsplan(
  kandidaten: ImportindexEintrag[],
  bestehende: ImportindexEintrag[],
  sortiert: ImportindexEintrag[],
) {
  const nochVorhanden = new Set(sortiert.map(schluesselBWTitel));

  const kandidatenNachAbrufkennung = new Map<string, ImportindexEintrag[]>();
  for (const kandidat of kandidaten) {
    const liste = kandidatenNachAbrufkennung.get(kandidat.abrufkennung) ?? [];
    liste.push(kandidat);
    kandidatenNachAbrufkennung.set(kandidat.abrufkennung, liste);
  }

  const ersetzen: Ersetzung[] = [];
  const ergaenzen: ImportindexEintrag[] = [];

  for (const [abrufkennung, kandidatenDieserAbrufkennung] of kandidatenNachAbrufkennung) {
    const verschwundene = bestehende
      .filter((b) => b.abrufkennung === abrufkennung && !nochVorhanden.has(schluesselBWTitel(b)))
      .sort((a, b) => a.kurztitel.localeCompare(b.kurztitel, 'de'));

    const neueSortiert = [...kandidatenDieserAbrufkennung].sort((a, b) =>
      a.kurztitel.localeCompare(b.kurztitel, 'de'),
    );

    const anzahlPaare = Math.min(verschwundene.length, neueSortiert.length);
    for (let i = 0; i < anzahlPaare; i++) {
      ersetzen.push({ alt: verschwundene[i]!, neu: neueSortiert[i]! });
    }
    for (let i = anzahlPaare; i < neueSortiert.length; i++) {
      ergaenzen.push(neueSortiert[i]!);
    }
  }

  const zuErsetzende = new Set(ersetzen.map(({ alt }) => alt));
  const pruefeEntfernungsmarkierung = bestehende
    .filter((eintrag) => !zuErsetzende.has(eintrag))
    .map((eintrag) => ({
      eintrag,
      moeglicherweiseEntfernt: !nochVorhanden.has(schluesselBWTitel(eintrag)),
    }));
  return { ersetzen, ergaenzen, pruefeEntfernungsmarkierung };
}
