// Verarbeitet Speichern und Import im Verweisfenster; besitzt keine eigenen Effekte.
import type { GesetzLader } from '@/lib/gesetz-laden/gesetz-laden.index';
import { useGespeichertenFensterAbschluss } from '@/hooks/markierungen/schliessschutz/useGespeichertenFensterAbschluss';
import {
  erzeugeAktionsMeldungsSammlung,
  type AktionsMeldung,
  type AktionsMeldungEmpfaenger,
} from '@/lib/domain/app/aktionsMeldung';
import { gesetzesreferenzSchluessel } from '@/lib/domain/gesetz/gesetzesreferenz';
import type { Gesetzesreferenz } from '@/lib/domain/gesetz/gesetzTypes';
import type {
  MarkierungsUebertragung,
  SpeichernErgebnisVerweismarkierung,
  VerweismarkierungAnfrage,
  VerweistextFehler,
} from '@/lib/markierungen/hilfsfenster-aktionen/hilfsfenster-aktionen.index';
import { versucheFehlendeGesetzeImportieren } from '@/lib/markierungen/hilfsfenster-aktionen/hilfsfenster-aktionen.index';
import { istDateiSperreWartefrist } from '@/lib/persistenz/kern/kern.index';
import { useRef } from 'react';
import {
  sammleMarkierungsFensterFolgebefunde,
  warteAufMarkierungsFensterFolgebefunde,
} from '@/components/markierungsformulare/markierungsFolgelauf';

import {
  bereiteSpeicherMeldungenAuf,
  verarbeiteImportMeldungen,
  type VerweisHinweiseAnzeigen,
} from './verweisImportMeldungen';

import type { Dispatch, SetStateAction } from 'react';

type SpeicherwegOptionen = {
  ladeGesetz: GesetzLader | undefined;
  kontext: (VerweismarkierungAnfrage & { openerLabel?: string; ausKonfliktfenster?: true }) | null;
  speichernMitHistorie: (
    kontext: VerweismarkierungAnfrage,
    lader: GesetzLader,
    text: string,
    textbezug: boolean,
    ohneElementstand: boolean,
    fehlgeschlageneImports: ReadonlyMap<string, string | undefined>,
    gewaehlt: Map<string, Gesetzesreferenz>,
    signal: AbortSignal,
    meldungEmpfangen: AktionsMeldungEmpfaenger,
  ) => Promise<SpeichernErgebnisVerweismarkierung>;
  hinweiseAnzeigen: VerweisHinweiseAnzeigen;
  verweistext: string;
  textbezug: boolean;
  fehler: VerweistextFehler[];
  setFehler: Dispatch<SetStateAction<VerweistextFehler[]>>;
  setLaufendeImportziele: Dispatch<SetStateAction<VerweistextFehler[]>>;
  setImportFehlgeschlagen: Dispatch<SetStateAction<boolean>>;
  setAktualisierungsHinweis: Dispatch<SetStateAction<string | null>>;
  setGespeicherterStand: Dispatch<SetStateAction<{ text: string; textbezug: boolean } | null>>;
  abschlussSteuerung: ReturnType<typeof useGespeichertenFensterAbschluss<MarkierungsUebertragung>>;
  istSchliessvorgangAktiv: () => boolean;
  schliesseBewusst: () => Promise<boolean>;
};

type VerweisAbschlussStand = false | 'gespeichert' | 'unveraendert';

type ImportMeldungsBefunde = Awaited<ReturnType<typeof verarbeiteImportMeldungen>>;

function verweisAbschlussStand(
  ergebnis: SpeichernErgebnisVerweismarkierung,
): VerweisAbschlussStand {
  if (ergebnis.art === 'uebertragungOffen') return 'gespeichert';
  if (ergebnis.art !== 'erfolg') return false;
  return 'unveraendert' in ergebnis ? 'unveraendert' : 'gespeichert';
}

