// main.tsx
//
// Einstiegspunkt: Tauri lädt für jedes Fenster dieselbe index.html. Bekannte
// Hilfsfenster behalten auch bei einem Importfehler ihre vorgesehene Identität.
// Nur unbekannte Labels und die Browser-Vorschau nutzen die Desktop-/Mobile-Weiche.

import {
  initialisiereMarkierungen,
  bereiteMarkierungsStartPruefungVor,
} from '@/lib/markierungen/markierungskonflikte/markierungskonflikte.index';
import { messeAsync } from '@/lib/utils/perfMessung';
import { richteMesskonsoleEin } from '@/lib/utils/speicherMessung';
import React from 'react';
import ReactDOM from 'react-dom/client';
import {
  FensterStartFehler,
  ladeHilfsfensterWurzel,
} from '@/desktop/components/hilfsfenster/hilfsfenster.index';
import '@/index.css';
import '@/assets/startbildschirm.css';
import type { PlattformName } from '@/lib/plattform/tauriHelpers';
import { registriereSchriften } from '@/lib/stil/schriften';
import { initialisiereFensterFarbschema } from '@/hooks/einstellungen/farbschemaAnwendung';
import { SCHEMAVERSION_EREIGNIS } from '@/lib/persistenz/kern/kern.index';
import { stelleEinstellungenAusBackupWiederHer } from '@/lib/einstellungen/einstellungen.index';
import {
  zeigeEinstellungenBackupBannerEinmal,
  zeigeSchemaversionBannerEinmal,
} from '@/lib/banner/banner.index';

async function meldeSchemaversionListenerAn(label: string | undefined): Promise<void> {
  if (label !== 'main') return;
  try {
    const { listen } = await import('@tauri-apps/api/event');
    await listen(SCHEMAVERSION_EREIGNIS, zeigeSchemaversionBannerEinmal);
  } catch (fehler) {
    console.error('Schemaversion-Listener konnte nicht angemeldet werden:', fehler);
  }
}

interface Fensterzuordnung {
  label: string | undefined;
  plattform: PlattformName;
}

async function ermittleFensterzuordnung(): Promise<Fensterzuordnung> {
  // Bereits vor dem ersten Render verfügbar, auch für usePlattform in Hilfsfenstern.
  const [plattform, label] = await Promise.all([
    import('@/lib/plattform/tauriHelpers').then(({ holePlattform }) => holePlattform()),
    import('@tauri-apps/api/window')
      .then(({ getCurrentWindow }) => getCurrentWindow().label)
      .catch(() => undefined), // Browser-Vorschau ohne native Fensterzuordnung.
  ]);
  return { label, plattform };
}

function istMobil(plattform: PlattformName): boolean {
  return plattform === 'ios' || plattform === 'android';
}

async function starteFenster({ label, plattform }: Fensterzuordnung) {
  // Messmodus: speicherbericht(), bereithaltungsbudget(n), lexlataScrollMesslauf() und lexlataScrollAufzeichnung().
  richteMesskonsoleEin();
  registriereSchriften();

  // Nur die native Haupt-App darf den leeren Bestand zurückspielen.
  if (label === 'main' && plattform !== 'unbekannt') {
    if ((await stelleEinstellungenAusBackupWiederHer()) === 'wiederhergestellt') {
      zeigeEinstellungenBackupBannerEinmal();
    }
  }
  await initialisiereFensterFarbschema();

  const root = holeWurzel();
  function renderWurzel(Wurzel: React.ComponentType) {
    root.render(
      <React.StrictMode>
        <Wurzel />
      </React.StrictMode>,
    );
  }
  let laeuft = false;
  let abgeschlossen = false;
  let letzterFehler: unknown;
  async function ladeFenster(): Promise<boolean> {
    if (laeuft || abgeschlossen || label === undefined) return false;
    laeuft = true;
    try {
      const Wurzel = await ladeHilfsfensterWurzel(label);
      if (!Wurzel) return false;
      abgeschlossen = true;
      renderWurzel(Wurzel);
      return true;
    } catch (fehler) {
      console.error('Hilfsfenster konnte nicht geladen werden:', fehler);
      // Modul-Auswertungsfehler werden vom JavaScript-Modullader mit derselben
      // Fehlerinstanz zwischengespeichert. Nur dieses WebView neu laden; dabei
      // bleibt das native Fenster samt Label und bereitgelegtem Kontext erhalten.
      if (letzterFehler !== undefined && letzterFehler === fehler) {
        abgeschlossen = true;
        window.location.reload();
        return true;
      }
      letzterFehler = fehler;
      root.render(
        <React.StrictMode>
          <FensterStartFehler erneutVersuchen={ladeFenster} />
        </React.StrictMode>,
      );
      return true;
    } finally {
      laeuft = false;
    }
  }
  if (await ladeFenster()) return;

  // Mobile-Weiche: eigenständige Wurzelkomponente ohne Tab-/Fenster-Konzept
  // (siehe src/mobile/MobileApp.tsx). Hilfsfenster-Labels oben greifen auf
  // iOS/Android ohnehin nie (dort gibt es kein Mehrfenster-Feature), daher
  // ist die Reihenfolge unkritisch.
  if (istMobil(plattform)) {
    const { default: MobileApp } = await import('@/mobile/MobileApp');
    renderWurzel(MobileApp);
    return;
  }

  const { default: App } = await import('@/desktop/App');
  renderWurzel(App);
}

