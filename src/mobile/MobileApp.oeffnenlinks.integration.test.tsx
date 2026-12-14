// @vitest-environment jsdom
// MobileApp.oeffnenlinks.integration.test.tsx
// Echte Mobile-Wurzel: Öffnen-Links (lexlata://oeffnen/…) und erneute Zustellung
// laufender Links. Nur native Grenzen und der Netzabruf des Imports sind ersetzt;
// jeder Import wird über ein kontrolliertes Promise abgeschlossen. Eigene Datei,
// weil der fensterlokale Importindex-Zwischenspeicher je Modulstand nur einmal lädt.
import { leseBannerStand } from '@/lib/banner/banner.index';
import { io } from '@/test/einfuehrung/einfuehrungNativeAttrappe';
import { bereiteSuchverzeichnisVor } from '@/lib/gesetz-laden/gesetz-laden.index';
import { leseSuchverzeichnis } from '@/lib/persistenz/gesetz/gesetz.index';
import { act } from 'react';
import { assert, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  mobileAppTestumgebung,
  mobileImportTestvorbereitung,
  offeneOverlayArten,
  tippe,
} from '@/test/mobile/mobileAppTestumgebung';
import { ausstehendesPromise } from '@/test/plattform/ausstehendesPromise';
import MobileApp from './MobileApp';

const native = vi.hoisted(() => ({ getCurrent: vi.fn(), fetch: vi.fn() }));
vi.mock('@tauri-apps/plugin-deep-link', () => ({ getCurrent: native.getCurrent }));
vi.mock('@tauri-apps/plugin-http', () => ({ fetch: native.fetch }));
vi.mock('@tauri-apps/api/path', () => ({
  join: async (...teile: string[]) => teile.join('/'),
  resolveResource: async (pfad: string) => pfad,
}));
vi.mock('@tauri-apps/plugin-os', () => ({ platform: () => 'ios' }));
const { dom, starten, warm } = mobileAppTestumgebung(native);

const importe = mobileImportTestvorbereitung(native, ['Neuges', 'EGBGB']);

const text = () => dom.host.textContent?.replaceAll('\u00a0', ' ') ?? '';
const aktiveNorm = (xmlId: string) =>
  dom.host.querySelector(`[data-xml-id="${xmlId}"] [style*="var(--aktiv-element)"]`);
const linkeingabe = () =>
  dom.host.querySelector<HTMLInputElement>('[data-overlay-art="suche"] input');
async function schliesseImportAb(kurztitel: string, erfolg: boolean) {
  await vi.waitFor(() => expect(importe.has(kurztitel)).toBe(true));
  const auftrag = importe.get(kurztitel);
  assert(auftrag);
  await act(async () => auftrag.abschliessen(erfolg));
}

for (const art of ['kalt', 'warm'] as const) {
  async function zustellen(url: string) {
    if (art === 'kalt') await starten(url);
    else {
      await starten();
      await warm(url);
    }
  }

  it(`${art}: öffnet den ersten installierten Treffer direkt`, async () => {
    await zustellen('lexlata://oeffnen/433%20BGB');
    await vi.waitFor(() => expect(aktiveNorm('p433')).not.toBeNull());
    expect(text()).toMatch(/Ziel (de-bund|bund)/);
    expect(offeneOverlayArten(dom.host)).toEqual([]);
  });

  it(`${art}: importiert ein fehlendes Gesetz und öffnet es`, async () => {
    await zustellen('lexlata://oeffnen/Neuges');
    await schliesseImportAb('Neuges', true);
    await vi.waitFor(() => expect(text()).toContain('Inhalt Neuges'));
    expect(offeneOverlayArten(dom.host)).toEqual([]);
  });

  it(`${art}: zeigt ohne Treffer das Suchoverlay mit Linkeingabe und Meldung`, async () => {
    await zustellen('lexlata://oeffnen/Unbekanntes%20Gesetz');
    await vi.waitFor(() => expect(offeneOverlayArten(dom.host)).toEqual(['suche']));
    expect(linkeingabe()?.value).toBe('Unbekanntes Gesetz');
    expect(text()).toContain('Kein Treffer für diesen Link.');
  });

  it(`${art}: zeigt bei Importfehler das Suchoverlay mit Linkeingabe und Fehlertext`, async () => {
    await zustellen('lexlata://oeffnen/Neuges');
    await schliesseImportAb('Neuges', false);
    await vi.waitFor(() => expect(offeneOverlayArten(dom.host)).toEqual(['suche']));
    expect(linkeingabe()?.value).toBe('Neuges');
    expect(text()).toContain('Das Gesetz konnte nicht importiert werden.');
  });
}

