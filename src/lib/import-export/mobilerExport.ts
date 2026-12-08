// Übergibt vorbereitete Exportdateien über den nativen mobilen Dateiadapter.
import { nativeMeldung } from '@/lib/plattform/tauriHelpers';
import { rufeBefehl } from '@/lib/plattform/tauri-befehle/tauri-befehle.index';
import { strToU8 } from 'fflate';

const ABSCHNITTSGROESSE = 256 * 1024;
const MAX_DATEIGROESSE = 256 * 1024 * 1024;

export async function gibMobilenExportAus(name: string, inhalt: string | Uint8Array) {
  const aktion = await nativeMeldung(name, {
    title: 'Exportieren',
    buttons: { yes: 'Speichern', no: 'Teilen', cancel: 'Abbrechen' },
  });
  if (aktion !== 'Speichern' && aktion !== 'Teilen') return 'abgebrochen';

  const bytes = typeof inhalt === 'string' ? strToU8(inhalt) : inhalt;
  if (bytes.length > MAX_DATEIGROESSE) throw new Error('Die Exportdatei überschreitet 256 MiB.');
  const kennung = await rufeBefehl('mobiler_export_beginnen', { name });
  try {
    for (let offset = 0; offset < bytes.length; offset += ABSCHNITTSGROESSE) {
      const daten = Array.from(bytes.subarray(offset, offset + ABSCHNITTSGROESSE));
      await rufeBefehl('mobiler_export_schreiben', { kennung, daten });
    }
    const ergebnis = await rufeBefehl('mobiler_export_ausgeben', {
      kennung,
      ziel: aktion === 'Speichern' ? 'speichern' : 'teilen',
    });
    if (ergebnis.status === 'fehlgeschlagen') throw new Error(ergebnis.fehler);
    return ergebnis.status;
  } finally {
    await rufeBefehl('mobiler_export_verwerfen', { kennung }).catch((fehler: unknown) =>
      console.error('Export-Arbeitsdatei konnte nicht freigegeben werden:', fehler),
    );
  }
}
