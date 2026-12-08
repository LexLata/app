// volltextIndexMessung.test.ts
// Offline-Messung für den Volltext-Indexaufbau mit synthetischem Bestand.
// Öffnen, Laden und Rendern des Öffnen-Overlays misst die Desktop-Messung
// (desktop/components/hauptfenster/oeffnen-overlay/oeffnenMessung.test.ts).
import { expect, it } from 'vitest';
import { mkdir, writeFile } from 'node:fs/promises';
import { cpus, platform, arch, totalmem } from 'node:os';
import { erzeugeSuchmessungBestand } from '@/test/import/suchmessungBestand';
import { baueSuchIndexFuerGesetz } from './volltextsucheLogik';

async function messeVolltextIndex(gesetzeAnzahl: number) {
  const voll = process.env.LEXLATA_MESSUNG === 'voll';
  const gesetze = voll ? gesetzeAnzahl : 30;
  const bestand = erzeugeSuchmessungBestand({ gesetze, bund: 0, bw: 0, eu: 0 });
  const volltextStart = performance.now();
  const volltext = bestand.gesetze.flatMap(baueSuchIndexFuerGesetz);
  const volltextIndexaufbau = {
    ms: performance.now() - volltextStart,
    eintraege: volltext.length,
  };
  expect(volltext.length).toBe(
    bestand.gesetze.reduce((n, g) => n + g.elemente.filter((e) => e.typ === 'norm').length, 0),
  );
  await mkdir('.reports', { recursive: true });
  await writeFile(
    voll
      ? `.reports/volltext-index-messung-${gesetzeAnzahl}.json`
      : '.reports/volltext-index-messung.json',
    JSON.stringify(
      {
        modus: voll ? 'voll' : 'rauchtest',
        zeitpunkt: new Date().toISOString(),
        rechner: {
          system: platform(),
          architektur: arch(),
          cpu: cpus()[0]?.model,
          logischeKerne: cpus().length,
          arbeitsspeicherBytes: totalmem(),
          node: process.version,
        },
        annahmen: 'Synthetischer Bestand wie die Öffnen-Messung; Offline ohne WebView/Tauri.',
        gesetze,
        volltextIndexaufbau,
      },
      null,
      2,
    ),
  );
}

it.each(process.env.LEXLATA_MESSUNG === 'voll' ? [28, 500] : [30])(
  'misst den Volltext-Indexaufbau mit %i Gesetzen ohne Zeitgrenzwerte',
  messeVolltextIndex,
  120000,
);
