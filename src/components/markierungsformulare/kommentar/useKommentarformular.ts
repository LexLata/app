// Gemeinsame Eingabe, Ausgangsstellenprüfung und Speicherabschluss für Kommentare.
import { useCallback, useRef, useState } from 'react';
import {
  erzeugeAktionsMeldungsSammlung,
  type AktionsMeldung,
} from '@/lib/domain/app/aktionsMeldung';
import { sicherungsHinweis } from '@/lib/domain/app/meldungsgruppen';
import { sammleMarkierungsFensterFolgebefunde } from '@/components/markierungsformulare/markierungsFolgelauf';
import { istDateiSperreWartefrist } from '@/lib/persistenz/kern/kern.index';
import type {
  KommentarAnfrage,
  MarkierungsUebertragung,
  SpeichernErgebnisKommentar,
} from '@/lib/markierungen/hilfsfenster-aktionen/hilfsfenster-aktionen.index';
import {
  wiederholeMarkierungsUebertragung,
  verwerfeMarkierungsUebertragung,
} from '@/lib/markierungen/hilfsfenster-aktionen/hilfsfenster-aktionen.index';

import type { GesetzLader } from '@/lib/gesetz-laden/gesetz-laden.index';
import { useGespeichertenFensterAbschluss } from '@/hooks/markierungen/schliessschutz/useGespeichertenFensterAbschluss';
import { useMarkierungsAusgangsstellePruefung } from '@/components/markierungsformulare/useMarkierungsAusgangsstellePruefung';

export type KommentarAbschlussStand = false | 'gespeichert' | 'unveraendert';

interface KommentarformularOptionen {
  kontext: (KommentarAnfrage & { openerLabel?: string }) | null;
  ladeGesetz: GesetzLader | undefined;
  mitKonfliktfenster: boolean;
  speichernMitHistorie: (
    kontext: KommentarAnfrage,
    ladeGesetz: GesetzLader,
    text: string,
    textbezug: boolean,
    signal: AbortSignal,
    meldungEmpfangen: ReturnType<typeof erzeugeAktionsMeldungsSammlung>['meldungEmpfangen'],
  ) => Promise<SpeichernErgebnisKommentar>;
  hinweiseAnzeigen: (
    meldungen: AktionsMeldung[],
    oeffner: string,
    abschluss?: KommentarAbschlussStand,
  ) => Promise<void>;
}

