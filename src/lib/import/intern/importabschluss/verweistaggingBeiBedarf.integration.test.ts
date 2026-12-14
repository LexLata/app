// Verweiserkennung über die öffentliche Importabschlussfassade; nur native Datei-/Tauri-Grenzen ersetzt.
import { it, expect } from 'vitest';
import { suchverzeichnisNativ, xml } from '@/test/suchverzeichnis/suchverzeichnisNativeAttrappe';
import { warteAufSpeicherBatchAbschluss } from '@/lib/persistenz/gesetz/gesetz.index';
it('taggt unabhängig vom Suchverzeichnis vor und nach einem Datei-Import', async () => {
  const { gleicheSuchverzeichnisAb, leseSuchverzeichnis } =
    await import('@/lib/persistenz/gesetz/gesetz.index');
  const { mitGesetzDateiImport } = await import('@/lib/import/gesetzesimport/gesetzesimport.index');
  const { taggeGesetzesXML } =
    await import('@/lib/import/intern/importabschluss/importabschluss.index');
  suchverzeichnisNativ.dateien.set('gesetze/Probe_de-bund.xml', xml);
  suchverzeichnisNativ.dateien.set('gesetze/Fremd_de-bund.xml', xml.replaceAll('Probe', 'Fremd'));
  await gleicheSuchverzeichnisAb();
  suchverzeichnisNativ.lesen.mockClear();
  const neu = xml.replaceAll('Probe', 'Neu').replace('Inhalt', 'Siehe § 1 Probe.');
  const getaggt = await taggeGesetzesXML(neu, 'Neu', 'de-bund');
  expect(getaggt).toContain('<verweis norm="§ 1">');
  expect(getaggt).not.toContain('gesetz="Probe"');
  erwarteKeineBestandszugriffe();
  const vorher = suchverzeichnisNativ.invoke.getMockImplementation();
  if (!vorher) throw Error('Native Ausgangsattrappe fehlt');
  suchverzeichnisNativ.invoke.mockImplementation(async (name, args) =>
    name === 'gesetz_vorgangs_sperre_versuchen_zu_erhalten' ? true : vorher(name, args),
  );
  expect(
    await mitGesetzDateiImport((importiereDatei) => importiereDatei('kanonisch-xml', neu)),
  ).toMatchObject({ art: 'neu' });
  await warteAufSpeicherBatchAbschluss();
  expect((await leseSuchverzeichnis()).eintraege).toContainEqual(
    expect.objectContaining({ kurztitel: 'Neu', normgeber: 'de-bund', status: 'in-ordnung' }),
  );
  suchverzeichnisNativ.lesen.mockClear();
  const danach = await taggeGesetzesXML(
    xml.replaceAll('Probe', 'Weiter').replace('Inhalt', 'Siehe § 1 Neu.'),
    'Weiter',
    'de-bund',
  );
  expect(danach).toContain('<verweis norm="§ 1">');
  expect(danach).not.toContain('gesetz="Neu"');
  erwarteKeineBestandszugriffe();
});

function erwarteKeineBestandszugriffe() {
  expect(
    suchverzeichnisNativ.lesen.mock.calls.filter(
      ([pfad]) => pfad === 'cache/suchverzeichnis.json' || pfad.startsWith('gesetze/'),
    ),
  ).toEqual([]);
}
