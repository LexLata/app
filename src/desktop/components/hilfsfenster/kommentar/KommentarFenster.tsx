// Desktop-Hülle für das gemeinsame Kommentarformular.
import { useEffect, useRef, useState } from 'react';
import { useGeladeneGesetze } from '@/hooks/gesetz-laden/useGeladeneGesetze';
import {
  speichereKommentar,
  type KommentarKontext,
} from '@/lib/markierungen/hilfsfenster-aktionen/hilfsfenster-aktionen.index';
import { kommentarKontextAbholen } from '@/desktop/lib/plattform/fensterUebergabe';
import type { AktionsMeldung } from '@/lib/domain/app/aktionsMeldung';
import {
  uebergebeMarkierungsFensterHinweise,
  useKommentarformular,
  type KommentarAbschlussStand,
} from '@/components/markierungsformulare/markierungsformulare.index';
import { useSchliessenAnfrageSchliesstFenster } from '@/desktop/hooks/fenster/useSchliessenAnfrageSchliesstFenster';
import { useAppAkzentfarbe } from '@/hooks/einstellungen/useAppAkzentfarbe';
import { useFensterSichtbarMachen } from '@/desktop/hooks/fenster/useFensterSichtbarMachen';
import KommentarFormular from '@/desktop/components/hilfsfenster/kommentar/KommentarFormular';
import { UiGroesseProvider } from '@/hooks/einstellungen/UiGroesseProvider';
import { FensterLadeAnzeige } from '@/desktop/components/hilfsfenster/gemeinsam/FensterLadeAnzeige';
import { useFensterEnterTaste } from '@/desktop/hooks/fenster/useFensterEnterTaste';
import { useFensterSchliessenAbsichern } from '@/desktop/hooks/markierungen/schliessschutz/useFensterSchliessenAbsichern';

async function uebergebeHinweise(
  meldungen: AktionsMeldung[],
  oeffner: string,
  kommentarAbschluss: KommentarAbschlussStand = false,
) {
  const ersterSatz =
    kommentarAbschluss === 'unveraendert'
      ? 'Der Kommentar ist unverändert.'
      : kommentarAbschluss
        ? 'Der Kommentar wurde gespeichert.'
        : 'Eine Quelldatei wurde geändert.';
  await uebergebeMarkierungsFensterHinweise(
    meldungen,
    oeffner,
    ersterSatz,
    !!kommentarAbschluss,
    'Hinweis des Kommentarfensters nicht angenommen:',
  );
}

