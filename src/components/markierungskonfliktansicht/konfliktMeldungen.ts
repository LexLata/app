// konfliktMeldungen.ts
// Vorhandene lokale Meldungsflächen und Hauptfensterhinweise je Konfliktaktion.
import { erzeugeAktionsMeldungsSammlung } from '@/lib/domain/app/aktionsMeldung';
import { zeigeMeldungenNachZustaendigkeit } from '@/lib/banner/banner.index';
import type { AktionsMeldung } from '@/lib/domain/app/aktionsMeldung';
import {
  hinweisAusMeldungen,
  sendeHauptfensterHinweis,
} from '@/lib/plattform/fensterkommunikation/fensterkommunikation.index';

export { erzeugeAktionsMeldungsSammlung };

export async function schliesseKonfliktMeldungenAb(
  sammlung: ReturnType<typeof erzeugeAktionsMeldungsSammlung>,
  erfolgreich: boolean,
  gespeichert = false,
  mobil = false,
  beiOffenerPruefung?: () => void,
): Promise<string | null> {
  const abschluss = await sammlung.warteAufAbschluss(30_000);
  const meldungen: AktionsMeldung[] = [...sammlung.meldungen()];
  if (abschluss === 'wartefrist')
    meldungen.push({
      text: 'Die Prüfung auf Markierungskonflikte konnte nicht zuverlässig abgeschlossen werden. Bitte „Alle Markierungen neu prüfen“ ausführen.',
      typ: 'warnung',
      art: 'fehler',
      anlass: 'pruefabschluss',
      aenderungsstand: 'keine',
    });
  if (meldungen.some((m) => m.anlass === 'pruefabschluss')) beiOffenerPruefung?.();
  const lokaleFehler = meldungen.filter(
    (m) => m.art === 'fehler' && (!erfolgreich || (!gespeichert && m.aenderungsstand === 'keine')),
  );
  const hinweise = meldungen.filter((m) => !lokaleFehler.includes(m));
  const aufbereiteteHinweise = hinweise.map((m) =>
    gespeichert && m.anlass === 'pruefabschluss'
      ? {
          ...m,
          grund: 'konfliktpruefungOffen' as const,
          text: mobil
            ? 'Die Änderung wurde gespeichert. Die Prüfung auf Markierungskonflikte konnte jedoch nicht zuverlässig abgeschlossen werden. Bitte „Alle Markierungen neu prüfen“ ausführen.'
            : 'Die Änderung wurde gespeichert. Die Prüfung auf Markierungskonflikte konnte jedoch nicht zuverlässig abgeschlossen werden. Bitte im Markierungskonfliktfenster „Alle Markierungen neu prüfen“ ausführen.',
        }
      : m,
  );
  if (mobil) zeigeMeldungenNachZustaendigkeit(aufbereiteteHinweise);
  else {
    // Alle Meldungen der Aktion gemeinsam: ergibt im Hauptfenster genau ein Banner.
    const hinweis = hinweisAusMeldungen(aufbereiteteHinweise);
    if (hinweis) {
      try {
        await sendeHauptfensterHinweis(hinweis);
      } catch (fehler) {
        console.error('Konfliktaktionshinweis konnte nicht übergeben werden:', fehler);
      }
    }
  }
  return [...new Set(lokaleFehler.map((m) => m.text))].join(' ') || null;
}
