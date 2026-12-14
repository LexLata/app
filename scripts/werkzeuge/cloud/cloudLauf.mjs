// CLI der Cloud-Läufe: liest Argumente ein und übergibt sie mit Browser-DOM an das Cloud-Modul.
import { fileURLToPath } from 'node:url';
import { parseArgs } from 'node:util';
import { JSDOM } from 'jsdom';
import { register } from 'tsx/esm/api';
import { erstelleGitHubPruefPR } from './githubPruefPR.mjs';

const { window } = new JSDOM('');
Object.assign(globalThis, {
  DOMParser: window.DOMParser,
  Node: window.Node,
  XMLSerializer: window.XMLSerializer,
});

const repository = fileURLToPath(new URL('../../../', import.meta.url));
const beendeTypeScriptLader = register({
  tsconfig: fileURLToPath(new URL('../../../tsconfig.json', import.meta.url)),
});
const abbruch = new AbortController();
const abbrechen = () => abbruch.abort(new Error('Cloudlauf abgebrochen.'));
process.on('SIGINT', abbrechen);
process.on('SIGTERM', abbrechen);
try {
  const text = { type: 'string' };
  const schalter = { type: 'boolean' };
  const { values } = parseArgs({
    options: {
      hilfe: schalter,
      workflow: text,
      konfiguration: schalter,
      'nur-bund': schalter,
      'datenrepository-vorbereiten': schalter,
      integration: text,
      datenrepo: text,
      'pruefbranch-freigabe': text,
      'staging-bund': text,
      'staging-bw': text,
      'staging-eu': text,
      bund: schalter,
      'index-bund': schalter,
      'index-bw': schalter,
      'index-eu': schalter,
      bw: schalter,
      eu: schalter,
      bestand: text,
      quelle: text,
      kurztitel: text,
      abrufbeginn: text,
      ausgabe: text,
      basiscommit: text,
      release: text,
    },
  });
  // Normgeberschalter auf die Kategorie abbilden.
  const kategorien = { bund: 'de-bund', bw: 'de-bw', eu: 'eu' };
  const gewaehlt = Object.keys(kategorien).flatMap((kuerzel) => [
    ...(values[kuerzel] ? [{ normgeber: kategorien[kuerzel], importindex: false }] : []),
    ...(values[`index-${kuerzel}`] ? [{ normgeber: kategorien[kuerzel], importindex: true }] : []),
  ]);
  if (gewaehlt.length > 1) throw new Error('Nur einen Normgeber angeben.');
  const { fuehreCloudLaufAus } = await import('../../../src/lib/import/cloud/cloud.index.ts');
  process.exitCode = await fuehreCloudLaufAus(
    { ...values, ...gewaehlt[0] },
    {
      repository,
      env: process.env,
      abrufen: globalThis.fetch,
      signal: abbruch.signal,
      ausgeben: (zeile) => console.log(zeile),
      melden: (zeile) => console.error(zeile),
      erstellePruefPR: erstelleGitHubPruefPR,
    },
  );
} catch (fehler) {
  console.error(fehler instanceof Error ? fehler.message : String(fehler));
  process.exitCode = 1;
} finally {
  process.off('SIGINT', abbrechen);
  process.off('SIGTERM', abbrechen);
  window.close();
  await beendeTypeScriptLader();
}