export default function KommentarFenster() {
  const bestand = useGeladeneGesetze({ fenstertyp: 'hilfsfenster' });
  const [kontext, setKontext] = useState<KommentarKontext | null>(null);
  const formular = useKommentarformular({
    mitKonfliktfenster: true,
    kontext,
    ladeGesetz: bestand?.ladeGesetz,
    speichernMitHistorie: (anfrage, ladeGesetz, text, textbezug, signal, melden) =>
      speichereKommentar(
        { ...anfrage, openerLabel: kontext?.openerLabel ?? '' },
        ladeGesetz,
        text,
        textbezug,
        signal,
        melden,
      ),
    hinweiseAnzeigen: uebergebeHinweise,
  });
  const { abschlussSteuerung, ausgangsPruefung, setFehler } = formular;
  const inhaltRef = useRef<HTMLDivElement>(null);
  // Schutz gegen React StrictMode (Dev-Modus) – siehe
  // kontextAbgeholtRef in VerweismarkierungFenster.tsx.
  const kontextAbgeholtRef = useRef(false);

  // Fenster wird in fenster/hilfsfenster.rs (kommentar_fenster_oeffnen) bewusst
  // UNSICHTBAR erzeugt – siehe useFensterSichtbarMachen.ts für Details.
  useFensterSichtbarMachen();

  // Setzt die App-Akzentfarbe als CSS-Variablen für DIESES Fenster – jedes
  // Tauri-Fenster hat ein eigenes `document`, daher reicht der Aufruf in
  // App.tsx nicht für dieses Hilfsfenster.
  useAppAkzentfarbe();

  useEffect(() => {
    if (kontextAbgeholtRef.current) return;
    kontextAbgeholtRef.current = true;
    void kommentarKontextAbholen().then((k) => {
      if (!abschlussSteuerung.montiertRef.current) return;
      setKontext(k);
    });
  }, [abschlussSteuerung.montiertRef]);

  // ⌘W schließt dieses Fenster komplett statt (wie im Hauptfenster) nur
  // einen Tab, Escape ebenso – beide rufen dieselbe schliessen()-Funktion
  // auf (siehe useSchliessenAnfrageSchliesstFenster.ts).
  useSchliessenAnfrageSchliesstFenster(async () => {
    await schliessen();
  });
  const {
    bewusstSchliessen,
    bereit,
    registrierungsFehler,
    schliessvorgangAktiv,
    istSchliessvorgangAktiv,
  } = useFensterSchliessenAbsichern(
    formular.istGeaendert,
    (meldung) => {
      if (abschlussSteuerung.montiertRef.current) setFehler(meldung);
    },
    () => speichern(true),
    async (frage, signal) => {
      await ausgangsPruefung.warteAufAbschluss();
      if (signal?.aborted) return false;
      return abschlussSteuerung.vorSchliessen(frage, signal);
    },
    abschlussSteuerung.laufendesSpeichernVorSchliessen,
  );

  async function speichern(ausSchliessdialog = false) {
    return formular.speichern(ausSchliessdialog, schliesseBewusst, istSchliessvorgangAktiv());
  }

  function enterTaste() {
    if (istSchliessvorgangAktiv()) return;
    void speichern();
  }
  useFensterEnterTaste((ereignis) => {
    if (!ereignis.ctrlKey && !ereignis.metaKey && !ereignis.isComposing) enterTaste();
  });

  async function schliessen(): Promise<boolean> {
    try {
      const { getCurrentWindow } = await import('@tauri-apps/api/window');
      await getCurrentWindow().close();
      return true;
    } catch (fehler) {
      console.error('Kommentarfenster konnte nicht geschlossen werden:', fehler);
      if (abschlussSteuerung.montiertRef.current)
        setFehler('Das Fenster konnte nicht geschlossen werden.');
      return false;
    }
  }

  function schliesseBewusst() {
    return bewusstSchliessen(schliessen);
  }

  if (!kontext || !bereit) {
    return (
      <UiGroesseProvider>
        <FensterLadeAnzeige fehler={registrierungsFehler} />
      </UiGroesseProvider>
    );
  }

  const inhalt = formular.formularinhalt(istSchliessvorgangAktiv, schliessvorgangAktiv);
  return (
    <UiGroesseProvider>
      <KommentarFormular
        kontext={kontext}
        kommentarText={inhalt.kommentarText}
        textbezug={inhalt.textbezug}
        ausgangsPruefung={inhalt.ausgangsPruefung}
        laeuft={inhalt.laeuft}
        gespeichert={inhalt.gespeichert}
        uebertragungOffen={inhalt.uebertragungOffen}
        fehler={inhalt.fehler}
        kommentarTextRef={inhalt.kommentarTextRef}
        onKommentarTextChange={inhalt.onKommentarTextChange}
        onTextbezugChange={inhalt.onTextbezugChange}
        onWiederholen={() => abschlussSteuerung.erneutVersuchen(schliesseBewusst)}
        onTrotzdemSchliessen={() => abschlussSteuerung.trotzdemSchliessen(schliesseBewusst)}
        inhaltRef={inhaltRef}
        onAbbrechen={schliesseBewusst}
        onFertig={() => speichern()}
        onEnter={enterTaste}
      />
    </UiGroesseProvider>
  );
}
