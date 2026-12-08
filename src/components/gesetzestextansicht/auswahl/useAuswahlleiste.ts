// useAuswahlleiste.ts
//
// Ermittelt, ob/wo nach einer per Pointer-Drag abgeschlossenen Textauswahl im
// Gesetzestext die schwebende Auswahlleiste (siehe
// auswahlleiste.tsx) angezeigt werden soll – ein
// ZWEITER, gleichwertiger Eintrittspunkt für dieselben bestehenden
// Markierungs-Aktionen (Unterstreichen/Hervorheben/Verweismarkierung/Kommentar/
// Entfernen), die bislang nur per Tastenkürzel/Menü auslösbar waren (siehe
// useMarkierungen.ts, useVerweismarkierungUndKommentarHilfsfenster.ts). Dieser Hook
// selbst löst KEINE Aktion aus und speichert nichts – er bestimmt nur den
// Anzeige-Zustand der Leiste; die eigentlichen Handler bleiben unverändert
// in den oben genannten Hooks.
//
// Auslöser: 'mouseup' auf dem Textcontainer (containerRef, siehe
// Gesetzestextansicht.tsx) – NICHT 'selectionchange', da die Leiste erst beim
// Loslassen erscheinen soll, nicht schon währenddessen. Die Position stammt
// aus dem mouseup-Event selbst (clientX/clientY), also möglichst nah an der
// Stelle, an der der Nutzer das Draggen beendet hat.
//
// Mobile (plattform 'mobile'): derselbe Ermittlungskern, aber eigener
// Lebenszyklus – Auslöser ist jede Änderung der nativen Auswahl
// ('selectionchange', auch durch Auswahlgriffe); Scrollen erhält die Leiste,
// solange die Auswahl teilweise sichtbar ist; Außentap, Escape/System-Zurück
// (abbrechen), Überdeckung (bedienbar=false) und Deaktivierung beenden sie.
//
// Ausblenden bewusst NICHT bei bloßer Pointer-Entfernung (siehe Absprache):
// der Nutzer muss den Pointer erst zur Leiste hin bewegen, um ein Symbol zu
// treffen – ein Distanz-Trigger würde sie dabei genau im falschen Moment
// verstecken. Stattdessen blendet die Leiste aus bei: (1) Kollabieren/Leeren
// der Selektion (deckt "Klick woanders in den Text" über 'selectionchange'
// ab), (2) Escape, (3) Scrollen des Textcontainers (Position würde sonst
// veralten, da sie in Viewport-Koordinaten vorliegt), (4) Auslösen einer
// Aktion aus der Leiste selbst (siehe onAktionAusgefuehrt).

// Erkennt, ob eine Selektion visuell in einer einzigen Textzeile liegt.
// Bewusst über Range.getClientRects() statt über die Höhe der
// Gesamt-BoundingRect (selectionRect) – letztere ist bei Schriftgrößen-/
// Zeilenhöhen-Variationen (siehe --zeilen-abstand) nicht zuverlässig von
// "zwei knapp aufeinanderfolgenden Zeilen" zu unterscheiden. Client-Rects
// derselben Zeile liegen vertikal nah beieinander (Toleranz: halbe
// Rect-Höhe); Rects einer Folgezeile liegen um ca. eine volle Zeilenhöhe
// tiefer, was die Toleranz deutlich überschreitet. Rects mit Breite/Höhe 0
// (Browser erzeugen diese gelegentlich an Zeilenumbruch-/Element-Grenzen)
// werden vorher ausgefiltert.

import type { RefObject } from 'react';
import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';
import type { GesetzDarstellung } from '@/lib/domain/gesetz/gesetzTypes';
import type {
  AuswahlErgebnis,
  AuswahlFehler,
  MehrfachAuswahlErgebnis,
  MehrfachAuswahlFehler,
  Textpfad,
} from '@/lib/domain/textpfad/textpfad.index';
import { ermittleAuswahl, ermittleMehrfachAuswahl } from '@/lib/domain/textpfad/textpfad.index';
import type { MarkierungsEintrag } from '@/lib/markierungen/markierungsmodell.types';

function istEinzeiligeAuswahl(range: Range): boolean {
  const rects = Array.from(range.getClientRects()).filter((r) => r.width > 0 && r.height > 0);
  if (rects.length <= 1) return true;
  const tops = rects.map((r) => r.top);
  const minTop = Math.min(...tops);
  const maxTop = Math.max(...tops);
  const minHoehe = Math.min(...rects.map((r) => r.height));
  return maxTop - minTop < minHoehe / 2;
}

