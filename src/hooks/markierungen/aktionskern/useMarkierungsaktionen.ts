// useMarkierungsaktionen.ts
//
// Gemeinsamer Aktions- und Historienkern für direkte Markierungsaktionen
// (Unterstreichen, Hervorheben, gezieltes Entfernen) sowie Rückgängig und
// Wiederholen. Je Hauptfenster genau eine Instanz: Desktop im Adapter
// useMarkierungen (Tabzugriff, natives Menü, Fensterempfang), Mobile direkt in
// MobileApp. Persistenz, Konkurrenzprüfung und Änderungsmeldung bleiben im
// Markierungsmodul (eintrag.index).
//
// Konkurrenzregeln der Historie:
// - Höchstens ein Rückgängig-/Wiederholen-Auftrag läuft zugleich; weitere
//   Auslösungen währenddessen bleiben wirkungslos (Doppelauslösung).
// - Jede neue bestätigte Aktion verwirft den Redo-Zweig und erhöht die
//   Redo-Generation. Ein verspäteter Abschluss eines älteren Auftrags legt nur
//   dann (wieder) etwas auf den Redo-Stack, wenn die Generation unverändert ist.
// - Neue Aktionen bleiben über einem fehlgeschlagenen Rückgängig-Eintrag.
//
// Bewusst nur useRef: Die Stacks lösen kein Rendern aus; Verfügbarkeiten
// meldet der Kern über onVerfuegbarkeitAendern.

import { useRef } from 'react';
import { zeigeBanner } from '@/lib/banner/banner.index';
import { istDateiSperreWartefrist } from '@/lib/persistenz/kern/kern.index';
import type { Gesetzesreferenz, GesetzDarstellung } from '@/lib/domain/gesetz/gesetzTypes';
import type { AuswahlErgebnis, AuswahlFehler } from '@/lib/domain/textpfad/textpfad.index';
import type {
  HinzufuegenErgebnis,
  MarkierungsAktion,
} from '@/lib/markierungen/eintrag/eintrag.index';
import type { MarkierungsEintrag } from '@/lib/markierungen/markierungsmodell.types';
import {
  ausgangsstelleNichtEindeutigMeldung,
  meldeMarkierungsaenderungNachBearbeitung,
} from '@/lib/markierungen/eintrag/eintrag.index';

export interface Markierungsverfuegbarkeit {
  kannRueckgaengig: boolean;
  kannWiederholen: boolean;
}

export interface Markierungsaktionen {
  markieren: (
    gesetz: GesetzDarstellung,
    auswahl: AuswahlErgebnis | AuswahlFehler,
    typ: 'unterstreichung' | 'hervorhebung',
  ) => Promise<void>;
  loeschen: (gesetz: Gesetzesreferenz, eintrag: MarkierungsEintrag) => Promise<void>;
  rueckgaengig: () => Promise<Gesetzesreferenz | undefined>;
  wiederholen: () => Promise<Gesetzesreferenz | undefined>;
  uebernimmBestaetigteAktion: (aktion: MarkierungsAktion) => void;
  verfuegbarkeit: () => Markierungsverfuegbarkeit;
}

// Die Dateisperre hat eine Wartefrist bereits mit einer spezifischen Meldung angezeigt.
function zeigeSpeicherFehler(fehler: unknown, text: string) {
  if (istDateiSperreWartefrist(fehler)) return;
  zeigeBanner({ art: 'systemfehler', text, typ: 'fehler' });
}

export function useMarkierungsaktionen({
  onVerfuegbarkeitAendern,
}: {
  onVerfuegbarkeitAendern?: (verfuegbarkeit: Markierungsverfuegbarkeit) => void;
} = {}): Markierungsaktionen {
  // Die Meldung wird bei der ersten Erzeugung übernommen (stabile Funktion erwartet).
  const kernRef = useRef<Markierungsaktionen | null>(null);
  if (kernRef.current === null) kernRef.current = erzeugeKern(onVerfuegbarkeitAendern);
  return kernRef.current;
}

