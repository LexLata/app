// Der Chip erfasst Tastendrücke während der Aufnahme in der Capture-Phase.

import { TextAnzeige } from '@/components/textanzeige/textanzeige.index';
import type { Gesetzesreferenz } from '@/lib/domain/gesetz/gesetzTypes';
import {
  useState,
  useEffect,
  useRef,
  useImperativeHandle,
  type RefObject,
  type FocusEvent,
} from 'react';
import {
  speichereGesetzeskurzbefehl,
  loescheGesetzeskurzbefehl,
} from '@/lib/persistenz/nutzerdaten/gesetzeskurzbefehlSpeicher';
import {
  gesetzeskurzbefehlAlsText,
  gesetzeskurzbefehlVonEvent,
  type Gesetzeskurzbefehl,
  type KurzbefehlPruefung,
  tastenkuerzelAnzeige,
} from '@/lib/plattform/tastenkuerzel/tastenkuerzel.index';
import { usePlattform } from '@/hooks/utils/usePlattform';
import { useTextRollen } from '@/hooks/stil/useTextRollen';
import { useUiSkalierungsFaktor } from '@/hooks/einstellungen/useUiGroesse';
import { badgePadding, pxSkaliert } from '@/lib/stil/paddingRollen';
import { useRadiusRollen } from '@/hooks/stil/useRadiusRollen';

function aufnahmefehler(
  grund: Exclude<KurzbefehlPruefung, 'ok'>,
  plattform: ReturnType<typeof usePlattform>['plattform'],
): string {
  const fehlertexte: Record<Exclude<KurzbefehlPruefung, 'ok'>, string> = {
    'app-belegt': 'Von der App belegt',
    'system-belegt': 'Vom Betriebssystem belegt',
    'primaertaste-fehlt':
      plattform === 'macos' ? 'Command oder Control erforderlich' : 'Strg erforderlich',
    altgr: 'AltGr ist nicht zulässig',
    'strg-alt': 'Strg+Alt ist nicht zulässig',
    meta:
      plattform === 'linux' ? 'Super-Taste ist nicht zulässig' : 'Windows-Taste ist nicht zulässig',
    'taste-unbekannt': 'Taste nicht erkannt',
    doppelt: 'Bereits vergeben',
  };
  return fehlertexte[grund];
}

function wechsleTabFokus(
  e: KeyboardEvent,
  chip: HTMLDivElement | null,
  fusszeile: HTMLDivElement | null | undefined,
) {
  const ersterButton = fusszeile?.querySelector('button');
  const quelle = e.shiftKey ? ersterButton : chip;
  const ziel = e.shiftKey ? chip : ersterButton;
  if (document.activeElement === quelle && ziel) {
    e.preventDefault();
    ziel.focus();
  }
}

export interface KurzbefehlAufnahme {
  beispiel: string | null;
  fusszeile?: RefObject<HTMLDivElement | null>;
  aktionen?: RefObject<{ abbrechen: () => void; loeschen: () => void } | null>;
}

interface KurzbefehlChipProps {
  aufnahme: KurzbefehlAufnahme | null;
  gesetz: Gesetzesreferenz;
  kurzbefehl: Gesetzeskurzbefehl | null;
  /** Hover-Zustand der übergeordneten Zeile */
  rowHovered: boolean;
  aktiv: boolean;
  /** Eine andere Zeile nimmt gerade auf → + Kurzbefehl ausblenden */
  anyRecording: boolean;
  onGesetzeskurzbefehleGeaendert: () => void;
  /** Zeile als selektiert markieren (beim Start des Recordings) */
  onSelektieren: () => void;
  /** Meldet dem Parent: diese Zeile nimmt auf */
  onRecordingStart: () => void;
  /** Meldet dem Parent: diese Zeile ist fertig */
  onRecordingStop: () => void;
}

