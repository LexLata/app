// useFensterSchliessenAbsichern.ts
// Fragt bei Textänderungen nach, speichert auf Wunsch und wartet vor dem Schließen.
// Dieselbe Prüfung beantwortet die Beenden-Anfrage; das Fenster bleibt dabei offen.

import { isTauri } from '@tauri-apps/api/core';
import { useEffect, useRef, useState } from 'react';
import { warteAufSpeicherBatchAbschluss } from '@/lib/persistenz/gesetz/gesetz.index';
import { useBeendenAnfrage } from '@/desktop/hooks/beenden-anfrage/useBeendenAnfrage';

import {
  pruefeMarkierungsSchliessentscheidung,
  type RueckfrageStellen,
} from '@/hooks/markierungen/schliessschutz/schliessentscheidung/schliessentscheidung.index';

export function useFensterSchliessenAbsichern(
  istGeaendert: boolean,
  fehlerAnzeigen: (meldung: string) => void,
  speichern: () => Promise<boolean>,
  vorSchliessen?: (frage: RueckfrageStellen, signal?: AbortSignal) => Promise<boolean>,
  laufendesSpeichernVorSchliessen?: () => Promise<boolean> | null,
) {
  const [bereit, setBereit] = useState(!isTauri());
  const [schliessvorgangAktiv, setSchliessvorgangAktiv] = useState(false);
  const [registrierungsFehler, setRegistrierungsFehler] = useState<string | null>(null);
  const istGeaendertRef = useRef(istGeaendert);
  const fehlerAnzeigenRef = useRef(fehlerAnzeigen);
  const speichernRef = useRef(speichern);
  const vorSchliessenRef = useRef(vorSchliessen);
  const laufendesSpeichernRef = useRef(laufendesSpeichernVorSchliessen);
  const bewusstRef = useRef(false);
  const bewusstEreignisRef = useRef(false);
  const vorgangRef = useRef<{
    selbstSchliessen: boolean;
    ende: Promise<boolean>;
    abschliessen: (geschlossen: boolean) => void;
  } | null>(null);
  const rueckfrageOffenRef = useRef(false);
  const listenerAktivRef = useRef(false);

  istGeaendertRef.current = istGeaendert;
  fehlerAnzeigenRef.current = fehlerAnzeigen;
  speichernRef.current = speichern;
  vorSchliessenRef.current = vorSchliessen;
  laufendesSpeichernRef.current = laufendesSpeichernVorSchliessen;

  function vorgangBeginnen(selbstSchliessen: boolean) {
    let abschliessen!: (geschlossen: boolean) => void;
    const ende = new Promise<boolean>((resolve) => (abschliessen = resolve));
    vorgangRef.current = { selbstSchliessen, ende, abschliessen };
    setSchliessvorgangAktiv(true);
  }

  function vorgangAbschliessen(geschlossen = false) {
    vorgangRef.current?.abschliessen(geschlossen);
    vorgangRef.current = null;
    setSchliessvorgangAktiv(false);
  }

  async function rueckfrageStellen<T>(dialog: () => Promise<T>, melden?: () => void): Promise<T> {
    rueckfrageOffenRef.current = true;
    try {
      const auswahl = dialog();
      melden?.();
      return await auswahl;
    } finally {
      rueckfrageOffenRef.current = false;
    }
  }

  async function schliessenPruefen(
    frage: RueckfrageStellen,
    signal?: AbortSignal,
  ): Promise<boolean> {
    try {
      return (await vorSchliessenRef.current?.(frage, signal)) ?? true;
    } catch (fehler) {
      console.error('Vorprüfung beim Schließen fehlgeschlagen:', fehler);
      fehlerAnzeigenRef.current('Das Fenster konnte nicht geschlossen werden.');
      return false;
    }
  }

  function entscheideBeiAenderung(frage: RueckfrageStellen) {
    return pruefeMarkierungsSchliessentscheidung({
      istGeaendert: istGeaendertRef.current,
      speichern: speichernRef.current,
      fehlerAnzeigen: fehlerAnzeigenRef.current,
      frage,
    });
  }

  useEffect(() => {
    if (!isTauri()) return;
    let abgebrochen = false;
    let unlisten: (() => void) | undefined;
    void (async () => {
      try {
        const { getCurrentWindow } = await import('@tauri-apps/api/window');
        const fenster = getCurrentWindow();
        const entfernen = await fenster.onCloseRequested(async (event) => {
          event.preventDefault();
          if (listenerAktivRef.current || (vorgangRef.current && !bewusstRef.current)) return;
          listenerAktivRef.current = true;
          if (!vorgangRef.current) vorgangBeginnen(true);
          const bewusst = bewusstRef.current;
          bewusstRef.current = false;
          if (bewusst) bewusstEreignisRef.current = true;
          let geschlossen = false;
          try {
            if (!bewusst && !(await schliessenPruefen(rueckfrageStellen))) return;
            if (!bewusst && !(await entscheideBeiAenderung(rueckfrageStellen))) return;
            await warteAufSpeicherBatchAbschluss();
            await fenster.destroy();
            geschlossen = true;
          } catch (fehler) {
            console.error('Abgesichertes Schließen fehlgeschlagen:', fehler);
            fehlerAnzeigenRef.current('Das Fenster konnte nicht geschlossen werden.');
          } finally {
            listenerAktivRef.current = false;
            vorgangAbschliessen(geschlossen);
          }
        });
        if (abgebrochen) entfernen();
        else {
          unlisten = entfernen;
          setBereit(true);
        }
      } catch (fehler) {
        console.error(
          'Listener für abgesichertes Schließen konnte nicht eingerichtet werden:',
          fehler,
        );
        if (!abgebrochen) {
          const meldung = 'Der Schließschutz konnte nicht eingerichtet werden.';
          setRegistrierungsFehler(meldung);
          fehlerAnzeigenRef.current(meldung);
        }
      }
    })();
    return () => {
      abgebrochen = true;
      unlisten?.();
    };
  }, []);

  // Wie das Fensterkreuz, ohne das Fenster selbst zu schließen.
  useBeendenAnfrage(async (signal, rueckfrageMelden) => {
    if (rueckfrageOffenRef.current) return false;
    const speichernUndSchliessen = laufendesSpeichernRef.current?.();
    if (speichernUndSchliessen) {
      if (!(await speichernUndSchliessen) || signal.aborted) return false;
      return (await vorgangRef.current?.ende) ?? true;
    }
    const vorgang = vorgangRef.current;
    if (vorgang) {
      const geschlossen = await vorgang.ende;
      if (vorgang.selbstSchliessen || signal.aborted) return geschlossen;
    }

    const frage: RueckfrageStellen = (dialog) => rueckfrageStellen(dialog, rueckfrageMelden);
    vorgangBeginnen(false);
    try {
      if (!(await schliessenPruefen(frage, signal)) || signal.aborted) return false;
      // Eine ausdrücklich gewählte Speicherung gilt auch nach abgebrochener
      // Desktop-Beenden-Anfrage. Nur die Antwort zum Beenden verfällt.
      if (!(await entscheideBeiAenderung(frage))) return false;
      if (signal.aborted) return false;
      await warteAufSpeicherBatchAbschluss();
      return true;
    } finally {
      vorgangAbschliessen();
    }
  });

  return {
    bereit,
    schliessvorgangAktiv,
    registrierungsFehler,
    istSchliessvorgangAktiv: () => vorgangRef.current !== null,
    bewusstSchliessen: async (schliessen: () => Promise<boolean>) => {
      if (vorgangRef.current) return false;
      vorgangBeginnen(true);
      bewusstEreignisRef.current = false;
      let wartetAufEreignis = false;
      try {
        if (!(await schliessenPruefen(rueckfrageStellen))) return false;
        bewusstRef.current = true;
        const geschlossen = await schliessen();
        wartetAufEreignis = geschlossen;
        return geschlossen;
      } finally {
        if (!bewusstEreignisRef.current && !wartetAufEreignis) {
          bewusstRef.current = false;
          vorgangAbschliessen();
        }
      }
    },
  };
}
