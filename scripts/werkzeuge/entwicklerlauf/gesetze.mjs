// gesetze.mjs
// Einstieg `npm run gesetze -- AKTION AUSWAHL [OPTIONEN]`; relative Pfade gelten vom Projektverzeichnis.
import { spawn } from 'node:child_process';
import { readFileSync, realpathSync } from 'node:fs';
import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { JSDOM } from 'jsdom';
import { register } from 'tsx/esm/api';

// Leser des mitgelieferten Bestands und Diagnosen nutzen den XML-Parser der App; außerhalb der App
// über jsdom (kein Appstart für Diagnosen und Vorschauen).
const { window } = new JSDOM('');
globalThis.DOMParser = window.DOMParser;
globalThis.Node = window.Node;

const beendeTypeScriptLader = register();
const { liesGesetzeAufruf, gesetzeHilfe } = await import('./gesetzeArgumente.ts');
let debug = false;

/** Startet die unsichtbare Entwicklungs-App einmal mit der Auftragsdatei; liefert den Exitcode. */
function starteApp(repository, auftragsdatei) {
  const npmPfad = process.env.npm_execpath;
  if (!npmPfad) throw new Error('Bitte über npm run gesetze starten.');
  // npm darf --no-watch nicht als eigene Option verarbeiten.
  const startArgumente = ['tauri', '--', 'dev', '--no-watch'];
  return new Promise((fertig) => {
    const kind = spawn(process.execPath, [npmPfad, 'run', ...startArgumente], {
      cwd: repository,
      env: { ...process.env, LEXLATA_ENTWICKLERLAUF_AUFTRAG: auftragsdatei },
      stdio: 'inherit',
    });
    kind.on('error', (fehler) => {
      console.error(fehler.message);
      fertig(1);
    });
    kind.on('exit', (code) => fertig(code ?? 1));
  });
}

try {
  const repository = realpathSync.native(fileURLToPath(new URL('../../../', import.meta.url)));
  const aufruf = liesGesetzeAufruf(process.argv.slice(2));
  if (aufruf.art === 'hilfe') console.log(gesetzeHilfe(aufruf.aktion));
  else {
    debug = aufruf.debug;
    const { loeseAuswahlAuf } = await import('./gesetzeAuswahl.ts');
    const auswahl = loeseAuswahlAuf(aufruf.auswahl, repository);
    const ausgabe = (zeile) => console.log(zeile);
    if (aufruf.aktion === 'verweisdiagnose' || aufruf.aktion === 'praefixdiagnose') {
      // Diagnosen lesen nur; eine unterbrochene Archivierung hindert sie nicht.
      const { liesAusstehendeArchivierung, sperrmeldung } = await import('./gesetzeArchiv.ts');
      const ausstehend = liesAusstehendeArchivierung(repository);
      if (ausstehend) console.warn(`Warnung: ${sperrmeldung(ausstehend)}`);
      const diagnose =
        aufruf.aktion === 'verweisdiagnose'
          ? (await import('./verweisdiagnose/verweisdiagnoseAblauf.ts')).verweisdiagnose
          : (await import('./praefixdiagnoseAuswertung.ts')).praefixdiagnose;
      process.exitCode = await diagnose(
        { ...aufruf, repository, aufrufauswahl: aufruf.auswahl, auswahl },
        ausgabe,
      );
    } else if (aufruf.aktion === 'kopieren') {
      const { kopiereGesetze } = await import('./gesetzeKopieren.ts');
      process.exitCode = kopiereGesetze({ ...aufruf, repository, auswahl }, ausgabe);
    } else {
      const start = await import('./gesetzeStart.ts');
      const fuehreAus = {
        quelldateien: start.beschaffeQuelldateien,
        gesetzesxml: start.erzeugeGesetzesxml,
        praefixstrukturen: start.ermittlePraefixstrukturen,
      }[aufruf.aktion];
      const ressource = (teil) =>
        readFileSync(resolve(repository, 'src-tauri/resources', teil), 'utf8');
      if (!aufruf.vorschau)
        console.log('Normale Entwicklungs-App vor dem Lauf schließen (Port 1420).');
      process.exitCode = await fuehreAus(
        {
          repository,
          auswahl,
          aufrufauswahl: aufruf.auswahl,
          neu: aufruf.neu,
          anzahl: aufruf.anzahl,
          vorschau: aufruf.vorschau,
          debug: aufruf.debug,
          quellen: {
            importindexBund: ressource('importindizes/de-bund.xml'),
            importindexBW: ressource('importindizes/de-bw.xml'),
            europaKuratiert: ressource('europa/europaKuratiert.json'),
          },
        },
        (datei) => starteApp(repository, datei),
        ausgabe,
      );
    }
  }
} catch (fehler) {
  console.error(debug ? fehler : fehler instanceof Error ? fehler.message : String(fehler));
  process.exitCode = 1;
} finally {
  window.close();
  await beendeTypeScriptLader();
}