export interface AuswahlleisteState {
  position: { x: number; y: number };
  /** BoundingRect der GESAMTEN Selektion (ggf. mehrzeilig) in
   *  Viewport-Koordinaten – Grundlage dafür, dass die Leiste den
   *  ausgewählten Text nie verdeckt (siehe Positionierung in
   *  auswahlleiste.tsx: die Leiste erscheint
   *  IMMER oberhalb oder unterhalb dieses Rechtecks, nie mittendrin). */
  selectionRect: { top: number; bottom: number; left: number; right: number };
  /** true = Auswahl überspannt mehrere Normteile – Hinzufügen-Symbole werden
   *  ausgegraut angezeigt, bleiben aber klickbar (die aufgerufenen Handler
   *  zeigen in diesem Fall selbst das bekannte Warnungs-Banner, siehe
   *  useMarkierungen.ts: markieren()). */
  ueberspannt: boolean;
  /** true = eine bestehende BESTÄNDIGE Markierung ('verweismarkierung'/'kommentar',
   *  siehe beurteileMarkierungsauswahl) überlappt die Auswahl oder die Auswahl
   *  enthält Zeichen ihres Anhangs – das Anlegen
   *  EINER NEUEN Markierung (jeden Typs) an dieser Stelle ist deshalb
   *  blockiert. Graut wie `ueberspannt` die Hinzufügen-Symbole aus, bleiben
   *  aber ebenso klickbar: die aufgerufenen Handler (markieren() bzw.
   *  pruefeKonkurrenzUndZeigeBanner in useVerweismarkierungUndKommentarHilfsfenster.ts)
   *  zeigen beim tatsächlichen Klick selbst das Konflikt-Banner. Betrifft
   *  NICHT das "Entfernen"-Symbol (siehe ueberlappende unten) – Entfernen
   *  ist gerade der Weg, die Blockierung aufzulösen. */
  blockiert: boolean;
  /** true = die Selektion liegt visuell in einer einzigen Zeile (siehe
   *  istEinzeiligeAuswahl unten). Grundlage dafür, dass die Leiste in
   *  auswahlleiste.tsx bei einzeiligen Auswahlen
   *  bevorzugt oberhalb des Texts erscheint, statt wie bei mehrzeiligen
   *  Auswahlen anhand des Loslass-Punkts zu entscheiden. */
  einzeilig: boolean;
  /** xmlId des betroffenen Elements – undefined bei ueberspannt (dort nicht
   *  eindeutig bestimmbar, siehe ermittleAuswahl). */
  xmlId?: string;
  /** Bestehende Markierungen an genau dieser Auswahl-Stelle – bestimmt, ob
   *  das "Entfernen"-Symbol (umkreistes X) angezeigt wird. Leer bei
   *  ueberspannt. */
  ueberlappende: MarkierungsEintrag[];
  /** Ziel für "Zitat kopieren" – UNABHÄNGIG von `ueberspannt` bestimmt
   *  (siehe ermittleMehrfachAuswahl, textpfad.ts): anders als die
   *  vier übrigen Symbole (die nur EIN Blatt abdecken können) bleibt
   *  Kopieren auch bei einer über mehrere Blätter reichenden Auswahl aktiv,
   *  solange alle Blätter zur selben Norm gehören (GGT-Pfad). null = kein
   *  Zitat bildbar (leere Auswahl oder mehrere Normen betroffen) – Button
   *  dann ausgegraut. */
  kopierZiel: { xmlId: string; pfad: Textpfad } | null;
  /** Bei Anzeige erfasster fachlicher Auswahlkontext für Markierungsaktionen.
   *  Mobile verwendet ihn statt einer durch das Antippen inzwischen
   *  kollabierten DOM-Auswahl. */
  auswahl?: AuswahlErgebnis | AuswahlFehler;
}

/** Gemeinsame Entscheidung der Verweisaktion: Überlappt die Auswahl genau
 *  einen vorhandenen Verweis (gezählt aus der fachlichen Überlappungsliste,
 *  nicht aus DOM-Spans), wird dieser bearbeitet statt neu angelegt. Bei null
 *  oder mehreren Verweisen sowie bei nicht adressierbarer (überspannender)
 *  Auswahl: null – es bleibt bei Anlage bzw. bestehender Blockierung. */
