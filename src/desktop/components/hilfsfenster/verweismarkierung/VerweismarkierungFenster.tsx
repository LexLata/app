// Native Desktop-Hülle des gemeinsamen Verweisformulars.
import { useCallback, useEffect, useRef } from 'react';
import { useGeladeneGesetze } from '@/hooks/gesetz-laden/useGeladeneGesetze';
import { UiGroesseProvider } from '@/hooks/einstellungen/UiGroesseProvider';
import { useAppAkzentfarbe } from '@/hooks/einstellungen/useAppAkzentfarbe';
import { useFensterEnterTaste } from '@/desktop/hooks/fenster/useFensterEnterTaste';
import { useFensterSchliessenAbsichern } from '@/desktop/hooks/markierungen/schliessschutz/useFensterSchliessenAbsichern';
import { useFensterSichtbarMachen } from '@/desktop/hooks/fenster/useFensterSichtbarMachen';
import { useSchliessenAnfrageSchliesstFenster } from '@/desktop/hooks/fenster/useSchliessenAnfrageSchliesstFenster';
import { speichereVerweismarkierung } from '@/lib/markierungen/hilfsfenster-aktionen/hilfsfenster-aktionen.index';
import { verweismarkierungKontextAbholen } from '@/desktop/lib/plattform/fensterUebergabe';
import type { AktionsMeldung } from '@/lib/domain/app/aktionsMeldung';
import { FensterLadeAnzeige } from '@/desktop/components/hilfsfenster/gemeinsam/FensterLadeAnzeige';
import {
  uebergebeMarkierungsFensterHinweise,
  useVerweisformular,
} from '@/components/markierungsformulare/markierungsformulare.index';
import VerweismarkierungFormular from './VerweismarkierungFormular';

export default function VerweismarkierungFenster() {
  const bestand = useGeladeneGesetze({ fenstertyp: 'hilfsfenster' });
  const inhaltRef = useRef<HTMLDivElement>(null);
  const kontextAbgeholtRef = useRef(false);

  const hinweiseAnzeigen = useCallback(
    (
      meldungen: AktionsMeldung[],
      ersterSatz: string,
      abgeschlossen: boolean,
      openerLabel?: string,
    ) =>
      openerLabel
        ? uebergebeMarkierungsFensterHinweise(
            meldungen,
            openerLabel,
            ersterSatz,
            abgeschlossen,
            'Hinweis des Verweisfensters nicht angenommen:',
          )
        : Promise.resolve(),
    [],
  );
  async function schliessen(): Promise<boolean> {
    try {
      const { getCurrentWindow } = await import('@tauri-apps/api/window');
      await getCurrentWindow().close();
      return true;
    } catch (fehler) {
      console.error('Verweisfenster konnte nicht geschlossen werden:', fehler);
      if (abschlussSteuerung.montiertRef.current)
        formular.fehlerAnzeigen('Das Fenster konnte nicht geschlossen werden.');
      return false;
    }
  }

  useFensterSichtbarMachen();
  const formular = useVerweisformular({
    mitKonfliktfenster: true,
    ladeGesetz: bestand?.ladeGesetz,
    speichernMitHistorie: (kontext, ...argumente) => {
      if (!('openerLabel' in kontext) || typeof kontext.openerLabel !== 'string')
        return Promise.resolve({ art: 'keineAktion' });
      return speichereVerweismarkierung(
        { ...kontext, openerLabel: kontext.openerLabel },
        ...argumente,
      );
    },
    hinweiseAnzeigen,
    istSchliessvorgangAktiv: () => istSchliessvorgangAktiv(),
    schliessen: () => bewusstSchliessen(schliessen),
  });
  const { abschlussSteuerung, ausgangsPruefung } = formular;
  useAppAkzentfarbe();

  const formularRef = useRef(formular);
  formularRef.current = formular;
  useEffect(() => {
    // Die native Abfrage verbraucht den Kontext. StrictMode darf sie nur einmal starten.
    if (kontextAbgeholtRef.current) return;
    kontextAbgeholtRef.current = true;
    void verweismarkierungKontextAbholen().then((kontext) => {
      formularRef.current.kontextEinsetzen(kontext);
    });
  }, []);

  const {
    bewusstSchliessen,
    bereit,
    registrierungsFehler,
    schliessvorgangAktiv,
    istSchliessvorgangAktiv,
  } = useFensterSchliessenAbsichern(
    formular.istGeaendert,
    formular.fehlerAnzeigen,
    () => formular.speichern(false, true),
    async (frage, signal) => {
      await ausgangsPruefung.warteAufAbschluss();
      if (signal?.aborted) return false;
      return abschlussSteuerung.vorSchliessen(frage, signal);
    },
    abschlussSteuerung.laufendesSpeichernVorSchliessen,
  );
  useSchliessenAnfrageSchliesstFenster(async () => {
    await schliessen();
  });
  useFensterEnterTaste((ereignis) => {
    if (!ereignis.metaKey && !ereignis.ctrlKey && !ereignis.isComposing) formular.enterTaste();
  });

  return (
    <UiGroesseProvider>
      {formular.kontext && bereit ? (
        <VerweismarkierungFormular
          kontext={formular.kontext}
          inhaltRef={inhaltRef}
          inhalt={formular.formularinhalt(schliessvorgangAktiv)}
        />
      ) : (
        <FensterLadeAnzeige fehler={registrierungsFehler} />
      )}
    </UiGroesseProvider>
  );
}
