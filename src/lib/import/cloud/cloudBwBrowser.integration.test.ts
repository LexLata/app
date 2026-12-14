// Prüft Chromium und die Navigation gegen einen lokalen HTTPS-Server.
import { execFile } from 'node:child_process';
import { mkdtemp, readFile, rm } from 'node:fs/promises';
import { createServer } from 'node:https';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { promisify } from 'node:util';
import { chromium } from 'playwright';
import { expect, it } from 'vitest';
import { mitBwBrowser } from './cloudBwBrowser';

const optIn = process.env.LEXLATA_BW_BROWSERTEST === '1';

it.skipIf(!optIn)(
  'wartet auf die SPA-Gesamtausgabe und sperrt eine fremde HTTP-Weiterleitung',
  async () => {
    const ordner = await mkdtemp(join(tmpdir(), 'lexlata-browser-'));
    const besucht: string[] = [];
    try {
      const key = join(ordner, 'key.pem');
      const cert = join(ordner, 'cert.pem');
      await promisify(execFile)('openssl', [
        'req',
        '-x509',
        '-newkey',
        'rsa:2048',
        '-nodes',
        '-days',
        '1',
        '-subj',
        '/CN=www.landesrecht-bw.de',
        '-keyout',
        key,
        '-out',
        cert,
      ]);
      const server = createServer(
        {
          key: await readFile(key),
          cert: await readFile(cert),
        },
        (anfrage, antwort) => {
          besucht.push(`${anfrage.headers.host}${anfrage.url}`);
          if (anfrage.url === '/weiterleitung') {
            antwort.writeHead(302, { location: 'https://beispiel.invalid/fremd' }).end();
            return;
          }
          antwort.setHeader('content-type', 'text/html; charset=utf-8');
          if (anfrage.url === '/perma?d=jlr-Test') {
            antwort.end('<a data-juris-link="/dokument">Gesetz</a>');
            return;
          }
          if (anfrage.url === '/dokument') {
            antwort.end(
              '<span id="permaElgf_Test"><span class="break-uri">https://www.landesrecht-bw.de/perma?j=Test_BW</span></span>',
            );
            return;
          }

          antwort.end(`<!doctype html><meta charset="utf-8"><title>Test</title>
        <a href="#gesamtausgabe"><span>Aktuelle Gesamtausgabe</span></a>
        <div class="docLayoutText"><h4>§ 1</h4>Alte Einzelnorm</div>
        <script>
          document.querySelector('a').addEventListener('click', () => {
            setTimeout(() => {
              document.querySelector('.docLayoutText').innerHTML = '<h4>§ 1</h4><p>Vollständiger Normtext.</p>';
              document.querySelector('a span').setAttribute('aria-label', 'Reiter Aktuelle Gesamtausgabe ausgewählt');
            }, 100);
          });
        </script>`);
        },
      );
      try {
        await new Promise<void>((loeseAuf, verwerfe) => {
          server.once('error', verwerfe);
          server.listen(0, '127.0.0.1', loeseAuf);
        });
        const adresse = server.address();
        if (!adresse || typeof adresse === 'string') throw new Error('Lokaler Testserver fehlt.');
        await mitBwBrowser(
          async (abrufe) => {
            const html = await abrufe.gesamtausgabe('%C3%96Test');
            expect(html).toContain('<p>Vollständiger Normtext.</p>');
            expect(html).not.toContain('Alte Einzelnorm');
            expect(await abrufe.uebersicht('jlr-Test')).toContain('data-juris-link');
            expect(await abrufe.dokument('https://www.landesrecht-bw.de/dokument')).toContain(
              'https://www.landesrecht-bw.de/perma?j=Test_BW' /* normgeber-link: Permalink der lokalen Dokumentseite. */,
            );
            await expect(
              abrufe.dokument('https://www.landesrecht-bw.de/weiterleitung'),
            ).rejects.toThrow('Unzulässige Navigation');
            await expect(
              abrufe.dokument('blob:https://www.landesrecht-bw.de/fremd'),
            ).rejects.toThrow('Unzulässige Navigation');
          },
          undefined,
          () =>
            chromium.launch({
              args: [
                '--ignore-certificate-errors',
                '--no-proxy-server',
                `--host-resolver-rules=MAP www.landesrecht-bw.de 127.0.0.1:${adresse.port}, MAP beispiel.invalid 127.0.0.1:${adresse.port}, MAP * ~NOTFOUND`,
              ],
            }),
        );
        expect(besucht).toContain(
          'www.landesrecht-bw.de/perma?j=%C3%96Test_BW' /* normgeber-link: Erwarteter Pfad der lokalen Testanfrage. */,
        );
        expect(besucht).not.toContain('beispiel.invalid/fremd');
      } finally {
        await new Promise<void>((loeseAuf) => server.close(() => loeseAuf()));
      }
    } finally {
      await rm(ordner, { recursive: true, force: true });
    }
  },
  15_000,
);
