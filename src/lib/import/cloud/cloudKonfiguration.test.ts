// Prüft die aus der Cloud-Konfiguration abgeleiteten Normgeber für beide Schalterstellungen.
import { expect, it } from 'vitest';
import { IMPORTINDEX_KATEGORIEN } from '@/lib/domain/gesetz/normgeber';
import {
  aktiveCloudNormgeber,
  CLOUD_KONFIGURATION,
  cloudKonfigurationsauskunft,
  vorgeseheneNormgeber,
} from './cloudKonfiguration';

const aktiviert = { ...CLOUD_KONFIGURATION, landesrechtAktiv: true };

it('deaktiviert Landesrecht standardmäßig, ohne die App-Importindex-Kategorien zu verändern', () => {
  expect(CLOUD_KONFIGURATION.landesrechtAktiv).toBe(false);
  expect(aktiveCloudNormgeber()).toEqual(['de-bund', 'eu']);
  expect(IMPORTINDEX_KATEGORIEN).toEqual(['de-bund', 'de-bw', 'eu']);
});

it.each([
  ['gesetze', false, false, ['de-bund', 'eu']],
  ['importindizes', false, false, ['de-bund', 'eu']],
  ['importindizes', true, false, ['de-bund']],
  ['gesetze', false, true, ['de-bund', 'de-bw', 'eu']],
  ['importindizes', false, true, ['de-bund', 'de-bw', 'eu']],
  ['importindizes', true, true, ['de-bund']],
] as const)(
  'sieht für %s (nur Bund: %s, Landesrecht aktiv: %s) die passenden Normgeber vor',
  (workflow, nurBund, landesrechtAktiv, erwartet) => {
    const konfiguration = { ...CLOUD_KONFIGURATION, landesrechtAktiv };
    expect(vorgeseheneNormgeber(workflow, nurBund, konfiguration)).toEqual(erwartet);
    expect(cloudKonfigurationsauskunft(workflow, nurBund, konfiguration)).toMatchObject({
      landesrechtAktiv,
      vorgeseheneNormgeber: erwartet,
      browser: erwartet.some((normgeber) => normgeber === 'de-bw'),
    });
  },
);

it('nennt die Datenquellen aller Normgeber auch bei aktiviertem Landesrecht', () => {
  expect(cloudKonfigurationsauskunft('gesetze', false, aktiviert).datenquellen).toEqual({
    'de-bund': 'quantlaw',
    'de-bw': 'landesrecht-bw',
    eu: 'eur-lex',
  });
});
