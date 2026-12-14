// verweisdiagnoseDateien.ts
// Liest echtes GesetzesXML anhand seiner vollständigen Gesetzesreferenz für die Verweisdiagnose.
import { createHash } from 'node:crypto';
import { lstat, readFile } from 'node:fs/promises';
import { join, relative, sep } from 'node:path';
import { SaxesParser } from 'saxes';
import { parseGesetzesXML } from '@/lib/darstellung/darstellung.index';
import { istGleichesGesetz, referenzVon } from '@/lib/domain/gesetz/gesetzesreferenz';
import type { GesetzDarstellung, Gesetzesreferenz } from '@/lib/domain/gesetz/gesetzTypes';
import { IMPORTINDEX_KATEGORIEN } from '@/lib/domain/gesetz/normgeber';
import { liesGesetzesxmlBestand } from '@/../scripts/werkzeuge/entwicklerlauf/gesetzeArbeitsbestand';

export const sha256 = (daten: string | Buffer) => createHash('sha256').update(daten).digest('hex');

export async function istVerzeichnis(pfad: string): Promise<boolean> {
  const stat = await lstat(pfad).catch((fehler: NodeJS.ErrnoException) => {
    if (fehler.code !== 'ENOENT') throw fehler;
  });
  if (!stat) return false;
  if (!stat.isDirectory()) throw new Error(`Kein echtes Verzeichnis: ${pfad}`);
  return true;
}

type Dateistand = { pfad: string; sha256?: string };
type Gesetzesdatei = {
  referenz: Gesetzesreferenz;
  dateien: Dateistand[];
} & ({ gesetz: GesetzDarstellung } | { fehler: 'unlesbar' | 'mehrdeutig'; meldung: string });

async function leseGesetz(
  repository: string,
  referenz: Gesetzesreferenz,
  dateien: Dateistand[],
): Promise<Gesetzesdatei> {
  const [datei] = dateien;
  if (!datei || dateien.length > 1) {
    return {
      referenz,
      dateien,
      fehler: 'mehrdeutig',
      meldung: 'Mehrere Dateien zur selben Gesetzesreferenz.',
    };
  }
  try {
    const daten = await readFile(join(repository, datei.pfad));
    datei.sha256 = sha256(daten);
    const xml = new TextDecoder('utf-8', { fatal: true }).decode(daten);
    new SaxesParser({ xmlns: true }).write(xml).close();
    const gesetz = parseGesetzesXML(xml);
    if (!gesetz) throw new Error('Das GesetzesXML ist für den Darstellungsparser nicht lesbar.');
    if (!istGleichesGesetz(gesetz, referenz)) {
      throw new Error('Die Gesetzesreferenz im XML weicht vom Dateipfad ab.');
    }
    return { referenz: referenzVon(gesetz), dateien, gesetz };
  } catch (fehler) {
    return {
      referenz,
      dateien,
      fehler: 'unlesbar',
      meldung: fehler instanceof Error ? fehler.message : String(fehler),
    };
  }
}

/**
 * Indexiert das GesetzesXML aller unterstützten Normgeber (auch außerhalb der Auswahl, als Verweisziele)
 * mit der zentralen Dateizuordnung aus `gesetzeArbeitsbestand.ts`.
 */
export async function indexiereArbeitsgesetze(repository: string) {
  const basis = 'arbeitsdaten/gesetzesxml';
  const dateifehler: { pfad: string; meldung: string }[] = [];
  const nachReferenz = new Map<string, Gesetzesdatei>();
  if (
    !(await istVerzeichnis(join(repository, 'arbeitsdaten'))) ||
    !(await istVerzeichnis(join(repository, basis)))
  ) {
    dateifehler.push({ pfad: basis, meldung: 'Verzeichnis mit gespeichertem GesetzesXML fehlt.' });
    return { nachReferenz, dateifehler };
  }
  const relativ = (pfad: string) => relative(repository, pfad).split(sep).join('/');
  for (const normgeber of IMPORTINDEX_KATEGORIEN) {
    try {
      const bestand = liesGesetzesxmlBestand(repository, normgeber);
      for (const { pfad, grund } of bestand.ungeeignet)
        dateifehler.push({ pfad: relativ(pfad), meldung: grund });
      for (const [key, { referenz, dateien }] of bestand.gesetze) {
        const staende = dateien.map((pfad) => ({ pfad: relativ(pfad) }));
        nachReferenz.set(key, await leseGesetz(repository, referenz, staende));
      }
    } catch (fehler) {
      dateifehler.push({ pfad: `${basis}/${normgeber}`, meldung: String(fehler) });
    }
  }
  return { nachReferenz, dateifehler };
}
