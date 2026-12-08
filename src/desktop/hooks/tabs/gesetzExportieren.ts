// Exportiert ein Gesetz über seine Referenz am nativen Datei-Dialog.
import type { Gesetzesreferenz } from '@/lib/domain/gesetz/gesetzTypes';
import { referenzVon } from '@/lib/domain/gesetz/gesetzesreferenz';

/** Meldet fehlende Daten als Hinweis und Dialog- oder Schreibfehler als Fehlerbanner. */
export async function exportiereGesetz(gesetz: Gesetzesreferenz) {
  try {
    const { exportiere } = await import('@/lib/import-export/import-export.index');
    const ergebnis = await exportiere(new Set(['aktuellesGesetz']), {
      aktuellesGesetz: referenzVon(gesetz),
    });
    if (ergebnis === 'keineDaten') {
      const { zeigeBanner } = await import('@/lib/banner/banner.index');
      zeigeBanner({ art: 'bedienhinweis', text: 'Für dieses Gesetz liegen keine Daten vor.' });
    }
  } catch (fehler) {
    console.error('Datei konnte nicht exportiert werden:', fehler);
    const { zeigeBanner } = await import('@/lib/banner/banner.index');
    zeigeBanner({
      art: 'systemfehler',
      text: 'Die Datei konnte nicht exportiert werden.',
      typ: 'fehler',
    });
  }
}
