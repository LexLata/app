// gesetzDownloadBW.ts
// WebView-Abruf ohne Erreichbarkeitsprüfung oder App-Speicherung.
import { rufeBefehl } from '@/lib/plattform/tauri-befehle/tauri-befehle.index';
import type { ImportindexSucheEintrag } from '@/lib/import/intern/importindexbestand/importindexbestand.index';
import type { ImportFortschritt, ImportFehler } from '@/lib/import/intern/importvertrag.types';
export async function ladeGesetzHTMLBW(
  eintrag: ImportindexSucheEintrag,
  fortschritt?: (f: ImportFortschritt) => void,
): Promise<{ gesamtausgabeHTML: string } | { fehler: ImportFehler }> {
  fortschritt?.({
    phase: 'download',
    meldung: `Lade Gesetz „${eintrag.kurztitel}" (WebView) …`,
  });
  try {
    const gesamtausgabeHTML = await rufeBefehl('lade_gesetz_html_bw', {
      kuerzel: eintrag.abrufkennung,
    });
    return { gesamtausgabeHTML };
  } catch (e) {
    return {
      fehler: {
        grund: 'download',
        meldung: `Gesetz „${eintrag.kurztitel}" konnte nicht von landesrecht-bw.de heruntergeladen werden: ${String(e)}`,
      },
    };
  }
}
