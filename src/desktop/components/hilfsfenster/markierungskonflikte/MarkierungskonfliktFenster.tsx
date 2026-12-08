// Desktop-Hilfsfenster für Markierungskonflikte mit Liste und Aktionsseitenleiste.
import { useGeladeneGesetze } from '@/hooks/gesetz-laden/useGeladeneGesetze';
import { useState } from 'react';
import { useFensterSchliessenAbsichern } from '@/desktop/hooks/markierungen/schliessschutz/useFensterSchliessenAbsichern';
import { useSchliessenAnfrageSchliesstFenster } from '@/desktop/hooks/fenster/useSchliessenAnfrageSchliesstFenster';
import { useAppAkzentfarbe } from '@/hooks/einstellungen/useAppAkzentfarbe';
import type { KonfliktDetailErgebnis } from '@/lib/markierungen/markierungskonflikte/markierungskonflikte.index';
import { useFensterSichtbarMachen } from '@/desktop/hooks/fenster/useFensterSichtbarMachen';
import {
  Konfliktaktioneninhalt,
  Konfliktlisteninhalt,
  useKonfliktansicht,
} from '@/components/markierungskonfliktansicht/markierungskonfliktansicht.index';
import { MarkierungskonfliktErklaerung } from './MarkierungskonfliktErklaerung';
import { UeberlagerterScrollbereich } from '@/components/bedienbausteine/scrollbereich/scrollbereich.index';
import { UiGroesseProvider } from '@/hooks/einstellungen/UiGroesseProvider';
import { useUiSkalierungsFaktor } from '@/hooks/einstellungen/useUiGroesse';
import { nativenFenstertitelSetzen } from '@/lib/plattform/tauriHelpers';
import { bearbeiteVerweismarkierung } from '@/desktop/hooks/markierungen/useVerweismarkierungUndKommentarHilfsfenster.ausgangskontext';

export default function MarkierungskonfliktFenster() {
  return (
    <UiGroesseProvider>
      <MarkierungskonfliktFensterInhalt />
    </UiGroesseProvider>
  );
}

function MarkierungskonfliktFensterInhalt() {
  const bestand = useGeladeneGesetze({ fenstertyp: 'hilfsfenster' });
  const uiFaktor = useUiSkalierungsFaktor();
  // Fenster wird in fenster/menu_sync.rs (markierungskonflikte_fenster_oeffnen)
  // bewusst UNSICHTBAR erzeugt – siehe useFensterSichtbarMachen.ts für
  // Details. Unabhängig von den Fokus-/Event-Listenern weiter unten (reiner
  // einmaliger show()-Aufruf, kein gemeinsamer State).
  useFensterSichtbarMachen({
    breite: Math.round(820 * uiFaktor),
    hoehe: Math.round(682 * uiFaktor),
  });
  // Setzt die App-Akzentfarbe als CSS-Variablen für DIESES Fenster – jedes
  // Tauri-Fenster hat ein eigenes `document`, daher reicht der Aufruf in
  // App.tsx nicht für dieses Hilfsfenster.
  useAppAkzentfarbe();

  const ansicht = useKonfliktansicht(true, (anzahl) => {
    void nativenFenstertitelSetzen(`Markierungskonflikte (${anzahl})`).catch((fehler: unknown) => {
      console.error('Fenstertitel der Markierungskonflikte konnte nicht gesetzt werden:', fehler);
    });
  });
  const [konfliktDetail, setKonfliktDetail] = useState<KonfliktDetailErgebnis | null>(null);
  const schliessschutz = useFensterSchliessenAbsichern(
    false,
    ansicht.setLadeFehlerText,
    () => Promise.resolve(true),
    ansicht.warteAufAbschluesse,
  );

  // ⌘W schließt dieses Fenster komplett statt (wie im Hauptfenster) nur
  // einen Tab – siehe useSchliessenAnfrageSchliesstFenster.ts.
  useSchliessenAnfrageSchliesstFenster(async () => {
    await schliessschutz.bewusstSchliessen(async () => {
      const { getCurrentWindow } = await import('@tauri-apps/api/window');
      await getCurrentWindow().close();
      return true;
    });
  });

  return (
    <MarkierungskonfliktErklaerung>
      <div
        style={{
          height: '100vh',
          display: 'flex',
          flexDirection: 'row',
          background: 'var(--bg-panel)',
          fontFamily: 'var(--schrift)',
          overflow: 'hidden',
        }}
      >
        <UeberlagerterScrollbereich beschriftung="Markierungskonflikte">
          <Konfliktlisteninhalt ansicht={ansicht} konfliktDetail={konfliktDetail} />
        </UeberlagerterScrollbereich>
        <Konfliktaktioneninhalt
          ansicht={ansicht}
          bereich="seitenleiste"
          offen={schliessschutz.bereit && !schliessschutz.schliessvorgangAktiv}
          ladeGesetz={bestand?.ladeGesetz}
          darfAktionStarten={() =>
            schliessschutz.bereit && !schliessschutz.istSchliessvorgangAktiv()
          }
          onKonfliktDetail={setKonfliktDetail}
          verweisBearbeiten={bearbeiteVerweismarkierung}
        />
      </div>
    </MarkierungskonfliktErklaerung>
  );
}