function erzeugeKern(
  meldung: ((v: Markierungsverfuegbarkeit) => void) | undefined,
): Markierungsaktionen {
  const undo: MarkierungsAktion[] = [];
  let redo: MarkierungsAktion[] = [];
  let redoGeneration = 0;
  let laeuft = false;

  function verfuegbarkeit(): Markierungsverfuegbarkeit {
    return {
      kannRueckgaengig: !laeuft && undo.length > 0,
      kannWiederholen: !laeuft && redo.length > 0,
    };
  }
  function melde() {
    meldung?.(verfuegbarkeit());
  }
  function registriere(aktion: MarkierungsAktion) {
    undo.push(aktion);
    redo = [];
    redoGeneration++;
  }

  async function markieren(
    gesetz: GesetzDarstellung,
    auswahl: AuswahlErgebnis | AuswahlFehler,
    typ: 'unterstreichung' | 'hervorhebung',
  ) {
    if ('fehler' in auswahl) {
      // Über mehrere Normteile reichende Auswahl aktiv erklären; leere
      // Auswahl ist der Normalfall ohne Hinweis.
      if (auswahl.fehler === 'ueberspannt-mehrere') {
        zeigeBanner({
          art: 'bedienhinweis',
          text: 'Eine Markierung kann nicht über mehrere Normteile hinweg reichen.',
          typ: 'warnung',
        });
      }
      if (auswahl.fehler === 'markierungsanhang') {
        const { zeigeUeberlappungsBanner } =
          await import('@/lib/markierungen/eintrag/eintrag.index');
        await zeigeUeberlappungsBanner();
      }
      return;
    }
    let aktion: MarkierungsAktion | undefined;
    try {
      const { legeDirekteMarkierungAn, zeigeUeberlappungsBanner } =
        await import('@/lib/markierungen/eintrag/eintrag.index');
      const ergebnis: HinzufuegenErgebnis = await legeDirekteMarkierungAn(gesetz, auswahl, typ);
      if (ergebnis.ablehnungsgrund === 'ausgangsstelle-nicht-eindeutig') {
        zeigeBanner({
          art: 'bedienhinweis',
          text: ausgangsstelleNichtEindeutigMeldung,
          typ: 'warnung',
        });
      }
      if (ergebnis.ablehnungsgrund === 'ueberlappung') await zeigeUeberlappungsBanner();
      if (ergebnis.erfolgreich) aktion = ergebnis.aktion;
    } catch (fehler) {
      console.error('Markierung konnte nicht gespeichert werden:', fehler);
      zeigeSpeicherFehler(fehler, 'Die Markierung konnte nicht gespeichert werden.');
      return;
    }
    // Blockiert: nichts gespeichert, keine Meldung, kein Historieneintrag.
    if (!aktion) return;
    registriere(aktion);
    melde();
    await meldeMarkierungsaenderungNachBearbeitung({
      kurztitel: gesetz.kurztitel,
      normgeber: gesetz.normgeber,
    });
  }

  async function loeschen({ kurztitel, normgeber }: Gesetzesreferenz, eintrag: MarkierungsEintrag) {
    const gesetz = { kurztitel, normgeber };
    try {
      const { entferneMarkierung } = await import('@/lib/markierungen/eintrag/eintrag.index');
      const entfernt = await entferneMarkierung(gesetz, eintrag, { rueckgabe: 'eintrag' });
      if (!entfernt) return; // Stelle nicht mehr auffindbar – still verwerfen
      registriere({ art: 'entfernen', gesetz, eintrag: entfernt });
      melde();
    } catch (fehler) {
      console.error('Markierung konnte nicht gelöscht werden:', fehler);
      zeigeSpeicherFehler(fehler, 'Die Markierung konnte nicht gelöscht werden.');
      return;
    }
    await meldeMarkierungsaenderungNachBearbeitung(gesetz);
  }

  /** Kein Nutzerfeedback bei leerem Stack oder nicht mehr auffindbarer
   *  Stelle (Eintrag wird dann verworfen). */
  async function rueckgaengig() {
    if (laeuft) return;
    const aktion = undo.pop();
    if (!aktion) return;
    laeuft = true;
    melde();
    const position = undo.length;
    const generation = redoGeneration;
    let erfolgreich: boolean;
    try {
      const { fuehreRueckgaengigAus } = await import('@/lib/markierungen/eintrag/eintrag.index');
      erfolgreich = await fuehreRueckgaengigAus(aktion);
    } catch (fehler) {
      // Neu hinzugekommene Aktionen bleiben über dem fehlgeschlagenen Eintrag.
      undo.splice(Math.min(position, undo.length), 0, aktion);
      console.error('Markierung konnte nicht rückgängig gemacht werden:', fehler);
      zeigeSpeicherFehler(
        fehler,
        'Rückgängig konnte nicht gespeichert werden. Bitte erneut versuchen.',
      );
      laeuft = false;
      melde();
      return;
    }
    // Eine inzwischen bestätigte neue Aktion hat den Redo-Zweig verworfen.
    if (erfolgreich && generation === redoGeneration) redo.push(aktion);
    if (erfolgreich) await meldeMarkierungsaenderungNachBearbeitung(aktion.gesetz);
    laeuft = false;
    melde();
    return erfolgreich ? aktion.gesetz : undefined;
  }

  async function wiederholen() {
    if (laeuft) return;
    const aktion = redo.pop();
    if (!aktion) return;
    laeuft = true;
    melde();
    const position = redo.length;
    const generation = redoGeneration;
    let erfolgreich: boolean;
    try {
      const { fuehreWiederholenAus } = await import('@/lib/markierungen/eintrag/eintrag.index');
      erfolgreich = await fuehreWiederholenAus(aktion);
    } catch (fehler) {
      // Eine neue Aktion kann Redo inzwischen verworfen haben; dann bleibt es leer.
      const erneutVersuchen = generation === redoGeneration;
      if (erneutVersuchen) redo.splice(Math.min(position, redo.length), 0, aktion);
      console.error('Markierung konnte nicht wiederholt werden:', fehler);
      zeigeSpeicherFehler(
        fehler,
        erneutVersuchen
          ? 'Wiederholen konnte nicht gespeichert werden. Bitte erneut versuchen.'
          : 'Wiederholen konnte nicht gespeichert werden.',
      );
      laeuft = false;
      melde();
      return;
    }
    // Die tatsächlich wiederholte Mutation liegt in Abschlussreihenfolge oben.
    if (erfolgreich) undo.push(aktion);
    if (erfolgreich) await meldeMarkierungsaenderungNachBearbeitung(aktion.gesetz);
    laeuft = false;
    melde();
    return erfolgreich ? aktion.gesetz : undefined;
  }

  /** Bereits persistierte, bestätigte Aktion (z. B. aus einem Hilfsfenster)
   *  genau einmal übernehmen. Synchron; die Verfügbarkeitsmeldung folgt im
   *  Mikrotask, damit die Übernahme selbst frei von Nebenwirkungen bleibt. */
  function uebernimmBestaetigteAktion(aktion: MarkierungsAktion) {
    registriere(aktion);
    queueMicrotask(melde);
  }

  return {
    markieren,
    loeschen,
    rueckgaengig,
    wiederholen,
    uebernimmBestaetigteAktion,
    verfuegbarkeit,
  };
}
