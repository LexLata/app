// Prüft den fachlichen Hinweis zum offenen Konfliktprüfabschluss je Oberfläche.
import { expect, it } from 'vitest';
import { ergaenzeMarkierungsHinweise } from './markierungsformulare.index';
import type { AktionsMeldung } from '@/lib/domain/app/aktionsMeldung';

it('meldet den offenen Prüfabschluss mobil und verweist am Desktop auf das Konfliktfenster', () => {
  const meldungen: AktionsMeldung[] = [
    {
      text: 'Prüfabschluss offen.',
      art: 'hinweis',
      typ: 'warnung',
      anlass: 'pruefabschluss',
      aenderungsstand: 'vollstaendig',
    },
  ];
  const abschluss = 'Der Verweis wurde gespeichert.';
  expect(ergaenzeMarkierungsHinweise(meldungen, abschluss, true, 'mobile')[0]).toMatchObject({
    grund: 'konfliktpruefungOffen',
    text: `${abschluss} Die Prüfung auf Markierungskonflikte konnte jedoch nicht zuverlässig abgeschlossen werden.`,
  });
  expect(ergaenzeMarkierungsHinweise(meldungen, abschluss, true, 'desktop')[0]?.text).toContain(
    'Bitte im Markierungskonfliktfenster „Alle Markierungen neu prüfen“ ausführen.',
  );
});
