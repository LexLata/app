// auswahlleiste.tsx
//
// Schwebende, kompakte Auswahlleiste, die nach einer per Pointer-Drag
// abgeschlossenen Textauswahl im Gesetzestext erscheint (Zustand/Position
// siehe useAuswahlleiste.ts) – zweiter Eintrittspunkt für dieselben
// bestehenden Markierungs-Aktionen wie Tastenkürzel/Menü (⌘U, ⇧⌘U, ⌘K, ⇧⌘K,
// siehe useMarkierungen.ts/useVerweismarkierungUndKommentarHilfsfenster.ts). Reine
// Darstellung + Positionierung; jede Fachlogik bleibt in den o.g. Hooks.
//
// Positionierung: verdeckt NIE den ausgewählten Text – sie erscheint immer
// oberhalb oder unterhalb der gesamten Selektions-BoundingRect (leiste.
// selectionRect), nie mittendrin. Von den beiden Seiten wird die genommen,
// die näher am Loslass-Punkt (leiste.position) liegt UND ausreichend Platz
// bietet; passt keine der beiden ganz, die mit dem meisten Platz. Horizontal
// bleibt sie am Loslass-Punkt zentriert (an den Fensterrand geklemmt) – dort
// besteht kein Verdecken-Risiko, da sie vertikal schon außerhalb der Auswahl
// liegt. Die endgültige Position wird erst nach dem ersten Render anhand der
// tatsächlichen Größe berechnet (siehe useLayoutEffect unten), daher der
// kurze visibility:hidden-Zwischenschritt.
//
// Ausblenden (siehe useAuswahlleiste.ts für die vollständige
// Begründung): NICHT bei bloßer Pointer-Entfernung – der Nutzer muss den
// Pointer erst hierher bewegen, um ein Symbol zu treffen.
//
// onMouseDown mit preventDefault auf jedem Symbol: verhindert, dass der
// Klick auf den Button zuerst die Browser-Selektion kollabiert (Standard-
// Browserverhalten bei Fokuswechsel) – ohne das würde die beim Klick
// erneut ausgelesene Selektion (siehe handleUnterstreichen usw.) bereits
// leer sein.
//
// Mobile Darstellung (darstellung="mobile"): dieselben Symbole, Reihenfolge,
// Zustände und Rückmeldungen, aber andere Rahmung – nicht modal, unten mittig
// im umgebenden Textspaltenbereich (positionierter Vorfahre, unten an der
// Safe Area), ohne Layoutverschiebung; quadratische Touch-Ziele aus der
// regulären Bediengröße, bei Enge bis MOBIL_MINDESTSEITE verkleinert, danach
// horizontal scrollbar mit Kantenverläufen. Nur angebundene Aktionen werden
// gezeigt (fehlender Handler = kein Symbol).

import React, { useLayoutEffect, useRef, useState } from 'react';
import {
  bearbeitbarerVerweis,
  type AuswahlleisteState,
} from '@/components/gesetzestextansicht/auswahl/useAuswahlleiste';
import type { MarkierungsEintrag } from '@/lib/markierungen/markierungsmodell.types';
import type { Textpfad } from '@/lib/domain/textpfad/textpfad.index';
import { useUiSkalierungsFaktor } from '@/hooks/einstellungen/useUiGroesse';
import { pxSkaliert } from '@/lib/stil/paddingRollen';
import { mindestBedienflaeche } from '@/lib/stil/bedienflaeche';
import { useRadiusRollen } from '@/hooks/stil/useRadiusRollen';
import { useAbstandRollen } from '@/hooks/stil/useAbstandRollen';
import { TextAttributElement } from '@/components/textanzeige/textanzeige.index';
import {
  KopiertRueckmeldung,
  KopierenIcon,
  MarkierungsSymbole,
  MobilerScrollrahmen,
  Symbol,
} from './auswahlleisteBausteine';
import { LEISTENRAHMEN, mobilerLeistenStil, symbolmasse } from './auswahlleisteMasse';