export function useVerweismarkierungSpeicherweg({
  ladeGesetz,
  kontext,
  speichernMitHistorie,
  hinweiseAnzeigen,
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
  schliesseBewusst,
}: SpeicherwegOptionen) {
  // Bindet automatisch gewählte Ziele bis der Verweistext geändert wird.
  const gewaehltRef = useRef(new Map<string, Gesetzesreferenz>());
  const fehlgeschlageneImportsRef = useRef<Map<string, string | undefined>>(new Map());

  function speicherErgebnisVerarbeiten(ergebnis: SpeichernErgebnisVerweismarkierung): boolean {
    if (!abschlussSteuerung.montiertRef.current) {
      if (ergebnis.art === 'erfolg' || ergebnis.art === 'uebertragungOffen')
        abschlussSteuerung.uebernehmeSpeicherAbschluss(ergebnis);
      return false;
    }
    if (ergebnis.art === 'fehler') {
      setFehler(ergebnis.fehler);
      return false;
    }
    if (ergebnis.art === 'keineAktion') return false;
    setGespeicherterStand({ text: verweistext, textbezug });
    return abschlussSteuerung.uebernehmeSpeicherAbschluss(ergebnis);
  }

  async function verarbeiteSpeicherMeldungen(
    meldungen: AktionsMeldung[],
    verweisAbschluss: VerweisAbschlussStand,
    verweistextFehler: VerweistextFehler[] = [],
    importBefunde?: ImportMeldungsBefunde,
  ) {
    if (!kontext) return;
    const aufbereitung = importBefunde
      ? importBefunde.fuerSpeicherabschluss(meldungen, !!verweisAbschluss, verweistextFehler)
      : bereiteSpeicherMeldungenAuf(meldungen, !!verweisAbschluss, verweistextFehler);
    if (abschlussSteuerung.montiertRef.current && aufbereitung.lokal.length)
      setFehler(aufbereitung.lokal);
    await hinweiseAnzeigen(
      aufbereitung.hinweise,
      verweisAbschluss === 'unveraendert'
        ? 'Der Verweis ist unverändert.'
        : verweisAbschluss
          ? 'Der Verweis wurde gespeichert.'
          : 'Eine Quelldatei wurde geändert.',
      !!verweisAbschluss,
    );
  }

  async function fuehreSpeicherungAus(
    signal: AbortSignal,
    ohneElementstand: boolean,
    manuelleBefunde?: VerweistextFehler[],
  ): Promise<boolean> {
    if (!kontext || !ladeGesetz) return false;
    const sammlung = erzeugeAktionsMeldungsSammlung();
    let importBefunde: ImportMeldungsBefunde | undefined;
    async function verarbeiteNachFolgelauf(
      verweisAbschluss: VerweisAbschlussStand,
      verweistextFehler: VerweistextFehler[] = [],
    ) {
      const meldungen = await sammleMarkierungsFensterFolgebefunde(
        sammlung,
        verweisAbschluss === 'gespeichert',
        !!kontext?.openerLabel,
        importBefunde?.verbleibendeMeldungen,
      );
      await verarbeiteSpeicherMeldungen(
        meldungen,
        verweisAbschluss,
        verweistextFehler,
        importBefunde,
      );
    }
    const speicherpruefung = () =>
      speichernMitHistorie(
        kontext,
        ladeGesetz,
        verweistext,
        textbezug,
        ohneElementstand,
        fehlgeschlageneImportsRef.current,
        gewaehltRef.current,
        signal,
        sammlung.meldungEmpfangen,
      );
    let ergebnis: SpeichernErgebnisVerweismarkierung;
    try {
      ergebnis = manuelleBefunde
        ? { art: 'fehler', fehler: manuelleBefunde.filter((f) => !('importmeldung' in f)) }
        : await speicherpruefung();
      if (!ohneElementstand && !signal.aborted && ergebnis.art === 'fehler') {
        const versuch = await fuehreImportAus(ergebnis.fehler, ladeGesetz, !!manuelleBefunde);
        if (versuch) {
          importBefunde = versuch.meldungen;
          ergebnis =
            versuch.verfuegbar && !signal.aborted
              ? await speicherpruefung()
              : { art: 'fehler', fehler: versuch.fehler };
        }
      }
    } catch (ausnahme) {
      console.error('Verweis konnte nicht gespeichert werden:', ausnahme);
      await verarbeiteNachFolgelauf(false, [
        {
          art: 'sonst',
          text: istDateiSperreWartefrist(ausnahme)
            ? 'Die Datei wird noch bearbeitet. Bitte erneut versuchen.'
            : 'Der Verweis konnte nicht gespeichert werden.',
        },
      ]);
      return false;
    }
    const schliessenErlaubt = speicherErgebnisVerarbeiten(ergebnis);
    await verarbeiteNachFolgelauf(
      verweisAbschlussStand(ergebnis),
      ergebnis.art === 'fehler' ? ergebnis.fehler : [],
    );
    return schliessenErlaubt;
  }

  async function speichern(
    ohneElementstand: boolean,
    ausSchliessdialog = false,
    manuelleBefunde?: VerweistextFehler[],
  ): Promise<boolean> {
    if (!kontext) return false;
    const freigabe = abschlussSteuerung.pruefeSpeicherStart(
      istSchliessvorgangAktiv(),
      ausSchliessdialog,
      schliesseBewusst,
    );
    if (freigabe !== null) return freigabe;
    if (!verweistext.trim()) {
      setFehler([{ art: 'sonst', text: 'Bitte einen Verweis eingeben.' }]);
      return false;
    }
    setImportFehlgeschlagen(false);
    return abschlussSteuerung.fuehreSpeichervorgangAus(
      (signal) => fuehreSpeicherungAus(signal, ohneElementstand, manuelleBefunde),
      ausSchliessdialog,
      schliesseBewusst,
    );
  }

  async function fuehreImportAus(
    fachlicheBefunde: VerweistextFehler[],
    lader: GesetzLader,
    manuell: boolean,
  ) {
    const ziele = new Map<string, VerweistextFehler & { gesetz: Gesetzesreferenz }>();
    for (const ziel of fachlicheBefunde) {
      if (!ziel.gesetz || (ziel.art !== 'gesetz' && !(manuell && ziel.art === 'norm'))) continue;
      const schluessel = gesetzesreferenzSchluessel(ziel.gesetz);
      if (!ziele.has(schluessel) || ziel.art === 'norm')
        ziele.set(schluessel, { ...ziel, gesetz: ziel.gesetz });
    }
    if (!ziele.size) return;
    const arbeit = [...ziele.values()];
    setLaufendeImportziele(arbeit);
    setAktualisierungsHinweis(null);
    const sammlung = erzeugeAktionsMeldungsSammlung();
    try {
      const ergebnis = await versucheFehlendeGesetzeImportieren(
        arbeit.map((ziel) => ziel.gesetz),
        lader,
        sammlung.meldungEmpfangen,
        arbeit.filter((ziel) => ziel.art === 'norm').map((ziel) => ziel.gesetz),
      );
      const { fristMeldung } = await warteAufMarkierungsFensterFolgebefunde(
        sammlung,
        !!kontext?.openerLabel,
      );
      const meldungen = await verarbeiteImportMeldungen(
        ergebnis,
        fachlicheBefunde,
        hinweiseAnzeigen,
        fristMeldung,
      );
      for (const schluessel of ziele.keys()) fehlgeschlageneImportsRef.current.delete(schluessel);
      for (const f of ergebnis.neuFehlgeschlagen)
        fehlgeschlageneImportsRef.current.set(gesetzesreferenzSchluessel(f.gesetz), f.fehler);
      if (abschlussSteuerung.montiertRef.current) {
        setAktualisierungsHinweis(ergebnis.aktualisierungsHinweis);
        setImportFehlgeschlagen(!ergebnis.mindestensEinErfolg);
      }
      return {
        verfuegbar: ergebnis.mindestensEinErfolg,
        meldungen,
        fehler: fachlicheBefunde.map((f) => {
          if (f.art !== 'gesetz' || !f.gesetz) return f;
          const schluessel = gesetzesreferenzSchluessel(f.gesetz);
          if (!fehlgeschlageneImportsRef.current.has(schluessel)) return f;
          return {
            ...f,
            text:
              fehlgeschlageneImportsRef.current.get(schluessel) ??
              `${f.gesetz.kurztitel} konnte nicht importiert werden.`,
          };
        }),
      };
    } catch (ausnahme) {
      console.error('Import/Aktualisierung fehlgeschlagen:', ausnahme);
      const meldungen = await sammleMarkierungsFensterFolgebefunde(
        sammlung,
        false,
        !!kontext?.openerLabel,
      );
      const importfehler = {
        art: 'sonst' as const,
        text: 'Der Import konnte nicht durchgeführt werden.',
        importmeldung: true,
      };
      const aufbereitung = bereiteSpeicherMeldungenAuf(
        meldungen,
        false,
        [...fachlicheBefunde, importfehler],
        meldungen,
      );
      await hinweiseAnzeigen(aufbereitung.hinweise, 'Eine Quelldatei wurde geändert.', false);
      return { verfuegbar: false, fehler: aufbereitung.lokal };
    } finally {
      if (abschlussSteuerung.montiertRef.current) setLaufendeImportziele([]);
    }
  }

  function importVersuchen() {
    return speichern(false, false, fehler);
  }

  function importZuruecksetzen() {
    setImportFehlgeschlagen(false);
    fehlgeschlageneImportsRef.current = new Map();
    gewaehltRef.current.clear();
  }
  return {
    speichern,
    importVersuchen,
    importZuruecksetzen,
  };
}