export function KurzbefehlChip({
  aufnahme,
  gesetz,
  kurzbefehl,
  rowHovered,
  aktiv,
  anyRecording,
  onGesetzeskurzbefehleGeaendert,
  onSelektieren,
  onRecordingStart,
  onRecordingStop,
}: KurzbefehlChipProps) {
  const { plattform, istMac } = usePlattform();
  const textRollen = useTextRollen();
  const uiFaktor = useUiSkalierungsFaktor();
  const radiusRollen = useRadiusRollen();
  const recording = aufnahme !== null;
  const [fehler, setFehler] = useState<string | null>(null);
  const [hovered, setHovered] = useState(false);
  const chipRef = useRef<HTMLDivElement>(null);

  // Die Referenz sperrt den Auftrag synchron, auch zwischen zwei Renderzyklen.
  const aufnahmeRef = useRef<{ schreibt: boolean } | null>(null);

  function startRecording() {
    aufnahmeRef.current = { schreibt: false };
    setFehler(null);
    onSelektieren();
    onRecordingStart();
  }

  useEffect(() => {
    return () => {
      aufnahmeRef.current = null;
    };
  }, []);

  useEffect(() => {
    if (recording) chipRef.current?.focus();
  }, [recording]);

  function beendeAufnahme(fehlertext: string | null) {
    aufnahmeRef.current = null;
    setFehler(fehlertext);
    onRecordingStop();
  }

  async function schreibeAufnahme(kurzbefehl?: Gesetzeskurzbefehl, ereignis?: KeyboardEvent) {
    const auftrag = aufnahmeRef.current;
    if (!auftrag || auftrag.schreibt) return;
    auftrag.schreibt = true;
    let fehlertext: string | null = null;
    try {
      if (kurzbefehl) {
        const ergebnis = await speichereGesetzeskurzbefehl(gesetz, kurzbefehl, ereignis);
        if (ergebnis !== 'ok') fehlertext = aufnahmefehler(ergebnis, plattform);
      } else {
        await loescheGesetzeskurzbefehl(gesetz);
      }
    } catch (ausnahme) {
      console.error('Gesetzeskurzbefehl konnte nicht gespeichert werden:', gesetz, ausnahme);
      fehlertext = 'Konnte nicht gespeichert werden';
    }
    if (fehlertext === null) onGesetzeskurzbefehleGeaendert();
    if (aufnahmeRef.current === auftrag) beendeAufnahme(fehlertext);
  }

  function abbrechen() {
    if (aufnahmeRef.current && !aufnahmeRef.current.schreibt) beendeAufnahme(null);
  }

  useImperativeHandle(aufnahme?.aktionen, () => ({
    abbrechen,
    loeschen: () => void schreibeAufnahme(),
  }));

  function verarbeiteTaste(e: KeyboardEvent, ohneModifier: boolean) {
    if (ohneModifier && e.key === 'Escape') {
      abbrechen();
      return;
    }
    if (ohneModifier && (e.key === 'Delete' || e.key === 'Backspace')) {
      void schreibeAufnahme();
      return;
    }
    const eingabe = gesetzeskurzbefehlVonEvent(e, plattform);
    if (eingabe.art === 'abgelehnt') beendeAufnahme(aufnahmefehler(eingabe.grund, plattform));
    if (eingabe.art === 'kandidat') void schreibeAufnahme(eingabe.kurzbefehl, e);
  }

  useEffect(() => {
    if (!aufnahme) return;

    const handler = (e: KeyboardEvent) => {
      const fokus = document.activeElement;
      const fusszeileHatFokus = aufnahme.fusszeile?.current?.contains(fokus);
      if (!aufnahmeRef.current || (chipRef.current !== fokus && !fusszeileHatFokus)) return;
      const ohneModifier =
        !e.metaKey && !e.ctrlKey && !e.shiftKey && !e.altKey && !e.getModifierState('AltGraph');
      if (e.key === 'Tab' && !e.metaKey && !e.ctrlKey && !e.altKey) {
        wechsleTabFokus(e, chipRef.current, aufnahme.fusszeile?.current);
        return;
      }
      if (fusszeileHatFokus && ohneModifier && (e.key === 'Enter' || e.key === ' ')) return;

      e.stopImmediatePropagation();
      e.preventDefault();
      if (aufnahmeRef.current.schreibt || e.repeat || e.isComposing) return;

      verarbeiteTaste(e, ohneModifier);
    };

    const fusszeile = aufnahme.fusszeile?.current;
    const verlasseFusszeile = (e: globalThis.FocusEvent) => {
      if (e.relatedTarget === chipRef.current) return;
      if (!(e.relatedTarget instanceof Node) || !fusszeile?.contains(e.relatedTarget)) abbrechen();
    };
    fusszeile?.addEventListener('focusout', verlasseFusszeile);
    window.addEventListener('keydown', handler, true);
    return () => {
      fusszeile?.removeEventListener('focusout', verlasseFusszeile);
      window.removeEventListener('keydown', handler, true);
    };
  });

  function handleBlur(e: FocusEvent<HTMLDivElement>) {
    if (
      e.relatedTarget instanceof Node &&
      aufnahme?.fusszeile?.current?.contains(e.relatedTarget)
    ) {
      return;
    }
    abbrechen();
  }

  const base: React.CSSProperties = {
    ...textRollen.mikrotext,
    padding: badgePadding(uiFaktor),
    borderRadius: radiusRollen.klein,
    flexShrink: 0,
    whiteSpace: 'nowrap',
    fontFamily: 'inherit',
    userSelect: 'none',
    lineHeight: '18px',
    minWidth: pxSkaliert(52, uiFaktor),
    textAlign: 'center',
    outline: 'none', // Fokus-Ring unterdrücken (eigenes Styling im recording-Zustand)
  };

  // 1. Aufnahme-Modus: fokussierbar für Blur-Erkennung; Tastatur via capture-Listener
  if (aufnahme) {
    return (
      <div
        ref={chipRef}
        tabIndex={0}
        onBlur={handleBlur}
        style={{
          ...base,
          border: '1px solid var(--rahmen)',
          background: 'var(--bg-leiste)',
          color: 'var(--text-primaer)',
          cursor: 'default',
          flex: '1 1 max-content',
          minWidth: 0,
          whiteSpace: 'normal',
        }}
      >
        <AufnahmeHinweis beispiel={aufnahme.beispiel} />
      </div>
    );
  }

  // 2. Fehlermeldung – bleibt sichtbar bis zum nächsten Klick auf den Chip
  if (fehler) {
    return (
      <TextAnzeige
        element="div"
        title="Klicken, um es erneut zu versuchen"
        onClick={(e) => {
          e.stopPropagation();
          startRecording();
        }}
        style={{
          ...base,
          border: '1px solid var(--rahmen)',
          background: 'var(--bg-leiste)',
          color: 'var(--akzent-warnung)',
          cursor: 'pointer',
        }}
        text={fehler}
      />
    );
  }

  // 3. Kurzbefehl gesetzt – immer sichtbar, Hover-Effekt
  if (kurzbefehl) {
    return (
      <TextAnzeige
        element="div"
        title={`Klicken, um Kurzbefehl zu ändern · ${tastenkuerzelAnzeige('gesetzesuebersicht-loeschen-entf', istMac)} löscht den Kurzbefehl`}
        onClick={(e) => {
          e.stopPropagation();
          startRecording();
        }}
        onMouseEnter={() => setHovered(true)}
        onMouseLeave={() => setHovered(false)}
        style={{
          ...base,
          border: '1px solid var(--rahmen)',
          background: hovered
            ? 'color-mix(in srgb, var(--akzent) 10%, var(--bg-leiste))'
            : 'var(--bg-leiste)',
          color: hovered ? 'var(--akzent)' : 'var(--text-sekundaer)',
          cursor: 'pointer',
        }}
        text={gesetzeskurzbefehlAlsText(kurzbefehl, plattform)}
      />
    );
  }

  // 4. Kein Kurzbefehl – bei Zeilen-Hover sichtbar (außer wenn eine andere Zeile aufnimmt)
  const sichtbar = rowHovered && !anyRecording;
  const farbe = aktiv ? 'var(--auswahl-text)' : 'var(--text-primaer)';
  return (
    <TextAnzeige
      element="div"
      title="Klicken, um Kurzbefehl festzulegen"
      onClick={(e) => {
        e.stopPropagation();
        startRecording();
      }}
      style={{
        ...base,
        border: aktiv
          ? `1px dashed ${farbe}`
          : `1px dashed color-mix(in srgb, ${farbe} 40%, transparent)`,
        background: 'transparent',
        color: farbe,
        cursor: 'pointer',
        opacity: sichtbar ? (aktiv ? 1 : 0.7) : 0,
        pointerEvents: sichtbar ? 'auto' : 'none',
        transition: 'opacity 0.1s',
      }}
      text="+ Kurzbefehl"
    />
  );
}

function AufnahmeHinweis({ beispiel }: { beispiel: string | null }) {
  if (beispiel === null) return <TextAnzeige text="Drücken Sie eine Tastenkombination." />;
  return (
    <>
      <TextAnzeige text="Drücken Sie eine Tastenkombination, z. B. " />
      <TextAnzeige text={beispiel} style={{ whiteSpace: 'nowrap' }} />
    </>
  );
}
