// verweisdiagnoseDateien.ts
// Indexiert echte Arbeitsdateien anhand ihrer vollständigen Gesetzesreferenz.
import { createHash } from 'node:crypto';
import { lstat, readFile, readdir } from 'node:fs/promises';
import { join } from 'node:path';
import { SaxesParser } from 'saxes';
import { parseGesetzesXML } from '@/lib/darstellung/darstellung.index';
import {
  gesetzesreferenzSchluessel,
  istGleichesGesetz,
  istGueltigerNormgeber,
  referenzVon,
} from '@/lib/domain/gesetz/gesetzesreferenz';
import type { GesetzDarstellung, Gesetzesreferenz } from '@/lib/domain/gesetz/gesetzTypes';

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

async function ordneDateienZu(
  repository: string,
  pfad: string,
  normgeber: string,
  dateifehler: { pfad: string; meldung: string }[],
) {
  const gruppen = new Map<string, { referenz: Gesetzesreferenz; dateien: Dateistand[] }>();
  if (!(await istVerzeichnis(join(repository, pfad)))) return gruppen;
  const dateien = await readdir(join(repository, pfad), { withFileTypes: true });
  for (const datei of dateien.sort((a, b) => a.name.localeCompare(b.name, 'de'))) {
    if (!datei.name.endsWith('.xml')) continue;
    const dateipfad = `${pfad}/${datei.name}`;
    try {
      if (!datei.isFile()) throw new Error('Keine reguläre XML-Datei.');
      const kurztitel = decodeURIComponent(datei.name.slice(0, -4));
      if (!kurztitel.trim()) throw new Error('Leerer Kurztitel im Dateinamen.');
      const referenz = { normgeber, kurztitel };
      const key = gesetzesreferenzSchluessel(referenz);
      const gruppe = gruppen.get(key) ?? { referenz, dateien: [] };
      gruppe.dateien.push({ pfad: dateipfad });
      gruppen.set(key, gruppe);
    } catch (fehler) {
      dateifehler.push({ pfad: dateipfad, meldung: String(fehler) });
    }
  }
  return gruppen;
}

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
  const ordner = await readdir(join(repository, basis), { withFileTypes: true });
  for (const { name: normgeber } of ordner.sort((a, b) => a.name.localeCompare(b.name, 'de'))) {
    if (!istGueltigerNormgeber(normgeber)) continue;
    const pfad = `${basis}/${normgeber}`;
    try {
      const gruppen = await ordneDateienZu(repository, pfad, normgeber, dateifehler);
      for (const [key, { referenz, dateien }] of gruppen) {
        nachReferenz.set(key, await leseGesetz(repository, referenz, dateien));
      }
    } catch (fehler) {
      dateifehler.push({ pfad, meldung: String(fehler) });
    }
  }
  return { nachReferenz, dateifehler };
}
