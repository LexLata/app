// Veröffentlicht neue Befunde außerhalb der Prüfkette nach Speicher- und Prüfruhe.
import { rufeBefehl } from '@/lib/plattform/tauri-befehle/tauri-befehle.index';

import { istMobilePlattform } from '@/lib/plattform/tauriHelpers';
import { istSpeicherBatchRuhig } from '@/lib/persistenz/gesetz/gesetz.index';

const WARTE_TIMEOUT_MS = 30_000;

let mobileMeldungGeplant = false;
const mobileEmpfaenger = new Set<() => void>();

export function beiNeuenMobilenMarkierungskonflikten(empfangen: () => void): () => void {
  mobileEmpfaenger.add(empfangen);
  return () => mobileEmpfaenger.delete(empfangen);
}

/** Prüft das aktuelle Kettenende und den Speicherbatch gemeinsam. Ein noch
 * laufender Batch kann weitere Prüfungen einreihen. Der Warteauftrag läuft
 * neben der Prüfkette, damit kein Prüflauf auf sein eigenes Ende wartet. */
export function planeFensterOeffnen(holeAktuelleKette: () => Promise<void>): void {
  void (async () => {
    const start = Date.now();
    const mobil = await istMobilePlattform();
    if (mobil && mobileMeldungGeplant) return;
    if (mobil) mobileMeldungGeplant = true;
    for (;;) {
      const referenz = holeAktuelleKette();
      await referenz;
      const ruhig = istSpeicherBatchRuhig() && referenz === holeAktuelleKette();
      if (ruhig || (!mobil && Date.now() - start > WARTE_TIMEOUT_MS)) break;
      // Kurze Pause, damit ein GERADE erst gestarteter Speichervorgang bzw.
      // ein GERADE erst geplanter Nachlauf-Timer Gelegenheit hat, sich in
      // laufendeSpeichervorgaenge/nachlaufTimer bzw. der pruefungsKette
      // niederzuschlagen, bevor der nächste Durchlauf erneut prüft.
      await new Promise((r) => setTimeout(r, 50));
    }
    if (mobil) {
      mobileMeldungGeplant = false;
      mobileEmpfaenger.forEach((empfangen) => empfangen());
    } else await oeffneDesktopKonfliktfenster();
  })();
}

// Öffnet (best-effort) das eigenständige Markierungskonflikte-Fenster –
// Singleton mit festem Label (siehe fenster.rs:
// markierungskonflikte_fenster_oeffnen), holt sich seine Daten beim Öffnen
// selbst über ladeMarkierungskonflikteFuerAnzeige() (kein Kontext-Transfer
// nötig, anders als beim Verweismarkierung-/Kommentar-Fenster).
async function oeffneDesktopKonfliktfenster(): Promise<void> {
  try {
    await rufeBefehl('markierungskonflikte_fenster_oeffnen');
  } catch {
    // nicht in Tauri-Umgebung – kein Fehler.
  }
}
