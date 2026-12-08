// markierungsHinweise.ts
// Flüchtige Hinweise beider Markierungsformulare vor Fensterabschluss übergeben.
import type { AktionsMeldung } from '@/lib/domain/app/aktionsMeldung';
import {
  hinweisAusMeldungen,
  sendeHauptfensterHinweis,
} from '@/lib/plattform/fensterkommunikation/fensterkommunikation.index';

import { KONFLIKTPRUEFUNG_DESKTOP } from './markierungsFolgelauf';

/** Ergänzt Abschlusskontext bei Fehlern und bei offenen Konfliktprüfungen. */
export function ergaenzeMarkierungsHinweise(
  meldungen: AktionsMeldung[],
  ersterSatz: string,
  abgeschlossen: boolean,
  plattform: 'mobile' | 'desktop',
): AktionsMeldung[] {
  const handlungsanweisung = plattform === 'desktop' ? KONFLIKTPRUEFUNG_DESKTOP : '';
  return meldungen.map((meldung) => ({
    ...meldung,
    text:
      meldung.anlass === 'pruefabschluss'
        ? `${ersterSatz} Die Prüfung auf Markierungskonflikte konnte jedoch nicht zuverlässig abgeschlossen werden.${handlungsanweisung}`
        : abgeschlossen && meldung.art === 'fehler'
          ? `${ersterSatz} Beim Laden der Quelldateien wurde gemeldet: ${meldung.text}`
          : meldung.text,
    grund: meldung.anlass === 'pruefabschluss' ? 'konfliktpruefungOffen' : meldung.grund,
  }));
}

export async function uebergebeMarkierungsFensterHinweise(
  meldungen: AktionsMeldung[],
  oeffner: string,
  ersterSatz: string,
  abgeschlossen: boolean,
  diagnose: string,
) {
  // Alle Meldungen gemeinsam: ergibt im Hauptfenster genau ein Banner.
  const hinweis = hinweisAusMeldungen(
    ergaenzeMarkierungsHinweise(meldungen, ersterSatz, abgeschlossen, 'desktop'),
  );
  if (!hinweis) return;
  try {
    await sendeHauptfensterHinweis(hinweis, oeffner);
  } catch (fehler) {
    // Hinweistransport ändert weder Ausgangsstellenprüfung noch Eingaben.
    console.error(diagnose, fehler);
  }
}