interface Props {
  leiste: AuswahlleisteState;
  /** 'desktop' (Standard): schwebend an der Auswahl; 'mobile': unten mittig
   *  im Textspaltenbereich (siehe Kopfkommentar). */
  darstellung?: 'desktop' | 'mobile';
  /** Fehlende Handler = Aktion nicht angebunden, Symbol wird nicht gezeigt. */
  onUnterstreichen?: () => void;
  onHervorheben?: () => void;
  onVerweismarkierungAnfrage?: () => void;
  /** Bearbeitung eines vorhandenen Verweises; ersetzt bei genau einem
   *  überlappenden Verweis die Anlage (siehe bearbeitbarerVerweis). */
  onVerweisBearbeiten?: (xmlId: string, eintrag: MarkierungsEintrag) => void;
  onKommentarAnfrage?: () => void;
  onEntfernen?: (eintraege: MarkierungsEintrag[]) => void;
  /** Baut das Zitat und schreibt es in die Zwischenablage (siehe
   *  useZitatKopieren.ts) – Rückgabe true = Erfolg (zeigt danach kurz
   *  "Zitat kopiert" an), false = kein Zitat bildbar (Banner wird von der
   *  Funktion selbst gezeigt, siehe dort) bzw. Zwischenablage-Zugriff
   *  fehlgeschlagen. */
  onZitatKopieren: (kopierZiel: { xmlId: string; pfad: Textpfad } | null) => Promise<boolean>;
  /** Siehe kopierenLaeuftRef-Kommentar in useAuswahlleiste.ts –
   *  MUSS während der "Zitat kopiert"-Anzeige (kopiertSichtbar unten) true
   *  sein, sonst blendet der dortige mouseup/selectionchange-Listener die
   *  Leiste vorzeitig wieder aus. Bleibt ab dem mousedown durchgängig true,
   *  bis ausblenden() (siehe useAuswahlleiste.ts) am Ende dieses
   *  gesamten Vorgangs den Guard selbst zurücksetzt – deckt also sowohl das
   *  Zeitfenster bis zum Auflösen von onZitatKopieren als auch die
   *  anschließende Anzeigedauer ab. */
  onKopierenLaeuftAendern: (laeuft: boolean) => void;
  /** Nach jeder Aktion aufgerufen, blendet die Leiste aus – siehe
   *  useAuswahlleiste.ts: ausblenden(). */
  onAusgefuehrt: () => void;
}

// Wie lange "Zitat kopiert" (siehe kopiertSichtbar unten) angezeigt wird,
// bevor die Leiste sich wie bei den übrigen Aktionen schließt.
const KOPIERT_ANZEIGE_MS = 1200;

const RAND_ABSTAND = 8;
const VERTIKAL_ABSTAND = 10;

/** Bearbeitungsaktion nur bei angebundenem Handler und genau einem Verweis. */
function verweisBearbeitenAktion(
  leiste: AuswahlleisteState,
  onVerweisBearbeiten: Props['onVerweisBearbeiten'],
): (() => void) | undefined {
  if (!onVerweisBearbeiten) return undefined;
  const ziel = bearbeitbarerVerweis(leiste);
  return ziel ? () => onVerweisBearbeiten(ziel.xmlId, ziel.eintrag) : undefined;
}

