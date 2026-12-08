// Netzabruf für Bundesimporte (ersetztes fetch) mit kontrolliertem Abschluss je Kurztitel,
// für Tests mit echtem Importablauf und Importindex aus bundImportindexFuerTest.
import { strToU8, zipSync } from 'fflate';
import { assert } from 'vitest';

/** Laufende Abrufe je Kurztitel; `abschliessen` beantwortet den Abruf. */
export type Bundabrufe = Map<string, { abschliessen: (erfolg: boolean) => Promise<void> }>;

function antwort(kurztitel: string, erfolg: boolean) {
  if (!erfolg) return { ok: false, status: 503, statusText: 'HTTP 503' };
  const xml = `<dokumente doknr="${kurztitel}"><norm doknr="${kurztitel}"><metadaten><jurabk>${kurztitel}</jurabk><langue>Gesetz ${kurztitel}</langue><ausfertigung-datum>2000-01-01</ausfertigung-datum></metadaten></norm><norm doknr="${kurztitel}-1"><metadaten><enbez>§ 1</enbez></metadaten><textdaten><text><Content><P>Inhalt ${kurztitel}</P></Content></text></textdaten></norm></dokumente>`;
  return {
    ok: true,
    arrayBuffer: async () => zipSync({ 'gesetz.xml': strToU8(xml) }).buffer,
  };
}

/**
 * Liefert ein fetch-Ersatz für die Abrufe der genannten Kurztitel: Jeder Abruf bleibt
 * offen, bis der Test ihn über `abrufe` abschließt; das Gesetz enthält „Inhalt <Kurztitel>“.
 */
export function bundAbrufFuerTest(kurztitel: readonly string[], abrufe: Bundabrufe) {
  return (url: string) =>
    new Promise((resolve) => {
      const titel = kurztitel.find((k) => url.includes(`/${k.toLowerCase()}/`));
      assert(titel);
      abrufe.set(titel, {
        abschliessen: async (erfolg) => {
          resolve(antwort(titel, erfolg));
        },
      });
    });
}
