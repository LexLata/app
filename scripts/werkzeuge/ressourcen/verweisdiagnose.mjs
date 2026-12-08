// verweisdiagnose.mjs
// Offline-Einstieg mit Browser-DOM für den Darstellungsparser.
import { fileURLToPath } from 'node:url';
import { JSDOM } from 'jsdom';
import { tsImport } from 'tsx/esm/api';

const { window } = new JSDOM('');
globalThis.DOMParser = window.DOMParser;
globalThis.Node = window.Node;
try {
  const { fuehreVerweisdiagnoseAus } = await tsImport(
    './verweisdiagnoseAblauf.ts',
    import.meta.url,
  );
  const { vollstaendig, ziel } = await fuehreVerweisdiagnoseAus(
    fileURLToPath(new URL('../../../', import.meta.url)),
    process.argv.slice(2),
  );
  console.log(`Verweisdiagnose: ${ziel}`);
  if (!vollstaendig) {
    console.error('Die Verweisdiagnose ist eingeschränkt. Einzelheiten stehen im Gruppenbericht.');
    process.exitCode = 1;
  }
} catch (fehler) {
  console.error(fehler instanceof Error ? fehler.message : String(fehler));
  process.exitCode = 1;
} finally {
  window.close();
}
