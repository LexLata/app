// EinstellungenFenster.tsx
//
// Eigenständiges, skalierbares Fenster (KEIN Overlay mehr – siehe
// Absprache: der Nutzer soll die Wirkung einer Änderung direkt im
// Hauptfenster sehen können, daher auch KEINE eigenen Vorschau-Blöcke mehr
// in den einzelnen Abschnitten). Label-Routing: main.tsx, Fenster-Erzeugung:
// fenster/hilfsfenster.rs: einstellungen_fenster_oeffnen (Singleton, festes Label
// "einstellungen").
//
// Das Fenster bearbeitet die Einstellungen über den gemeinsamen Bearbeitungszustand
// mit sofortiger Übernahme (useEinstellungsbearbeitung): jede Änderung wird sofort
// gespeichert und wirkt im Hauptfenster; Speicher- und Zurücksetzfehler erscheinen
// wie Backupfehler unten in der Seitenleiste. Das Einstellungsmodul meldet jede
// bestätigte Änderung, gleich ob aus anderen Fenstern oder aus diesem (einschließlich
// Import und Zurücksetzen). Während das Zurücksetzen läuft, ist der Inhalt nicht bedienbar.
//
// STRUKTUR: vier Kategorien (Allgemein/Gesetzestext/Werkzeuge/Erweitert, gemeinsames
// Modul einstellungsinhalte; IDs = KATEGORIEN-IDs), links davon eine Inhaltsverzeichnis-Seitenleiste mit
// lokalen Fehlermeldungen (EinstellungenSeitenleiste.tsx) mit Klick-Navigation und
// Scroll-Spy-Hervorhebung (useAktiverEinstellungenAbschnitt.ts).

import { useEffect, useRef, useState } from 'react';
import { useAppUpdateZustaendigkeit } from '@/desktop/hooks/useAppUpdateZustaendigkeit';
import { useFensterSichtbarMachen } from '@/desktop/hooks/fenster/useFensterSichtbarMachen';
import { Einstellungskategorien } from '@/components/einstellungsinhalte/einstellungsinhalte.index';
import {
  EinstellungenSeitenleiste,
  type EinstellungenKategorie,
} from '@/desktop/components/hilfsfenster/einstellungsfenster/EinstellungenSeitenleiste';
import { useAppAkzentfarbe } from '@/hooks/einstellungen/useAppAkzentfarbe';
import { useGesetzestextAkzentfarbe } from '@/hooks/einstellungen/useGesetzestextAkzentfarbe';
import { useMarkierungsfarbe } from '@/hooks/einstellungen/useMarkierungsfarbe';
import { useEinstellungsbearbeitung } from '@/hooks/einstellungen/useEinstellungsbearbeitung';
import { useAktiverEinstellungenAbschnitt } from '@/desktop/hooks/einstellungen/useAktiverEinstellungenAbschnitt';
import { UiGroesseProvider } from '@/hooks/einstellungen/UiGroesseProvider';
import { useUiSkalierungsFaktor } from '@/hooks/einstellungen/useUiGroesse';
import { overlayAussenPadding } from '@/lib/stil/paddingRollen';
import { useSchliessenAnfrageSchliesstFenster } from '@/desktop/hooks/fenster/useSchliessenAnfrageSchliesstFenster';
import { useBeendenAnfrage } from '@/desktop/hooks/beenden-anfrage/useBeendenAnfrage';
import { usePlattform } from '@/hooks/utils/usePlattform';
import { registriereEinstellungenBackupMeldung } from '@/lib/einstellungen/einstellungen.index';

const KATEGORIEN: readonly EinstellungenKategorie[] = [
  { id: 'allgemein', titel: 'Allgemein' },
  { id: 'gesetzestext', titel: 'Gesetzestext' },
  { id: 'werkzeuge', titel: 'Werkzeuge' },
  { id: 'erweitert', titel: 'Erweitert' },
];
const KATEGORIE_IDS = KATEGORIEN.map((k) => k.id);

export default function EinstellungenFenster() {
  return (
    <UiGroesseProvider>
      <EinstellungenFensterInhalt />
    </UiGroesseProvider>
  );
}

function EinstellungenFensterInhalt() {
  const { istLinux } = usePlattform();
  const appUpdateZustaendigkeit = useAppUpdateZustaendigkeit();
  const [backupFehler, setBackupFehler] = useState<string>();
  useEffect(() => registriereEinstellungenBackupMeldung(setBackupFehler), []);
  const scrollContainerRef = useRef<HTMLDivElement>(null);

  // Fenster wird in fenster/hilfsfenster.rs (einstellungen_fenster_oeffnen) bewusst
  // UNSICHTBAR erzeugt – siehe useFensterSichtbarMachen.ts für Details.
  useFensterSichtbarMachen();

  // ⌘W schließt dieses Fenster komplett statt (wie im Hauptfenster) nur
  // einen Tab – siehe useSchliessenAnfrageSchliesstFenster.ts.
  useSchliessenAnfrageSchliesstFenster();
  // Ohne ungespeicherte Eingaben sofort bereit.
  useBeendenAnfrage();

  // Farbwahlen auch in diesem Fenster anwenden (CSS-Datenattribute); Farbschema und
  // UI-Größe übernehmen Fensterstart (main.tsx) und UiGroesseProvider.
  useAppAkzentfarbe();
  useGesetzestextAkzentfarbe();
  useMarkierungsfarbe();

  const bearbeitung = useEinstellungsbearbeitung('sofort');
  const uiFaktor = useUiSkalierungsFaktor();
  const aktiveKategorieId = useAktiverEinstellungenAbschnitt(scrollContainerRef, KATEGORIE_IDS);

  return (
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
      <EinstellungenSeitenleiste
        kategorien={KATEGORIEN}
        aktiveId={aktiveKategorieId}
        fehlermeldungen={[backupFehler, bearbeitung.fehler].filter((text) => text !== undefined)}
      />

      {/* Inhalt – KEINE eigene Kopfzeile/Überschrift mehr, die steht schon
          in der nativen Fenster-Titelleiste (Titel "Einstellungen", siehe
          fenster/hilfsfenster.rs: einstellungen_fenster_oeffnen). overflowX:
          'hidden' bewusst gesetzt: ohne das taucht bei manchen
          Fenstergrößen eine minimal wackelnde horizontale Scrollleiste auf
          (Slider/Selects, die auf den Pixel genau an die Content-Breite
          stoßen), obwohl inhaltlich nichts zu scrollen ist. */}
      <div
        ref={scrollContainerRef}
        // Während des Zurücksetzens keine Änderungen, die es wieder entfernen würde.
        inert={bearbeitung.zuruecksetzenLaeuft}
        style={{
          padding: overlayAussenPadding(uiFaktor),
          display: 'flex',
          flexDirection: 'column',
          flex: 1,
          minHeight: 0,
          overflowY: 'auto',
          overflowX: 'hidden',
        }}
      >
        <Einstellungskategorien
          bearbeitung={bearbeitung}
          idPraefix=""
          plattform={{ art: 'desktop', istLinux, appUpdateZustaendigkeit }}
        />
      </div>
    </div>
  );
}