it.each(['Öffnen-Ansicht', 'Öffnen-Link'])(
  'importiert EGBGB über BGBEG und öffnet § 1 (%s)',
  async (einstieg) => {
    const suchtext = '1 BGBEG';
    if (einstieg === 'Öffnen-Link') {
      await starten(`lexlata://oeffnen/${encodeURIComponent(suchtext)}`);
    } else {
      await starten();
      const eingabe = dom.host.querySelector<HTMLInputElement>(
        'input[aria-label="Gesetz oder Norm eingeben"]',
      );
      assert(eingabe);
      await tippe(eingabe, suchtext);
      const zeile = await vi.waitFor(() => {
        const gefunden = [...dom.host.querySelectorAll<HTMLElement>('[data-idx]')].find((element) =>
          element.textContent?.startsWith('EGBGB'),
        );
        assert(gefunden);
        return gefunden;
      });
      await act(async () => zeile.click());
    }
    await schliesseImportAb('EGBGB', true);
    expect(native.fetch).toHaveBeenCalledWith(
      expect.stringContaining('/egbgb/'),
      expect.anything(),
    );
    await vi.waitFor(() => expect(text()).toContain('Inhalt EGBGB'));
    await vi.waitFor(() => expect(aktiveNorm('1')).not.toBeNull());
    expect(offeneOverlayArten(dom.host)).toEqual([]);
  },
);

it.each(['§', '99999'])(
  'zeigt bei %j die Öffnen-Ansicht und startet keinen Import',
  async (suchtext) => {
    await starten();
    await warm(`lexlata://oeffnen/${encodeURIComponent(suchtext)}`);
    await vi.waitFor(() => expect(text()).toContain('Kein Treffer für diesen Link.'));
    expect(offeneOverlayArten(dom.host)).toEqual(['suche']);
    expect(linkeingabe()?.value).toBe(suchtext);
    expect(native.fetch).not.toHaveBeenCalled();
  },
);

it('öffnet einen Öffnen-Link beim App-Start nach der Wiederherstellung', async () => {
  localStorage.setItem('lexlata.zuletztAngezeigt', JSON.stringify({ '["bund","bgb"]': 1 }));
  await starten('lexlata://oeffnen/Neuges');
  await schliesseImportAb('Neuges', true);
  await vi.waitFor(() => expect(text()).toContain('Inhalt Neuges'));
  expect(text()).not.toContain('Ziel bund');
});

it('verwirft die Meldung des Öffnen-Links mit geänderter Eingabe', async () => {
  await starten();
  await warm('lexlata://oeffnen/Unbekannt');
  await vi.waitFor(() => expect(text()).toContain('Kein Treffer für diesen Link.'));
  const eingabe = linkeingabe();
  assert(eingabe);
  const setzen = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')?.set;
  assert(setzen);
  await act(async () => {
    setzen.call(eingabe, 'BGB');
    eingabe.dispatchEvent(new Event('input', { bubbles: true }));
  });
  expect(text()).not.toContain('Kein Treffer für diesen Link.');
});

it('ein neuerer Öffnen-Link löst den laufenden ab', async () => {
  await starten();
  await warm('lexlata://oeffnen/Neuges');
  await vi.waitFor(() => expect(importe.has('Neuges')).toBe(true));
  await warm('lexlata://oeffnen/433%20BGB');
  await vi.waitFor(() => expect(aktiveNorm('p433')).not.toBeNull());
  await schliesseImportAb('Neuges', true);
  await act(async () => {});
  expect(text()).not.toContain('Inhalt Neuges');
  expect(aktiveNorm('p433')).not.toBeNull();
});

