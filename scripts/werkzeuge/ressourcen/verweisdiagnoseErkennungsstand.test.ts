// verweisdiagnoseErkennungsstand.test.ts
// Der Erkennungsstand folgt den tatsächlichen Importen der Verweiserkennung.
import { appendFile, cp, mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { expect, it } from 'vitest';
import { ermittleErkennungsdateien, hashErkennung } from './verweisdiagnoseErkennungsstand';

const wurzel = process.cwd();

it('erfasst die transitiven Produktivdateien der Verweiserkennung samt Aliasbestand', async () => {
  const dateien = await ermittleErkennungsdateien(wurzel);
  expect(dateien).toEqual(
    expect.arrayContaining([
      'src/lib/domain/verweiserkennung/verweiserkennung.index.ts',
      'src/lib/domain/verweiserkennung/normgrammatik.tokenizer.ts',
      'src/lib/domain/gesetz/kurztitelVergleich.ts',
      'src/lib/utils/roemischeZahlen.ts',
      'src/lib/darstellung/gesetzesXMLParser.inline.ts',
      'src/lib/domain/verweiserkennung/verweisaliase.xml',
    ]),
  );
  expect(dateien.every((datei) => datei.startsWith('src/'))).toBe(true);
  expect(dateien.some((datei) => /\.test\.|node_modules/.test(datei))).toBe(false);
  expect(dateien).toEqual([...dateien].sort());
});

it('ändert die Prüfsumme, wenn sich eine mittelbar importierte Datei ändert', async () => {
  const kopie = await mkdtemp(join(tmpdir(), 'lexlata-erkennungsstand-'));
  try {
    for (const datei of await ermittleErkennungsdateien(wurzel)) {
      await cp(join(wurzel, datei), join(kopie, datei));
    }
    const vorher = await hashErkennung(kopie);
    expect(vorher).toBe(await hashErkennung(wurzel));
    await appendFile(join(kopie, 'src/lib/domain/gesetz/kurztitelVergleich.ts'), '\n');
    expect(await hashErkennung(kopie)).not.toBe(vorher);
  } finally {
    await rm(kopie, { recursive: true, force: true });
  }
});