export function Auswahlleiste({
  leiste,
  darstellung = 'desktop',
  onUnterstreichen,
  onHervorheben,
  onVerweismarkierungAnfrage,
  onVerweisBearbeiten,
  onKommentarAnfrage,
  onEntfernen,
  onZitatKopieren,
  onKopierenLaeuftAendern,
  onAusgefuehrt,
}: Props) {
  const mobil = darstellung === 'mobile';
  const elRef = useRef<HTMLDivElement>(null);
  const [position, setPosition] = useState<{ left: number; top: number } | null>(null);
  const uiFaktor = useUiSkalierungsFaktor();
  const radiusRollen = useRadiusRollen();
  const abstandRollen = useAbstandRollen();
  // Mobile: verfügbare Breite des Textspaltenbereichs (positionierter Vorfahre).
  const [bereichBreite, setBereichBreite] = useState(0);

  // true = statt der Symbole U/H/§/💬(/Entfernen) steht kurz "Zitat kopiert"
  // da (siehe handleKopieren unten) – eigener, lokaler Zustand: rein
  // visuelles, kurzlebiges Feedback dieser einen Komponente, kein Store
  // nötig (analog zu `position` oben). Ändert NICHT die Größe der Leiste
  // (siehe Rendering unten: die ausgeblendeten Symbole bleiben gemountet,
  // nur unsichtbar) – die useLayoutEffect-Positionsberechnung unten braucht
  // deshalb auch keine Abhängigkeit davon.
  const [kopiertSichtbar, setKopiertSichtbar] = useState(false);
  const kopierLebensdauerRef = useRef<{
    aktuell: boolean;
    vorgang: number;
    timer?: ReturnType<typeof setTimeout>;
  } | null>(null);

  useLayoutEffect(() => {
    const lebensdauer = {
      aktuell: true,
      vorgang: 0,
      timer: undefined as ReturnType<typeof setTimeout> | undefined,
    };
    kopierLebensdauerRef.current = lebensdauer;
    setKopiertSichtbar(false);
    return () => {
      lebensdauer.aktuell = false;
      clearTimeout(lebensdauer.timer);
    };
  }, [leiste]);

  const { x, y } = leiste.position;
  const { top: auswahlOben, bottom: auswahlUnten } = leiste.selectionRect;
  const { einzeilig } = leiste;
  useLayoutEffect(() => {
    const bereich = elRef.current?.parentElement;
    if (!mobil || !bereich) return;
    const messen = () => setBereichBreite(bereich.clientWidth);
    messen();
    if (typeof ResizeObserver === 'undefined') return;
    const beobachter = new ResizeObserver(messen);
    beobachter.observe(bereich);
    return () => beobachter.disconnect();
  }, [mobil]);

  useLayoutEffect(() => {
    const el = elRef.current;
    if (!el || mobil) return;
    const { width, height } = el.getBoundingClientRect();

    let left = x - width / 2;
    left = Math.min(Math.max(left, RAND_ABSTAND), window.innerWidth - width - RAND_ABSTAND);

    // Nie über der Auswahl selbst: die Leiste liegt IMMER oberhalb von
    // auswahlOben oder unterhalb von auswahlUnten, nie
    // dazwischen. Näher am Pointer bevorzugt (Pointer liegt näher an
    // auswahlOben → oben bevorzugen, sonst unten), aber nur wenn dort
    // auch tatsächlich Platz ist – sonst automatischer Rückfall auf die
    // andere Seite. Reicht auf keiner Seite der volle Platz, wird die Seite
    // mit dem meisten verfügbaren Platz genommen (kein Überlappen der
    // Auswahl in Kauf nehmen, dafür ggf. an den Fensterrand geklemmt).
    const platzOben = auswahlOben - RAND_ABSTAND;
    const platzUnten = window.innerHeight - auswahlUnten - RAND_ABSTAND;
    // Bei einzeiliger Auswahl IMMER oberhalb bevorzugen (siehe
    // useAuswahlleiste.ts: einzeilig) statt anhand des
    // Loslass-Punkts zu entscheiden – bei einer einzelnen Zeile liegt der
    // Loslass-Punkt praktisch immer näher am unteren Rand der Auswahl (dort
    // endet der Drag), was die Leiste vorher fast immer nach UNTEN drängte,
    // obwohl oben meist ausreichend Platz ist. Nur bei mehrzeiliger Auswahl
    // bleibt die bisherige Punkt-basierte Entscheidung sinnvoll (dort kann
    // der Loslasspunkt oben oder unten liegen, je nach Drag-Richtung).
    const naeherAnOben = einzeilig ? true : Math.abs(y - auswahlOben) <= Math.abs(auswahlUnten - y);

    const obenPasstAusreichend = platzOben >= height;
    const untenPasstAusreichend = platzUnten >= height;

    let oben: boolean;
    if (obenPasstAusreichend && untenPasstAusreichend) oben = naeherAnOben;
    else if (obenPasstAusreichend) oben = true;
    else if (untenPasstAusreichend) oben = false;
    else oben = platzOben >= platzUnten; // keine Seite reicht ganz aus – die geräumigere nehmen

    let top = oben ? auswahlOben - height - VERTIKAL_ABSTAND : auswahlUnten + VERTIKAL_ABSTAND;
    top = Math.min(Math.max(top, RAND_ABSTAND), window.innerHeight - height - RAND_ABSTAND);

    setPosition({ left, top });
  }, [x, y, auswahlOben, auswahlUnten, einzeilig, mobil]);

  function ausloesen(action: () => void) {
    action();
    onAusgefuehrt();
  }

  // Eigener, asynchroner Ablauf statt ausloesen(): bei Erfolg bleibt die
  // Leiste noch KOPIERT_ANZEIGE_MS sichtbar (siehe kopiertSichtbar-Rendering
  // unten), erst danach onAusgefuehrt(). Bei Misserfolg (Banner wurde
  // bereits von onZitatKopieren selbst gezeigt, siehe dort) schließt die
  // Leiste sofort wie bei den übrigen Symbolen.
  async function handleKopieren() {
    const lebensdauer = kopierLebensdauerRef.current;
    if (!lebensdauer?.aktuell) return;
    const vorgang = ++lebensdauer.vorgang;
    clearTimeout(lebensdauer.timer);
    const erfolgreich = await onZitatKopieren(leiste.kopierZiel);
    // Der Schreibzugriff bleibt bestehen; überholt ist nur seine UI-Fortsetzung.
    if (!lebensdauer.aktuell || lebensdauer.vorgang !== vorgang) return;
    if (erfolgreich) {
      setKopiertSichtbar(true);
      lebensdauer.timer = setTimeout(() => {
        if (lebensdauer.aktuell && lebensdauer.vorgang === vorgang) onAusgefuehrt();
      }, KOPIERT_ANZEIGE_MS);
    } else {
      onAusgefuehrt();
    }
  }

  // aktiv: gilt für die vier Hinzufügen-Symbole (U/H/§/💬) – ausgegraut bei
  // ueberspannt (Auswahl über mehrere Normteile) ODER blockiert (bestehender
  // Verweis/Kommentar im Weg, siehe beurteileMarkierungsauswahl), bleiben in
  // beiden Fällen klickbar, die Handler zeigen dann selbst das Banner.
  // zeigeEntfernen bewusst UNABHÄNGIG von aktiv: das Entfernen-Symbol soll
  // gerade bei blockiert weiterhin aktiv bleiben (Entfernen löst die
  // Blockierung auf); bei ueberspannt ist ueberlappende ohnehin immer leer
  // (siehe useAuswahlleiste.ts), die explizite Prüfung dort bleibt
  // nur als sprechender Ausstieg erhalten.
  const aktiv = !leiste.ueberspannt && !leiste.blockiert;
  const zeigeEntfernen: boolean = !leiste.ueberspannt && leiste.ueberlappende.length > 0;
  const kopierAktiv = !!leiste.kopierZiel;

  const entfernen =
    zeigeEntfernen && onEntfernen ? () => onEntfernen(leiste.ueberlappende) : undefined;
  const verweisBearbeiten = verweisBearbeitenAktion(leiste, onVerweisBearbeiten);
  // Mobile Maße: Ausgangspunkt reguläre Bediengröße, Abstände aus Stilrollen.
  const anzahl = [
    onUnterstreichen,
    onHervorheben,
    verweisBearbeiten ?? onVerweismarkierungAnfrage,
    onKommentarAnfrage,
    entfernen,
    handleKopieren,
  ].filter(Boolean).length;
  const mobilPadding = abstandRollen.sehrKompakt;
  const mobilRand = abstandRollen.standard;
  const masse = symbolmasse(mobil, uiFaktor, {
    basis: mindestBedienflaeche(uiFaktor),
    verfuegbareBreite: bereichBreite - 2 * mobilRand,
    anzahl,
    festerAnteil: 2 * mobilPadding + 2,
  });
  const symbolAbstand = mobil ? 0 : pxSkaliert(2, uiFaktor);

  const leistenStil: React.CSSProperties = mobil
    ? mobilerLeistenStil(mobilRand, radiusRollen.bedieninsel)
    : {
        ...LEISTENRAHMEN,
        position: 'fixed',
        left: position?.left ?? 0,
        top: position?.top ?? 0,
        visibility: position ? 'visible' : 'hidden',
        display: 'flex',
        gap: symbolAbstand,
        // Keine bestehende paddingRollen-Rolle passt (kein zweiter
        // Anwendungsfall für ein allseitig gleiches 4px-Element-Padding
        // dieser Art) – daher direkt pxSkaliert() mit eigenem Rohwert.
        padding: pxSkaliert(4, uiFaktor),
        borderRadius: pxSkaliert(8, uiFaktor),
      };

  const inhalt = (
    <>
      {/* Umschließt genau die Symbole, die bei "Zitat kopiert" ausgeblendet
          werden (U/H/§/💬 sowie ggf. Entfernen) – bleiben dabei bewusst
          GEMOUNTET (nur opacity:0 + pointer-events:none) statt entfernt zu
          werden: nur so behält die Leiste exakt ihre bisherige Breite/Höhe
          und muss ihre Position nicht neu berechnen (siehe useLayoutEffect
          oben, das absichtlich NICHT von kopiertSichtbar abhängt). Der
          Bestätigungstext wird absolut über genau diesen freiwerdenden
          Bereich gelegt und darin zentriert (position:relative-Anker unten).
          Mobil liegen Symbole und (stets gemessener, ggf. unsichtbarer)
          Bestätigungstext in derselben Rasterzelle: die Leiste ist so breit
          wie das Breitere von beiden und ändert ihre Größe nie – auch wenn
          außer dem Kopieren keine Aktion angebunden ist. */}
      <div
        style={
          mobil
            ? { display: 'grid', alignItems: 'center', justifyItems: 'center' }
            : {
                position: 'relative',
                display: 'flex',
                alignItems: 'center',
                gap: symbolAbstand,
              }
        }
      >
        <div
          style={{
            display: 'flex',
            alignItems: 'center',
            gap: symbolAbstand,
            opacity: kopiertSichtbar ? 0 : 1,
            pointerEvents: kopiertSichtbar ? 'none' : 'auto',
            ...(mobil && { gridArea: '1 / 1' }),
          }}
        >
          <MarkierungsSymbole
            aktiv={aktiv}
            masse={masse}
            ausloesen={ausloesen}
            onUnterstreichen={onUnterstreichen}
            onHervorheben={onHervorheben}
            onVerweismarkierungAnfrage={onVerweismarkierungAnfrage}
            onVerweisBearbeiten={verweisBearbeiten}
            onKommentarAnfrage={onKommentarAnfrage}
            onEntfernen={entfernen}
          />
        </div>

        <KopiertRueckmeldung mobil={mobil} sichtbar={kopiertSichtbar} innenabstand={mobilPadding} />
      </div>

      {/* IMMER gerendert (auch während kopiertSichtbar): bleibt dadurch über
          den gesamten Klick-Vorgang hinweg dieselbe Komponenteninstanz,
          sodass ihre lokale Klick-Animation (Symbol: gedrueckt-State,
          klickAnimation-Prop) tatsächlich sichtbar abläuft. */}
      <Symbol
        titel="Zitat kopieren"
        aktiv={kopierAktiv}
        masse={masse}
        klickAnimation
        onKlick={handleKopieren}
      >
        <KopierenIcon groesse={masse.icon} />
      </Symbol>
    </>
  );

  return (
    <TextAttributElement
      element="div"
      ref={elRef}
      data-auswahlleiste=""
      role="toolbar"
      aria-label="Auswahlaktionen"
      style={leistenStil}
      // Verhindert, dass ein Klick INNERHALB der Leiste (z.B. auf den
      // Zwischenraum zwischen den Symbolen) als "woanders geklickt" die
      // Selektion kollabieren lässt.
      //
      // onKopierenLaeuftAendern(true) MUSS bereits hier (mousedown) und
      // nicht erst im click-Handler von "Zitat kopieren" gesetzt werden:
      // das native 'mouseup' (das in useAuswahlleiste.ts den
      // Auto-Hide auslöst) feuert VOR Reacts synthetischem 'click' – ein im
      // Klick-Handler gesetzter Guard käme also zu spät, die Leiste wäre zu
      // dem Zeitpunkt schon ausgeblendet. Gilt für ALLE Symbole (nicht nur
      // Kopieren): harmlos, da ausblenden() (siehe useAuswahlleiste.ts)
      // den Guard nach jeder Aktion zuverlässig wieder zurücksetzt.
      onMouseDown={(e) => {
        e.preventDefault();
        onKopierenLaeuftAendern(true);
      }}
    >
      {mobil ? (
        <MobilerScrollrahmen innenabstand={mobilPadding}>{inhalt}</MobilerScrollrahmen>
      ) : (
        inhalt
      )}
    </TextAttributElement>
  );
}
