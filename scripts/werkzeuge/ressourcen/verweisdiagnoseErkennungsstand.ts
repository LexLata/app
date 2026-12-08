// verweisdiagnoseErkennungsstand.ts
// Erkennungsstand der Verweisdiagnose aus den tatsächlich importierten Quelldateien.
import { readFile, stat } from 'node:fs/promises';
import { join, posix } from 'node:path';
import { sha256 } from './verweisdiagnoseDateien';

// Verweiserkennung und der Parser, mit dem die Diagnose die Arbeitsgesetze liest.
const EINSTIEGE = [
  'src/lib/domain/verweiserkennung/verweiserkennung.index.ts',
  'src/lib/darstellung/gesetzesXMLParser.ts',
];
// Vite bindet den Aliasbestand ohne import-Anweisung ein.
const ZUSATZDATEIEN = ['src/lib/domain/verweiserkennung/verweisaliase.xml'];
// Statische und dynamische Importe sowie Weiterreichungen (export … from).
const IMPORT = /(?:\bfrom\s*|\bimport\s*\(\s*|\bimport\s+)(['"])([^'"\n]+)\1/g;

async function istDatei(pfad: string): Promise<boolean> {
  return stat(pfad).then(
    (s) => s.isFile(),
    () => false,
  );
}

/** Löst relative und @/-Importe auf Produktivdateien unter src/ auf; Pakete entfallen. */
async function loeseAuf(wurzel: string, von: string, ziel: string): Promise<string | undefined> {
  const basis = ziel.startsWith('@/')
    ? posix.join('src', ziel.slice(2))
    : ziel.startsWith('.')
      ? posix.join(posix.dirname(von), ziel)
      : undefined;
  if (!basis?.startsWith('src/')) return undefined;
  for (const kandidat of [basis, `${basis}.ts`, `${basis}.tsx`, `${basis}/index.ts`]) {
    if (!/\.tsx?$/.test(kandidat) || /\.test\.tsx?$/.test(kandidat)) continue;
    if (await istDatei(join(wurzel, kandidat))) return kandidat;
  }
  return undefined;
}

/** Repositoryrelative, sortierte Dateien, von denen die Verweiserkennung abhängt. */
export async function ermittleErkennungsdateien(wurzel: string): Promise<string[]> {
  const gefunden = new Set<string>();
  const offen = [...EINSTIEGE];
  for (let datei = offen.pop(); datei !== undefined; datei = offen.pop()) {
    if (gefunden.has(datei)) continue;
    gefunden.add(datei);
    const quelltext = await readFile(join(wurzel, datei), 'utf8');
    for (const [, , ziel] of quelltext.matchAll(IMPORT)) {
      const pfad = ziel && (await loeseAuf(wurzel, datei, ziel));
      if (pfad && !gefunden.has(pfad)) offen.push(pfad);
    }
  }
  return [...gefunden, ...ZUSATZDATEIEN].sort();
}

/** Prüfsumme über Pfad und Inhalt aller Erkennungsdateien. */
export async function hashErkennung(wurzel: string): Promise<string> {
  const dateien = await ermittleErkennungsdateien(wurzel);
  const sha256JeDatei = await Promise.all(
    dateien.map(async (datei) => [datei, sha256(await readFile(join(wurzel, datei)))]),
  );
  return sha256(JSON.stringify(sha256JeDatei));
}