it('startet eine laufende Linköffnung bei erneuter Zustellung desselben Links nicht neu', async () => {
  await starten();
  const url = 'lexlata://de-bund/Neuges';
  await warm(url);
  await vi.waitFor(() => expect(importe.has('Neuges')).toBe(true));
  const fortschritt = () => leseBannerStand().find((b) => b.text.startsWith('Neuges wird'));
  const banner = fortschritt();
  assert(banner);
  await warm(url);
  await act(async () => {});
  expect(fortschritt()?.id).toBe(banner.id);
  expect(native.fetch).toHaveBeenCalledOnce();
  await schliesseImportAb('Neuges', true);
  await vi.waitFor(() => expect(text()).toContain('Inhalt Neuges'));
});

describe('vorübergehend unlesbarer Bestand vor der Trefferwahl', () => {
  let lesbar = true;
  beforeEach(() => {
    lesbar = false;
    io.vorLesen = (pfad) => {
      if (pfad.endsWith('gesetze/BGB_bund.xml') && !lesbar) throw new Error('Datei gesperrt');
      return undefined;
    };
  });
  async function gleicheErfolgreichAb() {
    lesbar = true;
    await act(async () => {
      await bereiteSuchverzeichnisVor([], { erneut: true });
    });
  }

  it('merkt den Öffnen-Link bis zum erfolgreichen Abgleich vor und öffnet ihn dann genau einmal', async () => {
    await starten();
    expect((await leseSuchverzeichnis()).eintraege.some((e) => e.status === 'nicht-lesbar')).toBe(
      true,
    );
    await warm('lexlata://oeffnen/433%20BGB');
    // Linkeingabe mit Meldung; der Auftrag bleibt trotzdem vorgemerkt.
    await vi.waitFor(() => expect(offeneOverlayArten(dom.host)).toEqual(['suche']));
    expect(linkeingabe()?.value).toBe('433 BGB');
    expect(text().split('Das Gesetz konnte nicht verlässlich geladen werden.')).toHaveLength(2);
    expect(aktiveNorm('p433')).toBeNull();
    expect(text()).not.toContain('Kein Treffer für diesen Link.');
    await gleicheErfolgreichAb();
    await vi.waitFor(() => expect(aktiveNorm('p433')).not.toBeNull());
    await vi.waitFor(() => expect(offeneOverlayArten(dom.host)).toEqual([]));
    // Ein weiterer erfolgreicher Abgleich wiederholt den erledigten Link nicht.
    await warm('lexlata://de-bund/bgb/1');
    await vi.waitFor(() => expect(aktiveNorm('p1')).not.toBeNull());
    await gleicheErfolgreichAb();
    await act(async () => {});
    expect(aktiveNorm('p1')).not.toBeNull();
    expect(aktiveNorm('p433')).toBeNull();
  });

  it.each([
    ['Treffer', 'Neuges'],
    ['fehlendes Normziel', '§ 9 Neuges'],
  ])(
    'öffnet das verlässlich bestimmte Importziel trotz während des Abrufs unlesbar gewordenem anderem Gesetz (%s)',
    async (fall, suchtext) => {
      lesbar = true;
      await starten();
      await warm(`lexlata://oeffnen/${encodeURIComponent(suchtext)}`);
      await vi.waitFor(() => expect(importe.has('Neuges')).toBe(true));
      lesbar = false;
      // Geänderter Dateistempel, damit der Abgleich die Datei neu liest.
      io.dateien.set('gesetze/BGB_bund.xml', `${io.dateien.get('gesetze/BGB_bund.xml')} `);
      await act(async () => {
        await bereiteSuchverzeichnisVor([], { erneut: true });
      });
      expect((await leseSuchverzeichnis()).eintraege.some((e) => e.status === 'nicht-lesbar')).toBe(
        true,
      );
      await schliesseImportAb('Neuges', true);
      await vi.waitFor(() => expect(text()).toContain('Inhalt Neuges'));
      expect(offeneOverlayArten(dom.host)).toEqual([]);
      expect(native.fetch).toHaveBeenCalledOnce();
      const hinweise = leseBannerStand().filter((banner) => banner.art === 'bedienhinweis');
      if (fall === 'Treffer') expect(hinweise).toEqual([]);
      else {
        expect(hinweise).toHaveLength(1);
        expect(hinweise[0]?.text).toMatch(/gewünschte Norm im importierten Gesetz nicht gefunden/);
      }
    },
  );

  it('wiederholt einen echten Leertreffer nach erfolgreichem Abgleich nicht', async () => {
    lesbar = true;
    await starten();
    await warm('lexlata://oeffnen/Unbekannt');
    await vi.waitFor(() => expect(offeneOverlayArten(dom.host)).toEqual(['suche']));
    await gleicheErfolgreichAb();
    await act(async () => {});
    expect(offeneOverlayArten(dom.host)).toEqual(['suche']);
    expect(text().split('Kein Treffer für diesen Link.')).toHaveLength(2);
  });
  it.each(['Normlink', 'ungültigen Link', 'ausdrücklich gewählte Norm'] as const)(
    'ein vorgemerkter Öffnen-Link bleibt nach %s auch bei erfolgreichem Abgleich wirkungslos',
    async (abloesung) => {
      await starten();
      await warm('lexlata://oeffnen/433%20BGB');
      await vi.waitFor(() => expect(offeneOverlayArten(dom.host)).toEqual(['suche']));
      if (abloesung === 'Normlink') {
        await warm('lexlata://de-bund/bgb/1');
        await vi.waitFor(() => expect(aktiveNorm('p1')).not.toBeNull());
      } else if (abloesung === 'ungültigen Link') {
        await warm('lexlata://ungültig');
        await vi.waitFor(() =>
          expect(leseBannerStand().map((b) => b.text)).toContainEqual(
            expect.stringContaining('Das gültige Format'),
          ),
        );
      } else {
        const eingabe = linkeingabe();
        assert(eingabe);
        await tippe(eingabe, '1 BGB');
        const zeile = await waehlbareZeile('§ 1');
        await act(async () => zeile.click());
        await vi.waitFor(() => expect(aktiveNorm('p1')).not.toBeNull());
      }
      await gleicheErfolgreichAb();
      await act(async () => {});
      await act(async () => {});
      expect(aktiveNorm('p433')).toBeNull();
      if (abloesung !== 'ungültigen Link') expect(aktiveNorm('p1')).not.toBeNull();
    },
  );
});

