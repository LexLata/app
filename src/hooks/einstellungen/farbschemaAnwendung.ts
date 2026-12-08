// farbschemaAnwendung.ts
// Wendet die bestehende Farbschema-Einstellung vor dem Rendern in jedem Fenster an.
import { rufeBefehl } from '@/lib/plattform/tauri-befehle/tauri-befehle.index';
import { isTauri } from '@tauri-apps/api/core';
import { einstellungen, type Farbschema } from '@/lib/einstellungen/einstellungen.index';
import { fensterFarbschemaAnwenden } from '@/lib/plattform/fensterFarbschema';
import { istMobilePlattform } from '@/lib/plattform/tauriHelpers';

// Serialisiert native Aktualisierungen, damit ein langsamer vorheriger Aufruf
// einen schnellen Hell-/Dunkel-Wechsel nicht nachträglich überschreibt.
let nativeAnwendung: Promise<void> = Promise.resolve();
// Spiegel der zuletzt angewendeten Einstellung für Sitzungen ohne localStorage.
let angewendetesSchema: Farbschema = 'system';

export const SYSTEM_DUNKEL_ABFRAGE = '(prefers-color-scheme: dark)';

/** Löst die Einstellung gegen das aktuelle System-Farbschema auf. */
export function istDunkel(farbschema: Farbschema): boolean {
  return (
    farbschema === 'dunkel' ||
    (farbschema === 'system' && window.matchMedia(SYSTEM_DUNKEL_ABFRAGE).matches)
  );
}

export function farbschemaAnwenden(farbschema: Farbschema): Promise<void> {
  angewendetesSchema = farbschema;
  const dunkel = istDunkel(farbschema);
  document.documentElement.setAttribute('data-farbschema', dunkel ? 'dunkel' : 'hell');
  nativeAnwendung = nativeAnwendung
    .then(() => fensterFarbschemaAnwenden(farbschema, dunkel))
    .catch((fehler: unknown) => {
      console.error('Fenster-Farbschema konnte nicht angewendet werden:', fehler);
    });
  return nativeAnwendung;
}

/** Einmal pro Webview, auch für Hilfsfenster und deren Fehleransicht.
 * Das native Erscheinungsbild ist fertig, bevor main.tsx die Wurzel rendert. */
export async function initialisiereFensterFarbschema(): Promise<() => void> {
  const medienabfrage = window.matchMedia(SYSTEM_DUNKEL_ABFRAGE);
  const systemMelden = async () => {
    if (!isTauri() || (await istMobilePlattform())) return;
    try {
      await rufeBefehl('system_theme_melden', { dunkel: medienabfrage.matches });
    } catch (fehler) {
      console.error('System-Farbschema konnte nicht gemeldet werden:', fehler);
    }
  };
  const systemWechsel = () => {
    if (angewendetesSchema === 'system') void farbschemaAnwenden('system');
    void systemMelden();
  };
  medienabfrage.addEventListener('change', systemWechsel);
  const abmelden = einstellungen.farbschema.beobachte(() => {
    void farbschemaAnwenden(einstellungen.farbschema.lese());
  });
  await farbschemaAnwenden(einstellungen.farbschema.lese());
  await systemMelden();
  return () => {
    medienabfrage.removeEventListener('change', systemWechsel);
    abmelden();
  };
}
