// europaVerzeichnis.ts
// Bundle-Verzeichnis unabhängig von EU-Formatkonvertierung lesen; Teilfehler bewahren.
import { NORMGEBER_EU } from '@/lib/domain/gesetz/normgeber';
import { readTextFile } from '@tauri-apps/plugin-fs';
import { ressourcenPfad as resolveResource } from '@/lib/plattform/dateipfade';
import { leseKuratierteListe } from './europaKuratiert';
import { liesPflichtNormgeber } from '@/lib/domain/gesetz/gesetzesreferenz';
import { SaxesParser } from 'saxes';
import type { ImportindexSucheEintrag } from './importindexVertrag.types';
import type { VerzeichnisErgebnis } from './importindexVertrag.types';

const EUROPA_ORDNER = 'resources/europa';

/** Mitgelieferte Gesetzesdateien (XML) in src-tauri/resources/europa. Feste Liste,
 *  weil Ressourcenordner auf Android (APK-Assets) nicht auflistbar sind; bei neuen
 *  oder entfernten XML-Dateien hier pflegen. Abgleich mit dem Ordner:
 *  scripts/pruefungen/plattform/europa-dateiliste.test.ts. */
const MITGELIEFERTE_EUROPA_DATEIEN: readonly string[] = ['EMRK_europarat.xml'];

function leseTitel(xml: string): { kurztitel: string; langtitel: string; normgeber: string } {
  const parser = new SaxesParser();
  const pfad: string[] = [];
  let kurztitel = '';
  let langtitel = '';
  let root = '';
  let normgeber = '';
  parser.on('error', (fehler) => {
    throw fehler;
  });
  parser.on('opentag', (tag) => {
    if (pfad.length === 0) root = tag.name;
    pfad.push(tag.name);
  });
  const text = (inhalt: string) => {
    if (pfad.join('/') === 'gesetz/infos/normgeber') normgeber += inhalt;
    if (pfad.join('/') === 'gesetz/infos/kurztitel') kurztitel += inhalt;
    if (pfad.join('/') === 'gesetz/infos/langtitel') langtitel += inhalt;
  };
  parser.on('text', text);
  parser.on('cdata', text);
  parser.on('closetag', () => {
    pfad.pop();
  });
  // eslint-disable-next-line lexlata/textanzeige-verbindlich -- Keine Textanzeige: leseTitel liest Ressourcen-XML mit SaxesParser ohne DOM-Ausgabe; europaVerzeichnis.test.ts prüft Titel und Diagnosen.
  parser.write(xml).close();
  if (root !== 'gesetz' || !kurztitel.trim())
    throw new Error('Kein Gesetz mit lesbarem Kurztitel.');
  return {
    kurztitel: kurztitel.trim(),
    langtitel: langtitel.trim(),
    normgeber: liesPflichtNormgeber(normgeber || undefined),
  };
}

/** Mitgelieferte Dateien einzeln lesen; unlesbare Dateien sind Diagnosen. */
async function leseBundleVerzeichnis(
  leseRessource = async (pfad: string) => readTextFile(await resolveResource(pfad)),
): Promise<VerzeichnisErgebnis> {
  const ergebnis: VerzeichnisErgebnis = { eintraege: [], fehler: [] };
  for (const name of MITGELIEFERTE_EUROPA_DATEIEN) {
    try {
      const xml = await leseRessource(`${EUROPA_ORDNER}/${name}`);
      ergebnis.eintraege.push({ ...leseTitel(xml), abrufkennung: name });
    } catch (e) {
      ergebnis.fehler.push({
        quelle: NORMGEBER_EU,
        meldung: `Europa-Datei ${name} nicht verwendbar: ${String(e)}`,
      });
    }
  }
  return ergebnis;
}

/** Kuratierte CELEX-Angebote und die gebündelte EMRK gemeinsam lesen. */
export async function leseEuropaVerzeichnisMitDiagnosen(
  leseRessource?: (pfad: string) => Promise<string>,
): Promise<VerzeichnisErgebnis> {
  const [bundle, kuratiert] = await Promise.all([
    leseBundleVerzeichnis(leseRessource),
    leseKuratierteListe(leseRessource),
  ]);
  return fuehreEuropaAngeboteZusammen(bundle, kuratiert);
}

/** Bestehender Suchvertrag: verfügbare Einträge, auch bei Teilfehlern. */
export async function leseEuropaVerzeichnis(): Promise<ImportindexSucheEintrag[]> {
  return (await leseEuropaVerzeichnisMitDiagnosen()).eintraege;
}

/** Kuratierte Angebote und Bundle-Einträge samt Diagnosen zusammenführen. */
export function fuehreEuropaAngeboteZusammen(
  bundle: VerzeichnisErgebnis,
  kuratiert: VerzeichnisErgebnis,
): VerzeichnisErgebnis {
  return {
    eintraege: [...kuratiert.eintraege, ...bundle.eintraege],
    fehler: [...bundle.fehler, ...kuratiert.fehler],
  };
}
