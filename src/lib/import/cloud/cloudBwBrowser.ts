// Ruft gerenderte Seiten des Landesrecht-Portals in Chromium ab.
import type { chromium } from 'playwright';

const QUELLE = 'https://www.landesrecht-bw.de';
const PERMALINK_ENDUNG = '_BW'; // normgeber-link: Feste Endung des Landesrecht-Permalinks.
const WARTEZEIT = 10_000;

type Browser = Awaited<ReturnType<typeof chromium.launch>>;
type Seite = Awaited<ReturnType<Browser['newPage']>>;

declare global {
  interface Window {
    lexlataBwGesamtausgabe?: {
      vorher?: { element: Element | null; text?: string | null };
      stabilitaet?: { text: string; anzahl: number };
    };
  }
}

function erlaubeNavigation(adresse: string): void {
  const url = new URL(adresse);
  if (url.protocol !== 'https:' || url.origin !== QUELLE || url.username || url.password) {
    throw new Error('Unzulässige Navigation außerhalb des Landesrecht-Portals.');
  }
}

async function navigiere(seite: Seite, adresse: string) {
  erlaubeNavigation(adresse);
  const antwort = await seite.goto(adresse, { waitUntil: 'domcontentloaded' });
  erlaubeNavigation(seite.url());
  if (!antwort?.ok())
    throw new Error(
      `Navigation im Landesrecht-Portal fehlgeschlagen (HTTP ${antwort?.status() ?? 'unbekannt'}).`,
    );
}

async function oeffneGesamtausgabe(seite: Seite) {
  const tab = seite
    .locator('a')
    .filter({
      has: seite.locator('span').filter({ hasText: /^\s*Aktuelle Gesamtausgabe\s*$/ }),
    })
    .first();
  await tab.waitFor({ state: 'visible' });
  const href = await tab.getAttribute('href');
  if (href && !href.startsWith('#')) erlaubeNavigation(new URL(href, seite.url()).href);
  await tab.evaluate((link) => {
    const bisher = document.querySelector('.docLayoutText');
    window.lexlataBwGesamtausgabe = {
      vorher: { element: bisher, text: bisher?.textContent },
    };
    // Die App erwartet die Gesamtausgabe in derselben Ansicht.
    link.setAttribute('target', '_self');
  });
  await tab.click();
}

async function liesStabilesHTML(
  seite: Seite,
  art: 'gesetz' | 'uebersicht' | 'dokument',
): Promise<string> {
  const ergebnis = await seite.waitForFunction(
    ({ art, quelle }) => {
      if (location.origin !== quelle) throw new Error('Unzulässige Navigation.');
      const zustand = (window.lexlataBwGesamtausgabe ??= {});
      const inhalt = document.querySelector('.docLayoutText');
      const bisher = zustand.vorher;
      // Das Portal markiert den gewählten Reiter erst beim Wechsel zur Gesamtausgabe.
      const bereit = {
        gesetz:
          document.querySelector('[aria-label="Reiter Aktuelle Gesamtausgabe ausgewählt"]') &&
          inhalt?.textContent?.trim() &&
          inhalt.querySelector('h4, h5, h6') &&
          (bisher?.element !== inhalt || bisher.text !== inhalt.textContent),
        uebersicht: document.querySelector('a[data-juris-link]:not([data-juris-link=""])'),
        dokument: document.querySelector('span[id^="permaElgf_"] .break-uri')?.textContent?.trim(),
      }[art];
      if (!bereit) {
        delete zustand.stabilitaet;
        return false;
      }
      const text = document.body.innerText + (inhalt?.innerHTML ?? '');
      const vorher = zustand.stabilitaet;
      const anzahl = vorher?.text === text ? vorher.anzahl + 1 : 1;
      zustand.stabilitaet = { text, anzahl };
      return anzahl >= 3 && document.documentElement.outerHTML;
    },
    { art, quelle: QUELLE },
    { polling: 200, timeout: art === 'uebersicht' ? 25_000 : WARTEZEIT },
  );
  try {
    erlaubeNavigation(seite.url());
    const html = await ergebnis.jsonValue();
    if (!html) throw new Error('Der Inhalt des Landesrecht-Portals fehlt.');
    return html;
  } finally {
    await ergebnis.dispose();
  }
}

interface BwBrowserabrufe {
  gesamtausgabe: (abrufkennung: string) => Promise<string>;
  uebersicht: (dokId: string) => Promise<string>;
  dokument: (adresse: string) => Promise<string>;
}

/** Verwendet einen Browser für den gesamten Lauf und einen frischen Kontext je Abruf. */
export async function mitBwBrowser<T>(
  arbeit: (abrufe: BwBrowserabrufe) => Promise<T>,
  signal?: AbortSignal,
  starteBrowser: () => Promise<Browser> = async () =>
    (await import('playwright')).chromium.launch(),
): Promise<T> {
  signal?.throwIfAborted();
  const browser = await starteBrowser();
  let browserabschluss: Promise<void> | undefined;
  const schliesseBrowser = () => (browserabschluss ??= browser.close());
  const abbrechen = () => void schliesseBrowser().catch(() => undefined);
  signal?.addEventListener('abort', abbrechen, { once: true });
  try {
    signal?.throwIfAborted();
    async function lade(adresse: string, art: 'gesetz' | 'uebersicht' | 'dokument') {
      signal?.throwIfAborted();
      erlaubeNavigation(adresse);
      const kontext = await browser.newContext({ serviceWorkers: 'block' });
      try {
        const seite = await kontext.newPage();
        seite.setDefaultTimeout(WARTEZEIT);
        const sitzung = await kontext.newCDPSession(seite);
        // Fetch pausiert auch die einzelnen Schritte einer HTTP-Weiterleitung.
        let navigationsfehler: Error | undefined;
        sitzung.on('Fetch.requestPaused', async ({ requestId, request }) => {
          try {
            erlaubeNavigation(request.url);
            await sitzung.send('Fetch.continueRequest', { requestId });
          } catch (fehler) {
            navigationsfehler = fehler instanceof Error ? fehler : new Error(String(fehler));
            await sitzung
              .send('Fetch.failRequest', { requestId, errorReason: 'BlockedByClient' })
              .catch(() => undefined);
          }
        });
        await sitzung.send('Fetch.enable', { patterns: [{ resourceType: 'Document' }] });
        try {
          await navigiere(seite, adresse);
          if (art === 'gesetz') await oeffneGesamtausgabe(seite);
          const html = await liesStabilesHTML(seite, art);
          if (navigationsfehler) throw navigationsfehler;
          return html;
        } catch (fehler) {
          signal?.throwIfAborted();
          throw navigationsfehler ?? fehler;
        }
      } finally {
        await kontext.close();
      }
    }
    const ergebnis = await arbeit({
      gesamtausgabe: (kennung) =>
        lade(
          `${QUELLE}/perma?j=${kennung
            .split(/(%[\da-f]{2})/i)
            .map((teil) => (/^%[\da-f]{2}$/i.test(teil) ? teil : encodeURIComponent(teil)))
            .join('')}${PERMALINK_ENDUNG}`,
          'gesetz',
        ),
      uebersicht: (dokId) => lade(`${QUELLE}/perma?d=${encodeURIComponent(dokId)}`, 'uebersicht'),
      dokument: (adresse) => lade(adresse, 'dokument'),
    });
    signal?.throwIfAborted();
    return ergebnis;
  } finally {
    signal?.removeEventListener('abort', abbrechen);
    await schliesseBrowser();
  }
}
