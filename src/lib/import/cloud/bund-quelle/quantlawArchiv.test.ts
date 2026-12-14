// Prüft die Bestätigung des QuantLaw-Archivierungsbeginns aus Protokoll und Commit-Metadaten.
import { expect, it } from 'vitest';
import { bestaetigeArchivierungsbeginn } from './quantlawArchiv';

const protokoll = '- 2026-12-12T04:02:05\n- 2026-12-13T04:01:41\n';
const commit = {
  commit: 'a'.repeat(40),
  autordatum: '2026-12-13T04:01:41-05:30',
  committerdatum: '2026-12-13T04:03:00-05:30',
  nachricht: 'scrape 2026-12-13T04:01:41',
};
const jetzt = new Date('2026-12-13T12:00:00Z');

it('bildet UTC aus dem Offset des Commits, nicht aus der Rechnerzeitzone', () => {
  expect(bestaetigeArchivierungsbeginn(protokoll, commit, jetzt).toISOString()).toBe(
    '2026-12-13T09:31:41.000Z',
  );
  expect(
    bestaetigeArchivierungsbeginn(
      protokoll,
      { ...commit, autordatum: '2026-12-13T04:01:41Z', committerdatum: '2026-12-13T04:01:41Z' },
      jetzt,
    ).toISOString(),
  ).toBe('2026-12-13T04:01:41.000Z');
});

interface Abweichung extends Partial<typeof commit> {
  protokoll?: string;
  jetzt?: Date;
}

it.each<[string, Abweichung]>([
  ['fehlender Protokolleintrag', { protokoll: '' }],
  ['ungültiger Protokolleintrag', { protokoll: '- gestern\n' }],
  ['widersprüchliche Nachricht', { nachricht: 'scrape 2026-12-13T04:01:40' }],
  ['widersprüchliches Autordatum', { autordatum: '2026-12-13T04:01:42-05:30' }],
  ['Autordatum ohne Offset', { autordatum: '2026-12-13T04:01:41' }],
  ['Committerdatum vor Autordatum', { committerdatum: '2026-12-13T04:01:40-05:30' }],
  ['Committerdatum in der Zukunft', { committerdatum: '2026-12-14T04:01:40-05:30' }],
  ['Archivierungsbeginn in der Zukunft', { jetzt: new Date('2026-12-13T09:00:00Z') }],
  ['Archiv älter als 72 Stunden', { jetzt: new Date('2026-12-16T09:31:42Z') }],
])('bestätigt nichts bei %s', (_fall, abweichung) => {
  const { protokoll: p = protokoll, jetzt: j = jetzt, ...felder } = abweichung;
  expect(() => bestaetigeArchivierungsbeginn(p, { ...commit, ...felder }, j)).toThrow(
    'Archivierungsbeginn nicht bestätigt',
  );
});

it('lässt genau 72 Stunden alten Archivstand zu', () => {
  expect(
    bestaetigeArchivierungsbeginn(protokoll, commit, new Date('2026-12-16T09:31:41Z')),
  ).toEqual(new Date('2026-12-13T09:31:41Z'));
});