export function useKommentarformular({
  kontext,
  ladeGesetz,
  mitKonfliktfenster,
  speichernMitHistorie,
  hinweiseAnzeigen,
}: KommentarformularOptionen) {
  const [textEntwurf, setKommentarText] = useState<string>();
  const [textbezugEntwurf, setTextbezug] = useState<boolean>();
  const starttext = kontext?.bearbeiten?.kommentarText ?? '';
  const startTextbezug = Boolean(
    kontext?.bearbeiten ? kontext.bearbeiten.textbezug : kontext?.auswahl,
  );
  const kommentarText = textEntwurf ?? starttext;
  const textbezug = textbezugEntwurf ?? startTextbezug;
  const [laeuft, setLaeuft] = useState(false);
  const [fehler, setFehler] = useState<string | null>(null);
  const [gespeicherterStand, setGespeicherterStand] = useState<{
    text: string;
    textbezug: boolean;
  } | null>(null);
  const abschlussSteuerung = useGespeichertenFensterAbschluss<MarkierungsUebertragung>(
    wiederholeMarkierungsUebertragung,
    verwerfeMarkierungsUebertragung,
    setLaeuft,
    () => setFehler(null),
  );
  const kommentarTextRef = useRef<HTMLTextAreaElement>(null);
  const oeffner = kontext?.openerLabel ?? '';
  const hinweiseZurAusgangsstelle = useCallback(
    (meldungen: AktionsMeldung[]) => hinweiseAnzeigen(meldungen, oeffner),
    [hinweiseAnzeigen, oeffner],
  );
  const ausgangsPruefung = useMarkierungsAusgangsstellePruefung(
    kontext,
    ladeGesetz,
    mitKonfliktfenster,
    hinweiseZurAusgangsstelle,
  );
  const istGeaendert = gespeicherterStand
    ? kommentarText !== gespeicherterStand.text || textbezug !== gespeicherterStand.textbezug
    : kommentarText.trim() !== starttext.trim() || textbezug !== startTextbezug;

  function speicherErgebnisVerarbeiten(ergebnis: SpeichernErgebnisKommentar): boolean {
    if (!abschlussSteuerung.montiertRef.current) {
      if (ergebnis.art === 'erfolg' || ergebnis.art === 'uebertragungOffen')
        abschlussSteuerung.uebernehmeSpeicherAbschluss(ergebnis);
      return false;
    }
    if (ergebnis.art === 'fehler') {
      return false;
    }
    if (ergebnis.art === 'keineAktion') return false;
    setGespeicherterStand({ text: kommentarText, textbezug });
    return abschlussSteuerung.uebernehmeSpeicherAbschluss(ergebnis);
  }

  async function verarbeiteSpeicherMeldungen(
    meldungen: AktionsMeldung[],
    kommentarAbschluss: KommentarAbschlussStand,
    fehlertext?: string,
  ) {
    if (!kontext) return;
    if (!kommentarAbschluss && abschlussSteuerung.montiertRef.current) {
      const lokal = meldungen.filter(
        (meldung) => meldung.art === 'fehler' || meldung.aenderungsstand === 'keine',
      );
      const texte = [
        fehlertext,
        ...lokal.map((meldung) => meldung.text),
        sicherungsHinweis(lokal),
      ].filter(Boolean);
      if (texte.length) setFehler([...new Set(texte)].join('\n'));
    }
    // Speichererfolg kommt ausschließlich aus der Aktionsrückgabe. Eine
    // Quelländerung kann auch nur eine Sicherung vor einem späteren Fehler sein.
    const hinweise = kommentarAbschluss
      ? meldungen
      : meldungen.filter(
          (meldung) => meldung.art === 'hinweis' && meldung.aenderungsstand !== 'keine',
        );
    await hinweiseAnzeigen(hinweise, kontext.openerLabel ?? '', kommentarAbschluss);
  }

  async function fuehreSpeicherungAus(signal: AbortSignal): Promise<boolean> {
    if (!kontext || !ladeGesetz) return false;
    const sammlung = erzeugeAktionsMeldungsSammlung();
    async function verarbeiteNachFolgelauf(
      kommentarAbschluss: KommentarAbschlussStand,
      fehlertext?: string,
    ) {
      const meldungen = await sammleMarkierungsFensterFolgebefunde(
        sammlung,
        kommentarAbschluss === 'gespeichert',
        !!kontext?.openerLabel,
      );
      await verarbeiteSpeicherMeldungen(meldungen, kommentarAbschluss, fehlertext);
    }
    let ergebnis: SpeichernErgebnisKommentar;
    try {
      ergebnis = await speichernMitHistorie(
        kontext,
        ladeGesetz,
        kommentarText,
        textbezug,
        signal,
        sammlung.meldungEmpfangen,
      );
    } catch (ausnahme) {
      console.error('Kommentar konnte nicht gespeichert werden:', ausnahme);
      await verarbeiteNachFolgelauf(
        false,
        istDateiSperreWartefrist(ausnahme)
          ? 'Die Datei wird noch bearbeitet. Bitte erneut versuchen.'
          : 'Der Kommentar konnte nicht gespeichert werden.',
      );
      return false;
    }
    const schliessenErlaubt = speicherErgebnisVerarbeiten(ergebnis);
    const kommentarAbschluss =
      ergebnis.art === 'erfolg' && 'unveraendert' in ergebnis
        ? 'unveraendert'
        : ergebnis.art === 'erfolg' || ergebnis.art === 'uebertragungOffen'
          ? 'gespeichert'
          : false;
    await verarbeiteNachFolgelauf(
      kommentarAbschluss,
      ergebnis.art === 'fehler' ? ergebnis.text : undefined,
    );
    return schliessenErlaubt;
  }

  function speichern(
    ausSchliessdialog: boolean,
    schliessen: () => Promise<boolean>,
    schliessvorgangAktiv: boolean,
  ): Promise<boolean> | boolean {
    if (!kontext) return false;
    const freigabe = abschlussSteuerung.pruefeSpeicherStart(
      schliessvorgangAktiv,
      ausSchliessdialog,
      schliessen,
    );
    if (freigabe !== null) return freigabe;
    if (!kommentarText.trim()) {
      setFehler('Bitte einen Kommentar eingeben.');
      return false;
    }
    return abschlussSteuerung.fuehreSpeichervorgangAus(
      fuehreSpeicherungAus,
      ausSchliessdialog,
      schliessen,
    );
  }

  function formularinhalt(istSchliessvorgangAktiv: () => boolean, schliessvorgangAktiv: boolean) {
    const eingabeMoeglich = () =>
      !abschlussSteuerung.beschaeftigtRef.current &&
      abschlussSteuerung.abschlussRef.current === 'bearbeiten' &&
      !istSchliessvorgangAktiv();
    return {
      kommentarText,
      textbezug: ausgangsPruefung.bezugErhalten ? !!kontext?.bearbeiten?.textbezug : textbezug,
      ausgangsPruefung,
      laeuft: laeuft || schliessvorgangAktiv,
      fehler:
        [
          fehler,
          abschlussSteuerung.abschluss === 'bearbeiten' ? ausgangsPruefung.aktionsFehler : null,
        ]
          .filter(Boolean)
          .join('\n') || null,
      gespeichert: abschlussSteuerung.abschluss !== 'bearbeiten',
      uebertragungOffen: abschlussSteuerung.abschluss === 'offen',
      kommentarTextRef,
      onKommentarTextChange: (wert: string) => {
        if (!eingabeMoeglich()) return;
        setKommentarText(wert);
        if (fehler) setFehler(null);
      },
      onTextbezugChange: (wert: boolean) => {
        if (eingabeMoeglich()) setTextbezug(wert);
      },
    };
  }

  return {
    abschlussSteuerung,
    ausgangsPruefung,
    istGeaendert,
    setFehler,
    speichern,
    formularinhalt,
  };
}
