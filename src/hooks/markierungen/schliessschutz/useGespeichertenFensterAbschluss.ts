// useGespeichertenFensterAbschluss.ts
// Abschluss bereits gespeicherter Hilfsfensterinhalte, deren Übernahme für Rückgängig offen ist:
// erneut versuchen, bewusst verwerfen oder abbrechen. Plattformneutral; Desktop und Mobile nutzen ihn.

import { nativeMeldung } from '@/lib/plattform/tauriHelpers';
import { useEffect, useRef, useState } from 'react';
import type { RueckfrageStellen } from './schliessentscheidung/schliessentscheidung.index';

export const offenerSpeicherAbschlussHinweis =
  'Die Änderung wurde gespeichert. Die Übernahme für Rückgängig konnte nicht bestätigt werden.';

/** Gemeinsame bewusste Entscheidung für bereits gespeicherte Hilfsfensterinhalte. */
async function frageNachOffenemSpeicherAbschluss(): Promise<
  'wiederholen' | 'verwerfen' | 'abbrechen'
> {
  const auswahl = await nativeMeldung(offenerSpeicherAbschlussHinweis, {
    title: 'Übernahme für Rückgängig',
    kind: 'warning',
    buttons: { yes: 'Erneut versuchen', no: 'Trotzdem schließen', cancel: 'Abbrechen' },
  });
  if (auswahl === 'Erneut versuchen' || auswahl === 'Yes') return 'wiederholen';
  if (auswahl === 'Trotzdem schließen' || auswahl === 'No') return 'verwerfen';
  return 'abbrechen';
}

/** Flüchtiger Abschluss gespeicherter Inhalte; die Auftragsdaten gehören dem Aufrufer. */
export function useGespeichertenFensterAbschluss<Auftrag>(
  wiederhole: (auftrag: Auftrag) => Promise<'bestaetigt' | 'offen'>,
  verwerfe: (auftrag: Auftrag) => void,
  setLaeuft: (wert: boolean) => void,
  fehlerZuruecksetzen: () => void,
) {
  const [abschluss, setAbschluss] = useState<'bearbeiten' | 'offen' | 'fertig'>('bearbeiten');
  const abschlussRef = useRef<'bearbeiten' | 'offen' | 'fertig'>('bearbeiten');
  const uebertragungRef = useRef<Auftrag | null>(null);
  const beschaeftigtRef = useRef(false);
  const speichernUndSchliessenRef = useRef<Promise<boolean> | null>(null);
  const montiertRef = useRef(true);
  const speicherAbbruchRef = useRef<AbortController | null>(null);
  useEffect(() => {
    montiertRef.current = true;
    return () => {
      montiertRef.current = false;
      speicherAbbruchRef.current?.abort();
      if (uebertragungRef.current) verwerfe(uebertragungRef.current);
    };
  }, [verwerfe]);
  function merkeAbschluss(wert: 'offen' | 'fertig') {
    abschlussRef.current = wert;
    setAbschluss(wert);
  }
  function verwerfen() {
    if (uebertragungRef.current) {
      verwerfe(uebertragungRef.current);
      uebertragungRef.current = null;
    }
    merkeAbschluss('fertig');
  }
  async function wiederholen(): Promise<boolean> {
    if (!montiertRef.current || beschaeftigtRef.current) return false;
    if (abschlussRef.current === 'fertig') return true;
    if (!uebertragungRef.current) return false;
    beschaeftigtRef.current = true;
    setLaeuft(true);
    fehlerZuruecksetzen();
    try {
      const ergebnis = await wiederhole(uebertragungRef.current);
      if (!montiertRef.current || ergebnis !== 'bestaetigt') return false;
      merkeAbschluss('fertig');
      return true;
    } catch (ausnahme) {
      console.error('Übertragung konnte nicht wiederholt werden:', ausnahme);
      return false;
    } finally {
      beschaeftigtRef.current = false;
      if (montiertRef.current) setLaeuft(false);
    }
  }
  async function vorSchliessen(frage: RueckfrageStellen, signal?: AbortSignal): Promise<boolean> {
    if (!montiertRef.current || beschaeftigtRef.current) return false;
    if (abschlussRef.current !== 'offen') return true;
    const auswahl = await frage(frageNachOffenemSpeicherAbschluss);
    if (!montiertRef.current) return false;
    if (auswahl === 'wiederholen') return wiederholen();
    if (auswahl === 'verwerfen' && !signal?.aborted) {
      verwerfen();
      return true;
    }
    return false;
  }
  function pruefeSpeicherStart(
    schliessenAktiv: boolean,
    ausSchliessdialog: boolean,
    schliessen: () => Promise<boolean>,
  ): boolean | Promise<boolean> | null {
    if (!montiertRef.current || beschaeftigtRef.current || (schliessenAktiv && !ausSchliessdialog))
      return false;
    if (abschlussRef.current === 'offen') return false;
    if (abschlussRef.current === 'fertig') return ausSchliessdialog ? true : schliessen();
    return null;
  }
  function fuehreSpeichervorgangAus(
    vorgang: (signal: AbortSignal) => Promise<boolean>,
    ausSchliessdialog: boolean,
    schliessen: () => Promise<boolean>,
  ): Promise<boolean> {
    async function ausfuehren() {
      beschaeftigtRef.current = true;
      setLaeuft(true);
      fehlerZuruecksetzen();
      const controller = new AbortController();
      speicherAbbruchRef.current = controller;
      let erlaubt: boolean;
      try {
        erlaubt = await vorgang(controller.signal);
      } finally {
        if (speicherAbbruchRef.current === controller) speicherAbbruchRef.current = null;
        beschaeftigtRef.current = false;
        if (montiertRef.current) setLaeuft(false);
      }
      if (!erlaubt || !montiertRef.current) return false;
      return ausSchliessdialog ? true : schliessen();
    }

    const ergebnis = ausfuehren();
    if (!ausSchliessdialog) {
      speichernUndSchliessenRef.current = ergebnis;
      const aufraeumen = () => {
        if (speichernUndSchliessenRef.current === ergebnis)
          speichernUndSchliessenRef.current = null;
      };
      void ergebnis.then(aufraeumen, aufraeumen);
    }
    return ergebnis;
  }

  async function erneutVersuchen(schliessen: () => Promise<boolean>) {
    if (await wiederholen()) await schliessen();
  }
  async function trotzdemSchliessen(schliessen: () => Promise<boolean>) {
    if (beschaeftigtRef.current || !montiertRef.current) return;
    verwerfen();
    await schliessen();
  }
  function uebernehmeSpeicherAbschluss(
    ergebnis: { art: 'erfolg' } | { art: 'uebertragungOffen'; uebertragung: Auftrag },
  ): boolean {
    if (!montiertRef.current) {
      if (ergebnis.art === 'uebertragungOffen') verwerfe(ergebnis.uebertragung);
      return false;
    }
    if (ergebnis.art === 'uebertragungOffen') {
      uebertragungRef.current = ergebnis.uebertragung;
      merkeAbschluss('offen');
      return false;
    }
    merkeAbschluss('fertig');
    return true;
  }
  return {
    pruefeSpeicherStart,
    fuehreSpeichervorgangAus,
    erneutVersuchen,
    trotzdemSchliessen,
    uebernehmeSpeicherAbschluss,
    abschluss,
    abschlussRef,
    beschaeftigtRef,
    montiertRef,
    vorSchliessen,
    laufendesSpeichernVorSchliessen: () => speichernUndSchliessenRef.current,
  };
}
