// Prüft den BW-Lauf mit HTML aus einer simulierten Landesrecht-SPA.
import { copyFile, mkdtemp, readFile, readdir, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { runInNewContext } from 'node:vm';
import { parseHTML } from 'linkedom';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { parseGeladenesGesetz } from '@/lib/import/intern/bw/bw.index';
import { ausstehendesPromise } from '@/test/plattform/ausstehendesPromise';
import { aktualisiereCloudBw } from './cloudBwLauf';

// Die bisherigen Fälle prüfen die Schalterstellung „Landesrecht aktiv“; einzelne Fälle schalten es ab.
const landesrecht = vi.hoisted(() => ({ landesrechtAktiv: true }));
vi.mock('@/lib/import/cloud/cloudKonfiguration', async (importiere) => {
  const original = await importiere<typeof import('@/lib/import/cloud/cloudKonfiguration')>();
  const konfiguration = () => ({ ...original.CLOUD_KONFIGURATION, ...landesrecht });
  return {
    ...original,
    aktiveCloudNormgeber: () => original.aktiveCloudNormgeber(konfiguration()),
    vorgeseheneNormgeber: (workflow: 'gesetze' | 'importindizes', nurBund?: boolean) =>
      original.vorgeseheneNormgeber(workflow, nurBund, konfiguration()),
    cloudKonfigurationsauskunft: (workflow: 'gesetze' | 'importindizes', nurBund?: boolean) =>
      original.cloudKonfigurationsauskunft(workflow, nurBund, konfiguration()),
  };
});
afterEach(() => {
  landesrecht.landesrechtAktiv = true;
});
const { chromiumStart } = vi.hoisted(() => ({ chromiumStart: vi.fn() }));
vi.mock('playwright', () => ({ chromium: { launch: chromiumStart } }));

const quelle = 'https://www.landesrecht-bw.de';
const ersterAbruf = '2026-03-01T10:00:00Z';
const folgeabruf = '2026-03-02T10:00:00Z';
let ordner: string;
const repository = process.cwd();

const normHTML =
  '<h4 style="font-family: Arial">§ 1 Zweck</h4><p>Die Vorschrift enthält zwei Sätze. Die Gesamtausgabe wurde geladen.</p>';
const HTML = `<!DOCTYPE html><html><head><title>Landesrecht BW - LBO | Landesnorm Baden-Württemberg | Gesamtausgabe | Testgesetz vom 1. Januar 2000</title></head><body><a href="#gesamtausgabe"><span>Aktuelle Gesamtausgabe</span></a><div class="docLayoutText"></div></body></html>`;

type Seite = 'fertig' | 'ohne-tab' | 'fremde-weiterleitung' | 'leer' | 'teilweise' | 'haengt';

function simuliertesPortal(art: Seite = 'fertig', beimLaden?: () => void, parallel = false) {
  const zweiterAufruf = ausstehendesPromise<void>();
  let aktiv = 0;
  let maximal = 0;
  const besucht: string[] = [];
  const browserSchliessen = vi.fn(async () => {});
  const seiteSchliessen = vi.fn(async () => {
    aktiv--;
  });
  const starteBrowser = vi.fn(async () => ({
    close: browserSchliessen,
    newContext: async () => {
      aktiv++;
      maximal = Math.max(maximal, aktiv);
      if (aktiv === 2) zweiterAufruf.resolve();
      const { document } = parseHTML(HTML);
      let adresse = new URL(quelle);
      const skriptkontext = {
        document,
        window: {},
        get location() {
          return adresse;
        },
      };
      const link = document.querySelector('a');
      const inhalt = document.querySelector('.docLayoutText');
      if (!link || !inhalt) throw new Error('Das Testportal ist unvollständig.');
      const umleitung = 'https://beispiel.invalid/umleitung';
      const cdpsendung = vi.fn(async () => {});
      let pruefeNavigation: (event: {
        requestId: string;
        request: { url: string };
      }) => Promise<void>;
      let schritt = 0;

      return {
        close: seiteSchliessen,
        newCDPSession: async () => ({
          on: (_name: string, handler: typeof pruefeNavigation) => {
            pruefeNavigation = handler;
          },
          send: cdpsendung,
        }),
        newPage: async () => ({
          setDefaultTimeout: vi.fn(),
          goto: async (url: string) => {
            besucht.push(url);
            if (parallel && besucht.length === 1) await zweiterAufruf.promise;
            adresse = new URL(url);
            await pruefeNavigation({ requestId: 'start', request: { url } });
            if (art === 'fremde-weiterleitung') {
              await pruefeNavigation({ requestId: 'ziel', request: { url: umleitung } });
              expect(cdpsendung).toHaveBeenCalledWith('Fetch.failRequest', {
                requestId: 'ziel',
                errorReason: 'BlockedByClient',
              });
              throw new Error('Navigation blockiert.');
            }
            if (art === 'haengt') beimLaden?.();
            return { ok: () => true };
          },
          url: () => adresse.href,
          locator: () => ({
            filter() {
              return this;
            },
            first() {
              return this;
            },
            waitFor: async () => {
              if (art === 'ohne-tab') throw new Error('Timeout beim Warten auf den Tab.');
            },
            getAttribute: async (name: string) => link.getAttribute(name),
            evaluate: async (fn: (link: HTMLAnchorElement) => void) =>
              runInNewContext(`(${fn.toString()})(document.querySelector('a'))`, skriptkontext),
            click: async () => {
              adresse.hash = '#gesamtausgabe';
            },
          }),
          waitForFunction: async (fn: (werte: object) => unknown, werte: object) => {
            for (let versuch = 0; versuch < 7; versuch++) {
              if (art === 'fertig' && ++schritt === 2) {
                inhalt.innerHTML = normHTML;
                link
                  .querySelector('span')
                  ?.setAttribute('aria-label', 'Reiter Aktuelle Gesamtausgabe ausgewählt');
              }
              if (art === 'teilweise') inhalt.innerHTML = '<p>Seite wird geladen.</p>';
              const ergebnis: unknown = runInNewContext(
                `(${fn.toString()})(${JSON.stringify(werte)})`,
                skriptkontext,
              );
              if (ergebnis) return { jsonValue: async () => ergebnis, dispose: async () => {} };
            }
            throw new Error('Timeout beim Warten auf den Seiteninhalt.');
          },
        }),
      };
    },
  }));
  chromiumStart.mockImplementation(starteBrowser);
  return { browserSchliessen, seiteSchliessen, besucht, maximal: () => maximal, starteBrowser };
}

async function schreibeGrundbestand(titel: string[]) {
  const gesetze = titel.map((kurztitel) => `<gesetz>${kurztitel}</gesetz>`).join('');
  await writeFile(
    join(ordner, 'grundbestand.xml'),
    `<grundbestand version="1"><infos><geaendert>2026-01-01T00:00:00Z</geaendert></infos><inhalt><de-bw>${gesetze}</de-bw></inhalt></grundbestand>`,
  );
}

beforeEach(async () => {
  ordner = await mkdtemp(join(tmpdir(), 'lexlata-cloud-bw-'));
});

afterEach(async () => {
  await rm(ordner, { recursive: true, force: true });
});

it('liefert nach dem SPA-Wechsel denselben Norminhalt wie der App-Import und nutzt nur zwei Seiten', async () => {
  await schreibeGrundbestand(['LBO', 'GemO', 'PolG']);
  const portal = simuliertesPortal('fertig', undefined, true);
  const ausgabe = join(ordner, 'staging');
  expect(
    await aktualisiereCloudBw({
      repository,
      bestand: ordner,
      ausgabe,
      jetzt: () => new Date(ersterAbruf),
    }),
  ).toMatchObject(['LBO', 'GemO', 'PolG'].map((kurztitel) => ({ kurztitel, art: 'neu' })));
  expect([...portal.besucht].sort()).toEqual(
    ['BauO', 'GemO', 'PolG'].map(
      (kennung) =>
        `${quelle}/perma?j=${kennung}_BW` /* normgeber-link: Landesrecht-Permalink der Testseite. */,
    ),
  );
  expect(portal.starteBrowser).toHaveBeenCalledTimes(1);
  expect(portal.browserSchliessen).toHaveBeenCalledTimes(1);
  expect(portal.seiteSchliessen).toHaveBeenCalledTimes(3);
  expect(portal.maximal()).toBe(2);

  const xml = await readFile(join(ausgabe, 'de-bw/LBO.xml'), 'utf8');
  const app = parseGeladenesGesetz(
    HTML.replace('class="docLayoutText"></div>', `class="docLayoutText">${normHTML}</div>`),
    'LBO',
  );
  const inhalt = (gesetzesXML: string) => gesetzesXML.match(/<inhalt>[\s\S]*<\/inhalt>/)?.[0];
  expect(inhalt(xml)).toContain('Die Gesamtausgabe wurde geladen.');
  expect(inhalt(xml)).toBe(inhalt(app.xmlString ?? ''));
  expect(xml).toContain(`<letzteNeuerung>${ersterAbruf}</letzteNeuerung>`);
  expect(xml).not.toMatch(/<(?:quellabrufzeit|importweg)>/);
});

it.each(['ohne-tab', 'fremde-weiterleitung', 'leer', 'teilweise'] as const)(
  'erhält bei %s den Altstand und schließt Chromium',
  async (art) => {
    await schreibeGrundbestand(['LBO']);
    const bestand = join(ordner, 'bestand');
    simuliertesPortal();
    await aktualisiereCloudBw({
      repository,
      bestand: ordner,
      ausgabe: bestand,
      jetzt: () => new Date(ersterAbruf),
    });
    await copyFile(join(ordner, 'grundbestand.xml'), join(bestand, 'grundbestand.xml'));
    const portal = simuliertesPortal(art);
    const ausgabe = join(ordner, 'folge');
    expect(
      await aktualisiereCloudBw({
        repository,
        bestand,
        ausgabe,
        jetzt: () => new Date(folgeabruf),
      }),
    ).toMatchObject([
      {
        kurztitel: 'LBO',
        art: 'fehler',
        meldung: expect.stringMatching(
          art === 'fremde-weiterleitung' ? /Unzulässige Navigation/ : /Timeout/,
        ),
      },
    ]);
    expect(await readdir(ausgabe)).toEqual(['datenbankindex.xml']);
    expect(await readFile(join(ausgabe, 'datenbankindex.xml'), 'utf8')).toContain(
      `<quellabrufzeit>${ersterAbruf}</quellabrufzeit>`,
    );
    expect(portal.browserSchliessen).toHaveBeenCalledTimes(1);
    expect(portal.seiteSchliessen).toHaveBeenCalledTimes(1);
  },
);

it('schließt beim Abbruch Browser und Seite und erzeugt kein Staging', async () => {
  await schreibeGrundbestand(['LBO']);
  const abbruch = new AbortController();
  const portal = simuliertesPortal('haengt', () => abbruch.abort(new Error('Abbruch')));
  const ausgabe = join(ordner, 'staging');
  await expect(
    aktualisiereCloudBw({
      repository,
      bestand: ordner,
      ausgabe,
      jetzt: () => new Date(ersterAbruf),
      signal: abbruch.signal,
    }),
  ).rejects.toThrow('Abbruch');
  expect(portal.browserSchliessen).toHaveBeenCalledTimes(1);
  expect(portal.seiteSchliessen).toHaveBeenCalledTimes(1);
  expect(await readdir(ordner)).toEqual(['grundbestand.xml']);
});
