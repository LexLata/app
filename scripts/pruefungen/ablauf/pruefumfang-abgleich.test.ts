// pruefumfang-abgleich.test.ts
// Hält npm run vollpruefen (umfasst npm run pruefen) und den Pre-Commit deckungsgleich:
// Jede Prüfung läuft in beiden oder ist hier mit Grund nur einem Lauf zugeordnet.
// Die Website-Prüfung bindet der Prüflauf als eigenen Schritt ein; ihren Abgleich mit dem
// Hook hält website/scripts/hook-abgleich.test.ts (Website darf nichts aus scripts/ importieren).
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { pruefskripteAuswaehlen, pruefungenPlanen } from './pruefen.mjs';

const hook = readFileSync(new URL('../../../.husky/pre-commit', import.meta.url), 'utf8');
const { scripts } = JSON.parse(
  readFileSync(new URL('../../../package.json', import.meta.url), 'utf8'),
) as { scripts: Record<string, string> };

/** Prüfname im Hook (Abbruchmarker) → gleichwertige npm-Prüfung oder Grund ohne Gegenstück. */
const HOOK_PRUEFUNGEN: Record<string, { skript: string } | { nurCommit: string }> = {
  gitleaks: { nurCommit: 'prüft nur den Commit-Inhalt auf Geheimnisse' },
  'lint-staged': {
    nurCommit:
      'ESLint, Prettier und betroffene Tests nur für vorgemerkte Dateien; vollständig in pruefen:lint-voll und pruefen:tests',
  },
  'pfad-kleinschreibung': { skript: 'pruefen:pfade' },
  kopfkommentare: { skript: 'pruefen:kopfkommentare' },
  'doppelte-dateinamen': { skript: 'pruefen:dateinamen' },
  doku: { skript: 'pruefen:doku' },
  version: { skript: 'pruefen:version' },
  drittlizenzen: { skript: 'pruefen:drittlizenzen' },
  'ressourcen-schemaversion': { skript: 'pruefen:ressourcen-schemaversion' },
  zeilenlimit: { skript: 'pruefen:zeilenlimit' },
  unterdrueckungen: { skript: 'pruefen:unterdrueckungen' },
  'lockfile-lint': { skript: 'pruefen:lockfile' },
  'lockfile-lint-website': { skript: 'pruefen:lockfile-website' },
  'dependency-cruiser': { skript: 'pruefen:modulgrenzen' },
  modulzyklen: { skript: 'pruefen:modulzyklen' },
  'modulgrenzen-attrappen': { skript: 'pruefen:modulgrenzen-attrappen' },
  'architektur-regeln': { nurCommit: 'Auswahl aus pruefen:tests bei Regeländerung' },
  'textanzeige-regeln': { nurCommit: 'Auswahl aus pruefen:tests bei Regeländerung' },
  'interface-weiterreichen': {
    nurCommit: 'Auswahl aus pruefen:tests und pruefen:lint-voll bei Regeländerung',
  },
  'textanzeige-ausnahmen': { skript: 'pruefen:textanzeige-ausnahmen' },
  typen: { skript: 'pruefen:typen' },
  'interface-namen': { skript: 'pruefen:interface-namen' },
  exportnamen: { skript: 'pruefen:exportnamen' },
  weiterreichen: { skript: 'pruefen:weiterreichen' },
  typzusagen: { skript: 'pruefen:typzusagen' },
  checkbox: { skript: 'pruefen:checkbox' },
  'knip-unterdrueckung': { skript: 'pruefen:knip-unterdrueckung' },
  jscpd: { skript: 'pruefen:duplikate' },
  knip: { skript: 'pruefen:knip' },
  'ungenutzter-app-code': { skript: 'pruefen:ungenutzter-app-code' },
  'Rust-AppData-Guard': { skript: 'pruefen:rust-appdata' },
  'cargo test': { skript: 'pruefen:rust' },
  'cargo clippy': { skript: 'pruefen:rust-clippy' },
  'website-abhaengigkeiten': {
    nurCommit: 'Website-Prüfschritt; Abgleich in website/scripts/hook-abgleich.test.ts',
  },
  'website-typen': {
    nurCommit: 'Website-Prüfschritt; Abgleich in website/scripts/hook-abgleich.test.ts',
  },
  // Auch bei App-Commits: App-Quellen dürfen nichts aus website/ importieren.
  'website-grenzen': { skript: 'pruefen:website-grenzen' },
  'website-build-produktion': {
    nurCommit: 'Website-Prüfschritt; Abgleich in website/scripts/hook-abgleich.test.ts',
  },
  'website-artefakt-produktion': {
    nurCommit: 'Website-Prüfschritt; Abgleich in website/scripts/hook-abgleich.test.ts',
  },
  'website-build': {
    nurCommit: 'Website-Prüfschritt; Abgleich in website/scripts/hook-abgleich.test.ts',
  },
  'website-artefakt': {
    nurCommit: 'Website-Prüfschritt; Abgleich in website/scripts/hook-abgleich.test.ts',
  },
};