export function bearbeitbarerVerweis(
  leiste: Pick<AuswahlleisteState, 'ueberspannt' | 'xmlId' | 'ueberlappende'>,
): { xmlId: string; eintrag: MarkierungsEintrag } | null {
  if (leiste.ueberspannt || !leiste.xmlId) return null;
  const verweise = [...new Set(leiste.ueberlappende.filter((e) => e.typ === 'verweismarkierung'))];
  const [eintrag] = verweise;
  return verweise.length === 1 && eintrag ? { xmlId: leiste.xmlId, eintrag } : null;
}

/** Fachlicher Auswahlkontext aus dem beim Anzeigen erfassten Leistenzustand. */
export function erfassteAuswahl(
  leiste: Pick<AuswahlleisteState, 'auswahl'>,
): AuswahlErgebnis | AuswahlFehler {
  return leiste.auswahl ?? { fehler: 'ueberspannt-mehrere' };
}

interface Optionen {
  containerRef: RefObject<HTMLDivElement | null>;
  gesetz: GesetzDarstellung;
  markierungenNachXmlId: Map<string, MarkierungsEintrag[]>;
  markierungenDeaktiviert: boolean;
  /** Lebenszyklus der Leiste: 'desktop' (Loslassen der Maus, Scrollen beendet)
   *  oder 'mobile' (native Auswahl und ihre Änderungen, Scrollen bei sichtbarer
   *  Auswahl erlaubt). Der Ermittlungskern ist für beide gleich. */
  plattform?: 'desktop' | 'mobile';
  /** false = Ansicht verdeckt oder nicht bedienbar (modale Überdeckung) –
   *  beendet die Auswahl und verhindert neue Ermittlungen. */
  bedienbar?: boolean;
}

type Kern =
  | { art: 'leer' }
  | { art: 'fertig'; teil: Omit<AuswahlleisteState, 'position'> }
  | {
      art: 'pruefen';
      auswahl: AuswahlErgebnis;
      teil: Pick<AuswahlleisteState, 'selectionRect' | 'einzeilig' | 'kopierZiel'>;
    };

/** Gemeinsamer fachlicher Ermittlungskern beider Plattformen: Beurteilung für
 *  die Markierungsaktionen und unabhängiges Kopierziel. 'pruefen' = die
 *  Markierungsvorschau (beurteileMarkierungsauswahl) steht noch aus. */
function ermittleKern(selection: Selection): Kern {
  if (selection.isCollapsed || selection.toString().trim() === '') return { art: 'leer' };
  const auswahl = ermittleAuswahl(selection);
  // Unabhängige Zweit-Ermittlung nur für "Zitat kopieren" – siehe
  // kopierZiel-Kommentar oben: bewusst NICHT aus `auswahl` abgeleitet,
  // da "mehrere Blätter, aber gleiche Norm" für die vier anderen
  // Symbole ein Fehlerfall ist, für Kopieren aber nicht.
  const mehrfach: MehrfachAuswahlErgebnis | MehrfachAuswahlFehler =
    ermittleMehrfachAuswahl(selection);
  const kopierZiel = 'fehler' in mehrfach ? null : mehrfach;
  const range = selection.getRangeAt(0);
  const rohRect = range.getBoundingClientRect();
  const selectionRect = {
    top: rohRect.top,
    bottom: rohRect.bottom,
    left: rohRect.left,
    right: rohRect.right,
  };
  const einzeilig = istEinzeiligeAuswahl(range);
  if ('fehler' in auswahl) {
    if (auswahl.fehler === 'leer') return { art: 'leer' };
    const anhang = auswahl.fehler === 'markierungsanhang';
    return {
      art: 'fertig',
      teil: {
        selectionRect,
        ueberspannt: !anhang,
        blockiert: anhang,
        auswahl,
        einzeilig,
        ueberlappende: [],
        kopierZiel,
      },
    };
  }
  return { art: 'pruefen', auswahl, teil: { selectionRect, einzeilig, kopierZiel } };
}

/** Elementprüfung über nodeType statt instanceof (fensterübergreifend robust). */
function istElement(wert: unknown): wert is Element {
  return typeof wert === 'object' && wert !== null && 'nodeType' in wert && wert.nodeType === 1;
}

