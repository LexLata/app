// Suchansicht.tsx
// Stabiler Suchkopf (Eingabefeld und Modusleiste) über dem Ergebnisinhalt des aktiven Suchmodus.
// Gemeinsame Bedienlogik beider Plattformen: Platzhalter und Inhalt je Suchmodus, Abbildung der
// Moduswahl auf Suchziele und die Wechselsperre (extern oder laufender Import).
import {
  useLayoutEffect,
  useRef,
  useState,
  type ComponentProps,
  type ReactElement,
  type RefObject,
} from 'react';
import type { Suchziel } from '@/hooks/suchsteuerung/suchsteuerung.index';
import { volltextPlatzhalter } from '@/hooks/volltextsuch-steuerung/volltextsuch-steuerung.index';
import { SuchleisteKopf } from './SuchleisteKopf';
import { SuchmodusLeiste } from './SuchmodusLeiste';

type Kopf = ComponentProps<typeof SuchleisteKopf>;

const NORMMODUS: Suchziel = { modus: 'normmodus' };
const volltextIn = (alleGesetze: boolean): Suchziel => ({
  modus: 'volltextmodus',
  bereich: alleGesetze ? 'alleGesetze' : 'aktivesGesetz',
});

export interface SuchansichtProps {
  /** Eingabefeld; die Ergebnisinhalte nutzen es für Tastatur- und Aktualitätsprüfungen. */
  inputRef: RefObject<HTMLInputElement | null>;
  suchtext: string;
  onSuchtextAendern: (text: string) => void;
  /** Zugänglicher Name des Eingabefelds. */
  beschriftung?: string;
  /** Wirksames Suchziel der Suchsitzung (Suchmodus mit tatsächlichem Suchbereich). */
  suchziel: Suchziel;
  /**
   * Moduswahl; fehlt, wenn keine angeboten wird (z. B. minimalistischer Modus). Dann bieten auch
   * die Ergebnisinhalte keinen Wechsel an. `kurztitel` des aktiven Gesetzes bietet im
   * Volltextmodus den Bereichswechsel an. `wechseln` erhält nur ungesperrte Wechsel.
   */
  moduswahl?: { kurztitel?: string; wechseln: (ziel: Suchziel) => void };
  /** Wechselsperre von außen (z. B. Einführung); ein laufender Import sperrt zusätzlich. */
  wechselGesperrt?: boolean;
  /** Meldet die wirksame Wechselsperre (von außen oder laufender Import), z. B. für Kürzel. */
  onWechselsperre?: (gesperrt: boolean) => void;
  /** Nur die aktive (oberste) Einbettung fokussiert das Eingabefeld und wechselt den Modus. */
  aktiv?: boolean;
  dataEinfuehrungZiel?: string;
  /** Plattformergänzungen des Suchkopfs (mobile Tastatur, Cursor, Zurück, Menü). */
  kopf?: Pick<Kopf, 'eingabeBedienung' | 'cursor' | 'vorn' | 'aktionen'>;
  /** Ergebnisinhalt Norm öffnen; meldet laufenden Import über `onImportLaeuft`. */
  normmodusInhalt: (bedienung: {
    zumVolltext?: () => void;
    onImportLaeuft: (laeuft: boolean) => void;
  }) => ReactElement;
  /** Ergebnisinhalt der Volltextsuche. */
  volltextInhalt: (bedienung: { zumNormmodus?: () => void }) => ReactElement;
}

function modusleiste(
  suchziel: Suchziel,
  kurztitel: string | undefined,
  deaktiviert: boolean,
  wechseln: (ziel: Suchziel) => void,
): ComponentProps<typeof SuchmodusLeiste> {
  if (suchziel.modus === 'normmodus') {
    return { aktiv: 'normmodus', onModusWechseln: () => wechseln(volltextIn(false)), deaktiviert };
  }
  const alleGesetze = suchziel.bereich === 'alleGesetze';
  return {
    aktiv: 'volltextmodus',
    onModusWechseln: () => wechseln(NORMMODUS),
    suchbereich:
      kurztitel === undefined
        ? undefined
        : {
            kurztitel,
            naechster: alleGesetze ? 'gesetz' : 'alle',
            wechseln: () => wechseln(volltextIn(!alleGesetze)),
          },
  };
}