async function waehlbareZeile(beginn: string) {
  let zeile: HTMLElement | undefined;
  await vi.waitFor(async () => {
    await act(async () => {});
    zeile = [...dom.host.querySelectorAll<HTMLElement>('[data-idx]')].find((e) =>
      e.textContent?.replaceAll('\u00a0', ' ').startsWith(beginn),
    );
    expect(zeile).toBeDefined();
  });
  assert(zeile);
  return zeile;
}

it.each(['Normlink', 'ungültigen Link'] as const)(
  'ein Öffnen-Link mit verzögerter Suche wird durch einen neueren %s entwertet',
  async (abloesung) => {
    await starten();
    const verzeichnis = ausstehendesPromise<void>();
    const liest = vi.fn();
    io.vorLesen = (pfad) => {
      if (!pfad.endsWith('cache/suchverzeichnis.json')) return;
      liest();
      return verzeichnis.promise;
    };
    await warm('lexlata://oeffnen/Neuges');
    await vi.waitFor(() => expect(liest).toHaveBeenCalled());
    await warm(abloesung === 'Normlink' ? 'lexlata://de-bund/bgb/1' : 'lexlata://ungültig');
    io.vorLesen = () => undefined;
    await act(async () => verzeichnis.resolve());
    if (abloesung === 'Normlink') await vi.waitFor(() => expect(aktiveNorm('p1')).not.toBeNull());
    await act(async () => {});
    expect(importe.has('Neuges')).toBe(false);
    expect(native.fetch).not.toHaveBeenCalled();
    expect(offeneOverlayArten(dom.host)).toEqual([]);
  },
);

it('ein bereits begonnener Import eines abgelösten Öffnen-Links läuft weiter, ohne den neueren Normlink zu verdrängen', async () => {
  await starten();
  await warm('lexlata://oeffnen/Neuges');
  await schliesseImportAbBereit('Neuges');
  await warm('lexlata://de-bund/bgb/1');
  await vi.waitFor(() => expect(aktiveNorm('p1')).not.toBeNull());
  await schliesseImportAb('Neuges', true);
  await vi.waitFor(async () =>
    expect((await leseSuchverzeichnis()).eintraege.some((e) => e.kurztitel === 'Neuges')).toBe(
      true,
    ),
  );
  expect(text()).not.toContain('Inhalt Neuges');
  expect(aktiveNorm('p1')).not.toBeNull();
});