/** Mobile: Die Auswahl muss im aktiven Textcontainer liegen, nicht in einem
 *  Eingabefeld oder einer anderen Fläche. */
function liegtImText(selection: Selection, container: HTMLElement): boolean {
  if (selection.rangeCount === 0) return false;
  const knoten = selection.getRangeAt(0).commonAncestorContainer;
  if (!container.contains(knoten)) return false;
  const element = istElement(knoten) ? knoten : knoten.parentElement;
  return !element?.closest('input, textarea, [contenteditable="true"]');
}

interface Rechteck {
  top: number;
  bottom: number;
  left: number;
  right: number;
}

/** Mobile: Wenigstens ein Teil eines positiven Range-ClientRects schneidet
 *  den sichtbaren Textviewport (nicht nur das Gesamt-BoundingRect). */
function auswahlSichtbar(
  rects: ArrayLike<Rechteck & { width: number; height: number }>,
  viewport: Rechteck,
): boolean {
  return Array.from(rects).some(
    (r) =>
      r.width > 0 &&
      r.height > 0 &&
      r.bottom > viewport.top &&
      r.top < viewport.bottom &&
      r.right > viewport.left &&
      r.left < viewport.right,
  );
}

/** Mobile: Bewegung in CSS-px, ab der ein Antippen außerhalb als Geste
 *  (z. B. Scrollbeginn) statt als Außentap gilt. */
const AUSSENTAP_TOLERANZ = 10;

