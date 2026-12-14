// Sichert die bekannten Ausführungsgrenzen für den Fensterbau unter Windows.
// Die Quelltextprüfung verfolgt keine neuen indirekten Aufrufpfade.
import { readFileSync } from 'node:fs';
import { expect, it } from 'vitest';

const leseRust = (pfad: string) =>
  readFileSync(new URL(`../../../src-tauri/src/${pfad}`, import.meta.url), 'utf8');

const fensterbefehle = [
  ['hilfsfenster', 'verweismarkierung_fenster_oeffnen'],
  ['hilfsfenster', 'kommentar_fenster_oeffnen'],
  ['hilfsfenster', 'einstellungen_fenster_oeffnen'],
  ['hauptfenster', 'fenster_oeffnen_mit_label'],
  ['hauptfenster', 'neues_fenster_anfordern'],
  ['menu_sync', 'markierungskonflikte_fenster_oeffnen'],
  ['navigation', 'interne_navigation_senden'],
  ['navigation', 'oeffnen_link_navigation_senden'],
] as const;

function befehlIstAsynchron(quelle: string, befehl: string): boolean {
  const signatur = new RegExp(
    String.raw`^[\t ]*#\[tauri::command\s*(\(\s*async\s*\))?\s*\]\s*(?:pub(?:\([^)]*\))?\s+)?(async\s+)?fn\s+${befehl}\s*(?:<|\()`,
    'm',
  );
  const treffer = quelle.match(signatur);
  return Boolean(treffer?.[1] || treffer?.[2]);
}

function laufenderOeffnenLinkGehtInDenHintergrund(quelle: string): boolean {
  // Das schließende `});` des Ereignishandlers steht auf der Ebene seiner Anmeldung.
  const handler = quelle.match(
    /^([\t ]*)app\.deep_link\(\)\.on_open_url\(move \|\w+\| \{([\s\S]*?)^\1\}\);/m,
  )?.[2];
  if (!handler) return false;
  const aufrufe = handler.replace(/^[\t ]*\/\/[^\r\n]*/gm, '');
  const hintergrundaufruf =
    /^[\t ]*fenster::navigation::oeffnen_link_im_hintergrund_empfangen\s*\(/m;
  const direkterAufruf = /\boeffnen_link_(?:aus_url_)?empfangen\s*\(/;
  return hintergrundaufruf.test(aufrufe) && !direkterAufruf.test(aufrufe);
}

it.each(fensterbefehle)('führt fenster/%s::%s asynchron aus', (modul, befehl) => {
  expect(befehlIstAsynchron(leseRust(`fenster/${modul}.rs`), befehl)).toBe(true);
});

it('erkennt beide asynchronen Befehlsformen und weist den synchronen Rückfall zurück', () => {
  const signatur = 'fn fenster_oeffnen() {}';
  expect(befehlIstAsynchron(`#[tauri::command(async)]\npub ${signatur}`, 'fenster_oeffnen')).toBe(
    true,
  );
  expect(befehlIstAsynchron(`#[tauri::command]\npub async ${signatur}`, 'fenster_oeffnen')).toBe(
    true,
  );
  expect(befehlIstAsynchron(`#[tauri::command]\npub ${signatur}`, 'fenster_oeffnen')).toBe(false);
});

it('übergibt einen laufend empfangenen Öffnen-Link an die Hintergrundfunktion', () => {
  expect(laufenderOeffnenLinkGehtInDenHintergrund(leseRust('lib.rs'))).toBe(true);
});

it('weist einen direkten Aufruf im Ereignishandler zurück und erlaubt ihn beim App-Start', () => {
  const direkt = 'fenster::navigation::oeffnen_link_aus_url_empfangen(app, url, false);';
  const hintergrund = 'fenster::navigation::oeffnen_link_im_hintergrund_empfangen(app, url);';
  const quelle = (aufruf: string) => `
    app.deep_link().on_open_url(move |event| {
        ${aufruf}
    });
    fenster::navigation::oeffnen_link_aus_url_empfangen(app, url, true);
  `;

  expect(laufenderOeffnenLinkGehtInDenHintergrund(quelle(hintergrund))).toBe(true);
  expect(laufenderOeffnenLinkGehtInDenHintergrund(quelle(`// ${direkt}\n${hintergrund}`))).toBe(
    true,
  );
  expect(laufenderOeffnenLinkGehtInDenHintergrund(quelle(direkt))).toBe(false);
  expect(laufenderOeffnenLinkGehtInDenHintergrund(quelle(`${hintergrund}\n${direkt}`))).toBe(false);
  expect(laufenderOeffnenLinkGehtInDenHintergrund(quelle(`// ${hintergrund}`))).toBe(false);
});
