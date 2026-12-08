// Gemeinsame Eingabe-, Aktions- und Abschlusssteuerung für Verweise.
import { useCallback, useRef, useState } from 'react';
import { useGespeichertenFensterAbschluss } from '@/hooks/markierungen/schliessschutz/useGespeichertenFensterAbschluss';
import { useMarkierungsAusgangsstellePruefung } from '@/components/markierungsformulare/useMarkierungsAusgangsstellePruefung';
import type { GesetzLader } from '@/lib/gesetz-laden/gesetz-laden.index';
import {
  verwerfeMarkierungsUebertragung,
  wiederholeMarkierungsUebertragung,
  type MarkierungsUebertragung,
  type VerweismarkierungAnfrage,
  type VerweistextFehler,
} from '@/lib/markierungen/hilfsfenster-aktionen/hilfsfenster-aktionen.index';
import { useVerweismarkierungSpeicherweg } from './useVerweismarkierungSpeicherweg';
import { importButtonText, type VerweisHinweiseAnzeigen } from './verweisImportMeldungen';

type VerweisEingabekontext = VerweismarkierungAnfrage & {
  openerLabel?: string;
  ausKonfliktfenster?: true;
};

export function useVerweisformular({
  anfrage = null,
  ladeGesetz,
  mitKonfliktfenster,
  speichernMitHistorie,
  hinweiseAnzeigen,
  istSchliessvorgangAktiv,
  schliessen,
}: {
  anfrage?: VerweisEingabekontext | null;
  ladeGesetz: GesetzLader | undefined;
  mitKonfliktfenster: boolean;
  speichernMitHistorie: Parameters<
    typeof useVerweismarkierungSpeicherweg
  >[0]['speichernMitHistorie'];
  hinweiseAnzeigen: (
    ...argumente: [...Parameters<VerweisHinweiseAnzeigen>, openerLabel?: string]
  ) => Promise<void>;
  istSchliessvorgangAktiv: () => boolean;
  schliessen: () => Promise<boolean>;
}) {
  const [kontext, setKontext] = useState<VerweisEingabekontext | null>(anfrage);
  const [verweistext, setVerweistext] = useState(anfrage?.bearbeiten?.verweistext ?? '');
  const [textbezug, setTextbezug] = useState(
    anfrage?.bearbeiten ? !!anfrage.bearbeiten.textbezug : true,
  );
  const [laeuft, setLaeuft] = useState(false);
  const [fehler, setFehler] = useState<VerweistextFehler[]>([]);
  const [aktualisierungsHinweis, setAktualisierungsHinweis] = useState<string | null>(null);
  const [laufendeImportziele, setLaufendeImportziele] = useState<VerweistextFehler[]>([]);
  const [importFehlgeschlagen, setImportFehlgeschlagen] = useState(false);
  const [gespeicherterStand, setGespeicherterStand] = useState<{
    text: string;
    textbezug: boolean;
  } | null>(null);
  const abschlussSteuerung = useGespeichertenFensterAbschluss<MarkierungsUebertragung>(
    wiederholeMarkierungsUebertragung,
    verwerfeMarkierungsUebertragung,
    setLaeuft,
    () => setFehler([]),
  );
  const verweistextRef = useRef<HTMLTextAreaElement>(null);
  const formularHinweiseAnzeigen: VerweisHinweiseAnzeigen = useCallback(
    (...argumente) => hinweiseAnzeigen(...argumente, kontext?.openerLabel),
    [hinweiseAnzeigen, kontext?.openerLabel],
  );
  const { speichern, importVersuchen, importZuruecksetzen } = useVerweismarkierungSpeicherweg({
    ladeGesetz,
    kontext,
    verweistext,
    textbezug,
    fehler,
    setFehler,
    setLaufendeImportziele,
    setImportFehlgeschlagen,
    setAktualisierungsHinweis,
    setGespeicherterStand,
    abschlussSteuerung,
    istSchliessvorgangAktiv,
    schliesseBewusst: schliessen,
    speichernMitHistorie,
    hinweiseAnzeigen: formularHinweiseAnzeigen,
  });

  const hinweiseZurAusgangsstelle = useCallback(
    (meldungen: Parameters<VerweisHinweiseAnzeigen>[0]) =>
      hinweiseAnzeigen(meldungen, 'Eine Quelldatei wurde geändert.', false, kontext?.openerLabel),
    [hinweiseAnzeigen, kontext?.openerLabel],
  );
  const ausgangsPruefung = useMarkierungsAusgangsstellePruefung(
    kontext,
    ladeGesetz,
    mitKonfliktfenster,
    hinweiseZurAusgangsstelle,
  );

  function fehlerZuruecksetzen() {
    setFehler([]);
    importZuruecksetzen();
  }

  const importGesperrt =
    importFehlgeschlagen && !fehler.some((f) => f.art === 'gesetz' && f.gesetz);

  // Enter löst dieselbe Hauptaktion aus wie der sichtbare Bedienknopf.
  function enterTaste() {
    if (istSchliessvorgangAktiv() || abschlussSteuerung.beschaeftigtRef.current) return;
    if (abschlussSteuerung.abschlussRef.current !== 'bearbeiten') {
      if (abschlussSteuerung.abschlussRef.current === 'offen')
        void abschlussSteuerung.erneutVersuchen(schliessen);
      else void speichern(false);
      return;
    }
    if (importButtonText(fehler)) {
      if (!importGesperrt) void importVersuchen();
    } else {
      void speichern(false);
    }
  }

  function formularinhalt(schliessvorgangAktiv: boolean) {
    return {
      verweistext,
      textbezug: ausgangsPruefung.bezugErhalten ? !!kontext?.bearbeiten?.textbezug : textbezug,
      ausgangsPruefung,
      laeuft,
      schliessvorgangAktiv,
      gespeichert: abschlussSteuerung.abschluss !== 'bearbeiten',
      uebertragungOffen: abschlussSteuerung.abschluss === 'offen',
      onWiederholen: () => abschlussSteuerung.erneutVersuchen(schliessen),
      onTrotzdemSchliessen: () => abschlussSteuerung.trotzdemSchliessen(schliessen),
      fehler:
        abschlussSteuerung.abschluss === 'bearbeiten' && ausgangsPruefung.aktionsFehler
          ? [...fehler, { art: 'sonst' as const, text: ausgangsPruefung.aktionsFehler }]
          : fehler,
      importFehlgeschlagen: importGesperrt,
      laufendeImportziele,
      verweistextRef,
      onVerweistextChange: (wert: string) => {
        if (eingabeGesperrt()) return;
        fehlerZuruecksetzen();
        setVerweistext(wert);
      },
      onTextbezugChange: (wert: boolean) => {
        if (!eingabeGesperrt()) setTextbezug(wert);
      },
      onAbbrechen: schliessen,
      onTrotzdemSpeichern: () => speichern(true),
      onImportVersuchen: importVersuchen,
      onFertig: () => speichern(false),
      onEnter: enterTaste,
      aktualisierungsHinweis,
    };
  }

  function eingabeGesperrt() {
    return (
      abschlussSteuerung.beschaeftigtRef.current ||
      abschlussSteuerung.abschlussRef.current !== 'bearbeiten' ||
      istSchliessvorgangAktiv()
    );
  }

  function kontextEinsetzen(neu: VerweisEingabekontext | null) {
    if (!abschlussSteuerung.montiertRef.current) return;
    setKontext(neu);
    if (!neu?.bearbeiten) return;
    setVerweistext(neu.bearbeiten.verweistext);
    setTextbezug(!!neu.bearbeiten.textbezug);
  }

  const originalText = kontext?.bearbeiten?.verweistext ?? '';
  const urspruenglicherTextbezug = kontext?.bearbeiten
    ? !!kontext.bearbeiten.textbezug
    : !!kontext?.auswahl;
  const istGeaendert = gespeicherterStand
    ? verweistext !== gespeicherterStand.text || textbezug !== gespeicherterStand.textbezug
    : verweistext.trim() !== originalText.trim() ||
      (!!(kontext?.auswahl || kontext?.bearbeiten?.textbezug) &&
        textbezug !== urspruenglicherTextbezug);

  return {
    kontext,
    kontextEinsetzen,
    istGeaendert,
    abschlussSteuerung,
    ausgangsPruefung,
    formularinhalt,
    enterTaste,
    speichern,
    fehlerAnzeigen: (text: string) => setFehler([{ art: 'sonst', text }]),
  };
}