export function useAuswahlleiste({
  containerRef,
  gesetz,
  markierungenNachXmlId,
  markierungenDeaktiviert,
  plattform = 'desktop',
  bedienbar = true,
}: Optionen) {
  const [leiste, setLeiste] = useState<AuswahlleisteState | null>(null);
  const ermittlungRef = useRef(0);
  const kopierenLaeuftRef = useRef(false);
  /** Von der Leiste selbst nach jedem Symbol-Klick aufgerufen – blendet sie
   *  sofort aus (unabhängig davon, ob die Aktion synchron abschließt, z.B.
   *  Unterstreichen, oder erst ein Hilfsfenster öffnet, z.B. Verweismarkierung).
   *  Setzt außerdem IMMER kopierenLaeuftRef zurück (siehe dort) – so bleibt
   *  der Guard nie länger als eine einzelne Aktion aktiv, auch wenn eine
   *  Aktion den Guard selbst nie explizit zurücksetzt (z.B. Escape/Klick
   *  außerhalb). */
  const ausblenden = useCallback(() => {
    ermittlungRef.current++;
    kopierenLaeuftRef.current = false;
    setLeiste(null);
  }, []);

  /** Ausdrücklicher Abbruch der App-Auswahl (Escape, System-Zurück): blendet
   *  aus und hebt auf Mobile auch die native Auswahl auf, damit Leiste und
   *  Auswahl nicht auseinanderlaufen. */
  const abbrechen = useCallback(() => {
    ausblenden();
    if (plattform === 'mobile') window.getSelection()?.removeAllRanges();
  }, [ausblenden, plattform]);

  // Immer aktuelle Referenzen für den mouseup-Listener (siehe unten, per
  // leerem Dependency-Array registriert wie in useMarkierungen.ts:
  // bestätigten Historienempfang) – vermeidet Neu-Registrierung bei jeder
  // Gesetz-/Markierungen-Änderung.
  const gesetzRef = useRef(gesetz);
  const markierungenNachXmlIdRef = useRef(markierungenNachXmlId);
  const markierungenDeaktiviertRef = useRef(markierungenDeaktiviert);
  useLayoutEffect(() => {
    if (gesetzRef.current === gesetz && markierungenNachXmlIdRef.current === markierungenNachXmlId)
      return;
    gesetzRef.current = gesetz;
    markierungenNachXmlIdRef.current = markierungenNachXmlId;
    ausblenden();
  }, [gesetz, markierungenNachXmlId, ausblenden]);
  useEffect(() => {
    markierungenDeaktiviertRef.current = markierungenDeaktiviert;
    if (markierungenDeaktiviert) ausblenden();
  }, [markierungenDeaktiviert, ausblenden]);
  const bedienbarRef = useRef(bedienbar);
  useEffect(() => {
    bedienbarRef.current = bedienbar;
    if (!bedienbar) ausblenden();
  }, [bedienbar, ausblenden]);

  // Während "Zitat kopieren" kurz "Zitat kopiert" statt der Symbole zeigt
  // (siehe auswahlleiste.tsx: kopiertSichtbar), MUSS
  // das automatische Ausblenden unten unterdrückt werden: der Klick auf den
  // Kopieren-Button selbst lässt die Textauswahl kollabieren (Browser-Verhalten
  // beim Fokussieren eines Buttons), was sonst SOFORT onSelectionChange
  // auslöst und die Leiste vor Ablauf der Anzeigezeit verschwinden lässt. Bei
  // den vier übrigen Symbolen fällt das nie auf, da die ohnehin per
  // ausblenden() sofort selbst schließen. Bleibt durchgängig true von diesem
  // mousedown bis ausblenden() (siehe unten) am Ende des gesamten Vorgangs
  // (Klick bis Ablauf der Kopiert-Anzeige) den Guard zurücksetzt – deckt
  // damit beide Phasen ab, ohne dass die Leiste selbst wissen muss, in
  // welcher Phase sie gerade ist.
  useEffect(() => {
    const container = containerRef.current;
    if (!container) return;
    // Nicht-null-Bindung für die (gehobenen) Listenerfunktionen unten.
    const text: HTMLElement = container;
    let beendet = false;
    const mobil = plattform === 'mobile';
    // Mobile: zuletzt ermittelter Bereich für die Sichtbarkeitsprüfung beim
    // Scrollen (bleibt auch bei durch den Kopierbutton kollabierter Auswahl).
    let bereich: Range | null = null;

    /** Gemeinsamer Ermittlungsablauf; verspätete Ergebnisse werden über die
     *  Ermittlungsnummer verworfen. */
    function ermitteln(selection: Selection | null, position: { x: number; y: number }) {
      const ermittlung = ++ermittlungRef.current;
      if (!selection || markierungenDeaktiviertRef.current || !bedienbarRef.current) {
        setLeiste(null);
        return;
      }
      const kern = ermittleKern(selection);
      if (kern.art === 'leer') {
        setLeiste(null);
        return;
      }
      if (mobil) bereich = selection.getRangeAt(0).cloneRange();
      if (kern.art === 'fertig') {
        setLeiste({ position, ...kern.teil });
        return;
      }
      const { auswahl, teil } = kern;
      const gesetzAktuell = gesetzRef.current;
      const anzeigestand = markierungenNachXmlIdRef.current;
      void (async () => {
        const { beurteileMarkierungsauswahl } =
          await import('@/lib/markierungen/eintrag/eintrag.index');
        if (beendet || ermittlung !== ermittlungRef.current) return;
        const vorschau = beurteileMarkierungsauswahl(gesetzAktuell, auswahl, anzeigestand);
        if (!vorschau) {
          setLeiste(null);
          return;
        }
        const { ueberlappende, blockiertNeueMarkierung } = vorschau;
        setLeiste({
          position,
          ...teil,
          ueberspannt: false,
          blockiert: blockiertNeueMarkierung,
          xmlId: auswahl.xmlId,
          ueberlappende,
          auswahl,
        });
      })().catch(console.error);
    }

    function onMouseUp(e: MouseEvent) {
      if (kopierenLaeuftRef.current) return;
      ermitteln(window.getSelection(), { x: e.clientX, y: e.clientY });
    }

    function onSelectionChange() {
      const selection = window.getSelection();
      const leer = !selection || selection.isCollapsed || selection.toString().trim() === '';
      // Nur das durch den Kopierbutton verursachte Kollabieren schützen.
      if (kopierenLaeuftRef.current && leer) return;
      if (!mobil) {
        ermittlungRef.current++;
        if (leer || kopierenLaeuftRef.current) ausblenden();
        return;
      }
      // Mobile: die tatsächliche native Auswahl und jede ihrer Änderungen (auch
      // durch Auswahlgriffe) bestimmen den Zustand – kein synthetisches mouseup.
      if (leer || !liegtImText(selection, text)) {
        bereich = null;
        ausblenden();
        return;
      }
      kopierenLaeuftRef.current = false;
      const rect = selection.getRangeAt(0).getBoundingClientRect();
      ermitteln(selection, { x: (rect.left + rect.right) / 2, y: rect.bottom });
    }

    function onKeyDown(e: KeyboardEvent) {
      if (e.key !== 'Escape') return;
      if (mobil) abbrechen();
      else ausblenden();
    }

    /** Mobile: Auswahl vollständig außerhalb des sichtbaren Textviewports
     *  beendet den Auswahlkontext – ohne Wiederkehr beim Zurückscrollen, da
     *  erst eine neue Auswahländerung erneut ermittelt. */
    function pruefeSichtbarkeit() {
      if (!bereich) return;
      if (!auswahlSichtbar(bereich.getClientRects(), text.getBoundingClientRect())) {
        bereich = null;
        ausblenden();
      }
    }

    function onScroll() {
      if (mobil) pruefeSichtbarkeit();
      else ausblenden();
    }

    // Mobile: Antippen außerhalb von Text und Leiste (z. B. Seitenleiste)
    // beendet die Auswahl; Bewegung (Scrollbeginn) gilt nicht als Antippen.
    // Antippen im Text selbst behandelt die native Auswahl (selectionchange),
    // damit Griffbedienung kein Außentap ist.
    let antippen: { id: number; x: number; y: number } | null = null;
    function onPointerDown(e: PointerEvent) {
      const ziel = e.target;
      antippen =
        istElement(ziel) && !text.contains(ziel) && !ziel.closest('[data-auswahlleiste]')
          ? { id: e.pointerId, x: e.clientX, y: e.clientY }
          : null;
    }
    function onPointerMove(e: PointerEvent) {
      if (
        antippen?.id === e.pointerId &&
        Math.hypot(e.clientX - antippen.x, e.clientY - antippen.y) > AUSSENTAP_TOLERANZ
      )
        antippen = null;
    }
    function onPointerUp(e: PointerEvent) {
      if (antippen?.id !== e.pointerId) return;
      antippen = null;
      bereich = null;
      ausblenden();
    }
    function onPointerCancel() {
      antippen = null;
    }

    const viewport = window.visualViewport;
    if (mobil) {
      document.addEventListener('pointerdown', onPointerDown, true);
      document.addEventListener('pointermove', onPointerMove, true);
      document.addEventListener('pointerup', onPointerUp, true);
      document.addEventListener('pointercancel', onPointerCancel, true);
      window.addEventListener('resize', pruefeSichtbarkeit);
      viewport?.addEventListener('resize', pruefeSichtbarkeit);
    } else {
      container.addEventListener('mouseup', onMouseUp);
    }
    document.addEventListener('selectionchange', onSelectionChange);
    document.addEventListener('keydown', onKeyDown);
    container.addEventListener('scroll', onScroll);
    return () => {
      beendet = true;
      kopierenLaeuftRef.current = false;
      container.removeEventListener('mouseup', onMouseUp);
      document.removeEventListener('pointerdown', onPointerDown, true);
      document.removeEventListener('pointermove', onPointerMove, true);
      document.removeEventListener('pointerup', onPointerUp, true);
      document.removeEventListener('pointercancel', onPointerCancel, true);
      window.removeEventListener('resize', pruefeSichtbarkeit);
      viewport?.removeEventListener('resize', pruefeSichtbarkeit);
      document.removeEventListener('selectionchange', onSelectionChange);
      document.removeEventListener('keydown', onKeyDown);
      container.removeEventListener('scroll', onScroll);
    };
    // Container ist ein unbedingt gerendertes DIV (siehe Gesetzestextansicht.tsx)
    // und damit für die gesamte Lebensdauer dieser Komponenteninstanz
    // stabil vorhanden – ein Mount-Effekt genügt, containerRef gehört nicht
    // ins Dependency-Array (Ref-Änderungen lösen ohnehin kein Re-Run aus).
    // eslint-disable-next-line react-hooks/exhaustive-deps -- Listener gehören zum lebenslang stabilen Container-DIV; aktuelle Handler und Auswahlwerte werden über Refs gelesen.
  }, []);

  /** Von der Leiste um handleKopieren herum aufgerufen (siehe
   *  kopierenLaeuftRef-Kommentar oben) – true während der "Zitat
   *  kopiert"-Anzeige, sonst false. */
  function setKopierenLaeuft(wert: boolean) {
    kopierenLaeuftRef.current = wert;
  }

  return { leiste, ausblenden, abbrechen, setKopierenLaeuft };
}
