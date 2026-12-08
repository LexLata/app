// Gemeinsame Felder, Textbezug und Meldungen des Kommentarformulars.
import { TextAnzeige } from '@/components/textanzeige/textanzeige.index';
import { type RefObject } from 'react';
import type { KommentarAnfrage } from '@/lib/markierungen/hilfsfenster-aktionen/hilfsfenster-aktionen.index';
import { useTextRollen } from '@/hooks/stil/useTextRollen';
import {
  FensterEingabeFeld,
  type FensterEingabeBedienung,
} from '@/components/markierungsformulare/FensterEingabeFeld';
import {
  FensterTextbezugMitSpeicherAbschluss,
  type AusgangsstellenPruefung,
} from '@/components/markierungsformulare/FensterTextbezugCheckbox';

interface KommentarFormularInhaltDaten {
  kommentarText: string;
  textbezug: boolean;
  ausgangsPruefung?: AusgangsstellenPruefung;
  laeuft: boolean;
  gespeichert: boolean;
  uebertragungOffen: boolean;
  /** Inline-Fehlermeldung (siehe KommentarFenster.tsx: speichern) – deckt
   *  sowohl den Duplikat-Fall als auch einen Bearbeiten-Wettlauf ab (Kommentar
   *  wurde zwischenzeitlich in einem anderen Fenster verändert/gelöscht).
   *  null = keine Meldung. */
  fehler: string | null;
  kommentarTextRef: RefObject<HTMLTextAreaElement | null>;
  onKommentarTextChange: (wert: string) => void;
  onTextbezugChange: (wert: boolean) => void;
}

interface KommentarFormularInhaltProps {
  kontext: KommentarAnfrage;
  inhalt: KommentarFormularInhaltDaten;
  onEnter?: () => void;
  automatischFokussieren?: boolean;
  mobil?: boolean;
  eingabeBedienung?: FensterEingabeBedienung;
}

export function KommentarFormularInhalt({
  kontext,
  inhalt: {
    kommentarText,
    textbezug,
    ausgangsPruefung,
    laeuft,
    gespeichert,
    uebertragungOffen,
    fehler,
    kommentarTextRef,
    onKommentarTextChange,
    onTextbezugChange,
  },
  onEnter,
  automatischFokussieren,
  mobil,
  eingabeBedienung,
}: KommentarFormularInhaltProps) {
  const textRollen = useTextRollen();
  const eingabenGesperrt = laeuft || gespeichert;
  const bezugstext =
    kontext.auswahl?.bezugstext ?? kontext.bearbeiten?.textbezug?.bezugstext ?? null;
  return (
    <>
      <FensterEingabeFeld
        eingabeBedienung={eingabeBedienung}
        value={kommentarText}
        cursorAmEnde={!!kontext.bearbeiten}
        disabled={eingabenGesperrt}
        rows={2}
        minHeight={50}
        platzhalter="Kommentar…"
        textareaRef={kommentarTextRef}
        onChange={onKommentarTextChange}
        onEnter={onEnter}
        automatischFokussieren={automatischFokussieren}
        mobileEingabe={mobil ? 'kommentar' : undefined}
        schreibunterstuetzung
      />

      <FensterTextbezugMitSpeicherAbschluss
        bezugstext={bezugstext}
        checked={textbezug}
        disabled={eingabenGesperrt}
        pruefung={ausgangsPruefung}
        onChange={onTextbezugChange}
        uebertragungOffen={uebertragungOffen}
      />

      {fehler ? <TextAnzeige style={textRollen.fehlertext} text={fehler} /> : null}
    </>
  );
}