/**
 * Prüfungen nur in npm run pruefen/vollpruefen, mit Grund. Laufzeiten gemessen
 * am 25.11.2026 auf dem Entwicklungsrechner (Apple Silicon).
 */
const NUR_PRUEFLAUF: Record<string, string> = {
  'pruefen:ios-kompatibilitaet': 'statischer Plattformabgleich im regulären Prüflauf',
  'pruefen:format': 'etwa 2 s; im Commit formatiert lint-staged die vorgemerkten Dateien',
  'pruefen:tests': 'etwa 105 s; im Commit nur betroffene Tests über lint-staged',
  'pruefen:ordnergroesse': 'nur Hinweis ohne Fehlerfolge; kein zusätzlicher Pre-Commit-Schritt',
  'pruefen:skriptstruktur': 'ohne Auftrag kein zusätzlicher Pre-Commit-Schritt',
  'pruefen:lint-voll': 'etwa 27 s; im Commit nur vorgemerkte Dateien über lint-staged',
};

function hookPruefnamen(): string[] {
  const namen = [
    ...hook.matchAll(/(?:pruefe_still|stoppe_mit_marker) "([^"$]+)"/g),
    ...hook.matchAll(/Commit abgebrochen: ([^"$\n]+)"/g),
  ].map((treffer) => treffer[1]);
  return [...new Set(namen)];
}

describe('Abgleich von Prüflauf und Pre-Commit', () => {
  it('ordnet jede Prüfung des Hooks zu', () => {
    const ohneZuordnung = hookPruefnamen().filter((name) => !(name in HOOK_PRUEFUNGEN));
    expect(ohneZuordnung, 'Hook-Prüfung ohne Eintrag in HOOK_PRUEFUNGEN').toEqual([]);
  });

  it('enthält keine überholten Zuordnungen', () => {
    const namen = hookPruefnamen();
    expect(Object.keys(HOOK_PRUEFUNGEN).filter((name) => !namen.includes(name))).toEqual([]);
    expect(Object.keys(NUR_PRUEFLAUF).filter((name) => !(name in scripts))).toEqual([]);
  });

  it('ruft im Hook den Befehl der zugeordneten npm-Prüfung auf', () => {
    const abweichend = Object.entries(HOOK_PRUEFUNGEN).flatMap(([name, eintrag]) =>
      'skript' in eintrag && !hook.includes(scripts[eintrag.skript] ?? `<${eintrag.skript} fehlt>`)
        ? [`${name} → ${eintrag.skript}`]
        : [],
    );
    expect(abweichend).toEqual([]);
  });

  it('führt jede Prüfung der Vollprüfung auch im Hook aus oder begründet die Ausnahme', () => {
    const imHook = new Set(
      Object.values(HOOK_PRUEFUNGEN).flatMap((eintrag) =>
        'skript' in eintrag ? [eintrag.skript] : [],
      ),
    );
    const offen = pruefskripteAuswaehlen(scripts, { voll: true }).filter(
      (name: string) => !imHook.has(name) && !(name in NUR_PRUEFLAUF),
    );
    expect(offen, 'Prüfung in den Hook aufnehmen oder in NUR_PRUEFLAUF begründen').toEqual([]);
    const doppelt = Object.keys(NUR_PRUEFLAUF).filter((name) => imHook.has(name));
    expect(doppelt, 'läuft im Hook, steht aber in NUR_PRUEFLAUF').toEqual([]);
  });
});

describe('Einbindung der Website-Prüfung', () => {
  it('bindet die Website-Prüfung in den Prüflauf ein', () => {
    const schritte = pruefungenPlanen([], { npmPfad: 'npm', website: 'bereit' }) as {
      args?: string[];
    }[];
    expect(
      schritte.some((schritt) => schritt.args?.join(' ').endsWith('--prefix website run pruefen')),
      'Root-Prüflauf ruft npm --prefix website run pruefen nicht auf',
    ).toBe(true);
  });
});