/** Stellt die Datenbasis vor sämtlichen fachlichen Startarbeiten bereit. Ohne
 * Tauri (Browser-Vorschau) gibt es keinen Datenordner. Schlägt die native
 * Auflösung fehl, startet keine fachliche Arbeit; die Startfehleransicht
 * erlaubt einen erneuten Versuch. */
async function stelleDatenbasisBereit(zuordnung: Fensterzuordnung): Promise<boolean> {
  const { isTauri } = await import('@tauri-apps/api/core');
  if (!isTauri()) return true;
  try {
    const { appDatenBasisPfad } = await import('@/lib/plattform/datenordner');
    await appDatenBasisPfad();
    return true;
  } catch (fehler) {
    console.error('Datenordner konnte nicht bereitgestellt werden:', fehler);
    // Beim ersten Fehler liegt das Desktop-Hauptfenster möglicherweise noch
    // außerhalb des Bildschirms. Die Fehleransicht zeigt es erst nach dem Render.
    if (
      !wurzel &&
      zuordnung.label === 'main' &&
      ['macos', 'windows', 'linux'].includes(zuordnung.plattform)
    ) {
      try {
        const { getCurrentWindow } = await import('@tauri-apps/api/window');
        await getCurrentWindow().center();
      } catch (positionsfehler) {
        console.error('Fehleransicht konnte nicht positioniert werden:', positionsfehler);
      }
    }
    rendereStartfehler(() => starteNachDatenbasis(zuordnung));
    return false;
  }
}

let wurzel: ReactDOM.Root | undefined;
function holeWurzel(): ReactDOM.Root {
  wurzel ??= ReactDOM.createRoot(document.getElementById('root') as HTMLElement);
  return wurzel;
}

function rendereStartfehler(erneutVersuchen: () => Promise<boolean>) {
  holeWurzel().render(
    <React.StrictMode>
      <FensterStartFehler erneutVersuchen={erneutVersuchen} />
    </React.StrictMode>,
  );
}

async function starteNachDatenbasis(zuordnung: Fensterzuordnung): Promise<boolean> {
  try {
    if (await stelleDatenbasisBereit(zuordnung)) await starteFachlich(zuordnung);
  } catch (fehler) {
    if (zuordnung.label !== 'main' || !istMobil(zuordnung.plattform)) throw fehler;
    console.error('Mobiler App-Start fehlgeschlagen:', fehler);
    rendereStartfehler(() => {
      // Ein neuer App-Start wiederholt auch ggf. fehlgeschlagene Modulimporte.
      window.location.reload();
      return Promise.resolve(true);
    });
  }
  return true;
}

async function starte() {
  // Entwicklerlauf nur im Entwicklungsbau; der Produktionsbau enthält weder
  // Startabfrage noch den nachgeladenen Code.
  if (import.meta.env.DEV) {
    const { holeEntwicklerlaufAuftrag } = await import('@/lib/plattform/entwicklerlaufAuftrag');
    const auftrag = await holeEntwicklerlaufAuftrag();
    if (auftrag) {
      const { starteEntwicklerlauf } =
        await import('@/lib/import/entwicklerlauf/entwicklerlauf.index');
      await starteEntwicklerlauf(auftrag);
      return;
    }
  }
  const zuordnung = await ermittleFensterzuordnung();
  if (zuordnung.label === 'main' && istMobil(zuordnung.plattform)) {
    document.getElementById('mobiler-fruehstart')?.removeAttribute('hidden');
  }
  await starteNachDatenbasis(zuordnung);
}

async function starteFachlich(zuordnung: Fensterzuordnung) {
  initialisiereMarkierungen();
  await messeAsync('Markierungs-Startvorbereitung', bereiteMarkierungsStartPruefungVor).catch(
    (fehler: unknown) => {
      console.error('Markierungs-Startvorbereitung fehlgeschlagen:', fehler);
    },
  );
  await Promise.all([meldeSchemaversionListenerAn(zuordnung.label), starteFenster(zuordnung)]);
}
void starte().catch(console.error);
