// Bindet die Wahl der Titelleiste an die Oberfläche und ermöglicht die sofortige Anwendung unter Linux.
import { einstellungen } from '@/lib/einstellungen/einstellungen.index';
import { useEinstellung } from '@/hooks/einstellungen/useEinstellung';
import { holePlattform } from '@/lib/plattform/tauriHelpers';

export function useLinuxTitelleistenPraeferenz() {
  const [linuxTitelleistenPraeferenz, setLinuxTitelleistenPraeferenz] = useEinstellung(
    einstellungen.linuxTitelleistenPraeferenz,
  );

  return { linuxTitelleistenPraeferenz, setLinuxTitelleistenPraeferenz };
}

export const linuxTitelleistenPraeferenzLesen = einstellungen.linuxTitelleistenPraeferenz.lese;

/**
 * Wendet eine geänderte Linux-Titelleisten-Präferenz SOFORT auf DIESES Fenster an,
 * statt erst beim nächsten Fenster-Start (siehe decorationsAnwenden() in useFensterRestore.ts,
 * das nur beim Start jedes Fensters läuft). Aufgerufen aus App.tsx, direkt NACHDEM
 * setLinuxTitelleistenPraeferenz() (schreibt synchron in localStorage) den neuen Wert
 * übernommen hat – linuxTitelleistenPraeferenzLesen() liest hier also bereits den
 * aktuellen Stand.
 *
 * Bewusst mit EIGENER Plattformprüfung (plattform !== 'linux' → No-op), nicht einfach
 * bedingungslos setDecorations() aufgerufen: die Einstellung ist über
 * plattformfremdeUiAnzeigen auch auf macOS/Windows zur Vorschau sichtbar (siehe
 * Einstellungen.tsx), dort aber laut UI-Text "wirkungslos". Ein ungeprüfter Aufruf
 * würde unter macOS versehentlich die native Ampel entfernen (TableisteFensterButtons
 * springt dort nie ein, siehe Tableiste.tsx – das Fenster wäre dann ohne jede
 * Schließen-Möglichkeit) bzw. unter Windows die dort fest vorgeschriebene custom
 * Titelleiste wieder in native Decorations umschalten können.
 *
 * Deckt nur DIESES Fenster ab: andere bereits offene Fenster (Mehrfenster-Betrieb)
 * lesen ihre Präferenz weiterhin nur beim eigenen Start (decorationsAnwenden()) – seit
 * der Umstellung von Einstellungen auf ein eigenes Fenster (EinstellungenFenster.tsx)
 * gilt das jetzt AUCH für das Hauptfenster, wenn die Präferenz aus dem
 * Einstellungen-Fenster heraus geändert wird (dort wird bewusst NUR
 * setLinuxTitelleistenPraeferenz aufgerufen, nicht diese Funktion – "dieses Fenster"
 * wäre dort ja das Einstellungen-Fenster selbst, nicht das Hauptfenster). Bewusst
 * hingenommenes Restlimit, siehe Hinweistext in ErweitertAbschnitt.tsx.
 */
export async function linuxTitelleistenPraeferenzSofortAnwenden() {
  try {
    const plattform = await holePlattform();
    if (plattform !== 'linux') return;
    const { getCurrentWindow } = await import('@tauri-apps/api/window');
    await getCurrentWindow().setDecorations(linuxTitelleistenPraeferenzLesen() !== 'eigene');
  } catch {
    /* nicht in Tauri-Umgebung, oder Plattform nicht ermittelbar */
  }
}