async function schliesseImportAbBereit(kurztitel: string) {
  await vi.waitFor(() => expect(importe.has(kurztitel)).toBe(true));
}

it('vor Abschluss des Starts verdrängt ein älterer Öffnen-Link den neueren Normlink nicht', async () => {
  const abfrage = ausstehendesPromise<string[] | null>();
  native.getCurrent.mockReturnValue(abfrage.promise);
  await act(async () => dom.root.render(<MobileApp />));
  await vi.waitFor(() => expect(native.getCurrent).toHaveBeenCalledTimes(1));
  await warm('lexlata://oeffnen/Neuges');
  await warm('lexlata://de-bund/bgb/1');
  await act(async () => abfrage.resolve(null));
  await vi.waitFor(() => expect(aktiveNorm('p1')).not.toBeNull());
  await act(async () => {});
  await act(async () => {});
  expect(importe.has('Neuges')).toBe(false);
  expect(native.fetch).not.toHaveBeenCalled();
  expect(aktiveNorm('p1')).not.toBeNull();
});

describe('gemeinsamer Importindexabgleich (Phase 1, P1-A2)', () => {
  const BUND_RESSOURCE = 'resources/importindizes/de-bund.xml';

  it.each(['lexlata://oeffnen/Neuges', 'lexlata://de-bund/neuges'])(
    'der Start wartet nicht auf verzögerte Indizes; das importbedürftige Ziel %s importiert erst nach dem Abgleich',
    async (url) => {
      const abgleich = ausstehendesPromise<void>();
      io.vorLesen = (pfad) => (pfad === BUND_RESSOURCE ? abgleich.promise : undefined);
      native.getCurrent.mockResolvedValue([url]);
      await act(async () => dom.root.render(<MobileApp />));
      await vi.waitFor(() => expect(dom.host.querySelector('.mobiler-startbildschirm')).toBeNull());
      await act(async () => {});
      await act(async () => {});
      expect(importe.has('Neuges')).toBe(false);
      expect(native.fetch).not.toHaveBeenCalled();
      await act(async () => abgleich.resolve());
      await schliesseImportAb('Neuges', true);
      await vi.waitFor(() => expect(text()).toContain('Inhalt Neuges'));
    },
  );

  it('ein Öffnen-Link wiederholt einen fehlgeschlagenen Abgleich und öffnet danach', async () => {
    let lesungen = 0;
    let fehlschlagen = true;
    io.vorLesen = (pfad) => {
      if (!pfad.startsWith('resources/importindizes/')) return undefined;
      if (pfad === BUND_RESSOURCE) lesungen++;
      return fehlschlagen ? Promise.reject(new Error('Ressource unlesbar')) : undefined;
    };
    const protokoll = vi.spyOn(console, 'error').mockImplementation(() => {});
    try {
      await starten();
      // Der Abgleich nach der ersten Anzeige schlägt fehl; die Ansicht bleibt bedienbar.
      await vi.waitFor(() => expect(lesungen).toBeGreaterThanOrEqual(1));
      const vorher = lesungen;
      fehlschlagen = false;
      await warm('lexlata://oeffnen/Neuges');
      await schliesseImportAb('Neuges', true);
      await vi.waitFor(() => expect(text()).toContain('Inhalt Neuges'));
      expect(lesungen).toBeGreaterThan(vorher);
    } finally {
      protokoll.mockRestore();
    }
  });
});

it.each(['lexlata://oeffnen/Neuges', 'lexlata://de-bund/neuges'])(
  'ein während der Startabfrage zugestellter Öffnen-Link gewinnt gegen deren spätere Antwort %s',
  async (startUrl) => {
    const abfrage = ausstehendesPromise<string[]>();
    native.getCurrent.mockReturnValue(abfrage.promise);
    await act(async () => dom.root.render(<MobileApp />));
    await vi.waitFor(() => expect(native.getCurrent).toHaveBeenCalledTimes(1));
    await warm('lexlata://oeffnen/433%20BGB');
    await act(async () => abfrage.resolve([startUrl]));
    await vi.waitFor(() => expect(aktiveNorm('p433')).not.toBeNull());
    await act(async () => {});
    expect(importe.has('Neuges')).toBe(false);
    expect(native.fetch).not.toHaveBeenCalled();
  },
);