export function Suchansicht({
  inputRef,
  suchtext,
  onSuchtextAendern,
  beschriftung,
  suchziel,
  moduswahl,
  wechselGesperrt = false,
  onWechselsperre,
  aktiv = true,
  dataEinfuehrungZiel,
  kopf,
  normmodusInhalt,
  volltextInhalt,
}: SuchansichtProps) {
  const [importLaeuft, setImportLaeuft] = useState(false);
  const gesperrt = wechselGesperrt || importLaeuft;
  useLayoutEffect(() => {
    onWechselsperre?.(gesperrt);
  }, [onWechselsperre, gesperrt]);
  useLayoutEffect(() => () => onWechselsperre?.(false), [onWechselsperre]);

  // Fokus beim ersten Aktivwerden mit Cursor am Ende; wird die Einbettung wieder aktiv
  // (z. B. nach einer darüberliegenden Ebene), bleiben Cursor und Selektion stehen.
  const eingetreten = useRef(false);
  useLayoutEffect(() => {
    const feld = inputRef.current;
    if (!aktiv || !feld) return;
    if (eingetreten.current) {
      if (feld.ownerDocument.activeElement !== feld) feld.focus({ preventScroll: true });
      return;
    }
    eingetreten.current = true;
    feld.focus({ preventScroll: true });
    // Ein leeres Feld hat den Cursor bereits am Ende.
    const ende = feld.value.length;
    if (ende > 0) feld.setSelectionRange(ende, ende);
  }, [aktiv, inputRef]);
  // Ein Moduswechsel behält Eingabefeld, Cursor und Selektion; nur fehlender Fokus kehrt zurück.
  const alleGesetze = suchziel.modus === 'volltextmodus' && suchziel.bereich === 'alleGesetze';
  const kennung = suchziel.modus === 'volltextmodus' ? `volltext:${alleGesetze}` : suchziel.modus;
  const letzterModus = useRef(kennung);
  useLayoutEffect(() => {
    if (letzterModus.current === kennung) return;
    letzterModus.current = kennung;
    const feld = inputRef.current;
    if (aktiv && feld && feld.ownerDocument.activeElement !== feld)
      feld.focus({ preventScroll: true });
  }, [aktiv, inputRef, kennung]);

  const wechseln =
    moduswahl &&
    ((ziel: Suchziel) => {
      if (aktiv && !gesperrt) moduswahl.wechseln(ziel);
    });
  const leiste =
    moduswahl &&
    wechseln &&
    modusleiste(suchziel, moduswahl.kurztitel, !aktiv || gesperrt, wechseln);
  const inhalt: ReactElement =
    suchziel.modus === 'normmodus'
      ? normmodusInhalt({
          zumVolltext: wechseln && (() => wechseln(volltextIn(false))),
          onImportLaeuft: setImportLaeuft,
        })
      : volltextInhalt({ zumNormmodus: wechseln && (() => wechseln(NORMMODUS)) });

  return (
    <>
      <SuchleisteKopf
        inputRef={inputRef}
        mitModusleiste={!!leiste}
        dataEinfuehrungZiel={dataEinfuehrungZiel}
        value={suchtext}
        onChange={onSuchtextAendern}
        platzhalter={
          suchziel.modus === 'normmodus'
            ? 'Gesetz oder Norm eingeben …'
            : volltextPlatzhalter(alleGesetze)
        }
        beschriftung={beschriftung}
        eingabeBedienung={kopf?.eingabeBedienung}
        cursor={kopf?.cursor}
        vorn={kopf?.vorn}
        aktionen={kopf?.aktionen}
      />
      {!!leiste && (
        <SuchmodusLeiste
          aktiv={leiste.aktiv}
          onModusWechseln={leiste.onModusWechseln}
          deaktiviert={leiste.deaktiviert}
          suchbereich={leiste.suchbereich}
        />
      )}
      {inhalt}
    </>
  );
}
