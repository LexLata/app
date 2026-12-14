// @vitest-environment jsdom
// Prüft die Aufnahme mit echten Fokus- und Tastaturereignissen.
import { act, useState } from 'react';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { domTestWurzel } from '@/test/plattform/domTestWurzel';
import { emitTo } from '@tauri-apps/api/event';
import { KurzbefehlChip } from './Gesetzesuebersicht.kurzbefehlChip';
import { ladeAlleGesetzeskurzbefehle } from '@/lib/persistenz/nutzerdaten/gesetzeskurzbefehlSpeicher';
import { gesetzesreferenzSchluessel } from '@/lib/domain/gesetz/gesetzesreferenz';
import type { Gesetzeskurzbefehl } from '@/lib/plattform/tastenkuerzel/tastenkuerzel.index';

const datei = vi.hoisted(() => ({
  inhalt: null as string | null,
  schreiben: vi.fn(),
  loeschen: vi.fn(),
}));
vi.mock('@/lib/persistenz/kern/kern.index', async (original) => ({
  ...(await original<typeof import('@/lib/persistenz/kern/kern.index')>()),
  appDatenLesenGeschuetzt: async () => datei.inhalt,
  mitDateiSperre: async (_pfad: string, aktion: (token: string) => unknown) => aktion('test'),
  sicherstelleOrdner: async () => undefined,
  nutzerdatenSchreiben: datei.schreiben,
  sichereNutzerdatenVorAenderung: async () => undefined,
  appDatenLoeschen: datei.loeschen,
}));
vi.mock('@tauri-apps/api/event', () => ({ emitTo: vi.fn() }));
vi.mock('@/lib/plattform/tauriHelpers', () => ({
  holePlattform: async () => 'macos',
  plattformFallsBekannt: () => 'macos',
}));

const gesetze = [
  { kurztitel: 'BGB', normgeber: 'de-bund' },
  { kurztitel: 'GG', normgeber: 'de-bund' },
];
const x = (kurztitel: string, taste: string) =>
  `<gesetzeskurzbefehl><gesetz normgeber="de-bund">${kurztitel}</gesetz><taste primaer="true">${taste}</taste></gesetzeskurzbefehl>`;
const xml = (kurzbefehle: string) =>
  `<gesetzeskurzbefehle><inhalt>${kurzbefehle}</inhalt></gesetzeskurzbefehle>`;
const dom = domTestWurzel();

beforeEach(() => {
  vi.clearAllMocks();
  datei.inhalt = xml(x('BGB', 'b') + x('GG', 'g'));
  datei.schreiben.mockImplementation(async (_pfad: string, inhalt: string) => {
    datei.inhalt = inhalt;
  });
  datei.loeschen.mockImplementation(async () => {
    datei.inhalt = null;
  });
  document.body.append(dom.host);
});

afterEach(() => dom.host.remove());

async function anzeigen() {
  function Probe({ eingelesen }: { eingelesen: Record<string, Gesetzeskurzbefehl> }) {
    const [bestand, setBestand] = useState(eingelesen);
    const [aufnahme, setAufnahme] = useState<string | null>(null);
    return (
      <>
        <button type="button">Außerhalb</button>
        {gesetze.map((gesetz) => {
          const schluessel = gesetzesreferenzSchluessel(gesetz);
          return (
            <section key={schluessel} aria-label={gesetz.kurztitel}>
              <KurzbefehlChip
                aufnahme={aufnahme === schluessel ? { beispiel: null } : null}
                gesetz={gesetz}
                kurzbefehl={bestand[schluessel] ?? null}
                aktiv
                rowHovered
                anyRecording={aufnahme !== null && aufnahme !== schluessel}
                onSelektieren={() => {}}
                onRecordingStart={() => setAufnahme(schluessel)}
                onRecordingStop={() =>
                  setAufnahme((aktuell) => (aktuell === schluessel ? null : aktuell))
                }
                onGesetzeskurzbefehleGeaendert={() =>
                  void ladeAlleGesetzeskurzbefehle().then(setBestand)
                }
              />
            </section>
          );
        })}
      </>
    );
  }
  const eingelesen = await ladeAlleGesetzeskurzbefehle();
  await act(async () => dom.root.render(<Probe eingelesen={eingelesen} />));
}

function chip(gesetz = 'BGB'): HTMLElement {
  const feld = dom.host.querySelector<HTMLElement>(`[aria-label="${gesetz}"] > div`);
  if (!feld) throw new Error('Kurzbefehl fehlt');
  return feld;
}

async function anklicken(gesetz?: string) {
  await act(async () => chip(gesetz).click());
}

function taste(key: string, init?: KeyboardEventInit) {
  return document.activeElement?.dispatchEvent(
    new KeyboardEvent('keydown', {
      key,
      bubbles: true,
      cancelable: true,
      ...init,
    }),
  );
}

it('wartet bei Modifier und Komposition und speichert eine freie Control-Kombination', async () => {
  await anzeigen();
  await anklicken();
  expect(document.activeElement).toBe(chip());
  await act(async () => {
    taste('Control', { ctrlKey: true });
    taste('Process', { isComposing: true });
  });
  expect(chip().textContent).toBe('Drücken Sie eine Tastenkombination.');
  expect(datei.schreiben).not.toHaveBeenCalled();
  await act(async () => taste('L', { code: 'KeyL', ctrlKey: true, shiftKey: true }));
  expect(chip().textContent).toBe('⌃ ⇧ L');
  expect(datei.schreiben).toHaveBeenCalledOnce();
  expect(emitTo).toHaveBeenCalledOnce();
});

it('zeigt den Ablehnungsgrund und erhält die vorige Belegung bis zum nächsten Versuch', async () => {
  await anzeigen();
  await anklicken();
  await act(async () => taste('\f', { code: 'KeyL', ctrlKey: true }));
  expect(chip().textContent).toBe('Vom Betriebssystem belegt');
  expect(datei.schreiben).not.toHaveBeenCalled();
  await anklicken();
  await act(async () => taste('Escape'));
  expect(chip().textContent).toBe('⌘ B');
  expect(emitTo).not.toHaveBeenCalled();
});

it('bricht bei Fokusverlust vor dem Schreiben ab', async () => {
  await anzeigen();
  await anklicken();
  await act(async () => {
    dom.host.querySelector('button')?.focus();
    taste('l', { ctrlKey: true, shiftKey: true });
  });
  expect(chip().textContent).toBe('⌘ B');
  expect(datei.schreiben).not.toHaveBeenCalled();
});

it.each(['Delete', 'Backspace', 'Escape'])('prüft modifiziertes %s als Kurzbefehl', async (key) => {
  await anzeigen();
  await anklicken();
  await act(async () => taste(key, { metaKey: true, shiftKey: true }));
  expect(datei.schreiben).toHaveBeenCalledOnce();
  expect(datei.inhalt).toContain(`shift="true">${key.toLowerCase()}</taste>`);
  expect(chip().textContent).not.toBe('+ Kurzbefehl');
});

it.each(['Delete', 'Backspace'])('löscht mit unmodifiziertem %s', async (key) => {
  await anzeigen();
  await anklicken();
  await act(async () => taste(key));
  expect(chip().textContent).toBe('+ Kurzbefehl');
  expect(datei.inhalt).not.toContain('BGB');
  expect(emitTo).toHaveBeenCalledOnce();
});

it('lässt einen begonnenen Auftrag fertiglaufen und schützt eine neuere Aufnahme', async () => {
  await anzeigen();
  let speichere: (() => void) | undefined;
  datei.schreiben.mockImplementationOnce(
    (_pfad: string, inhalt: string) =>
      new Promise<void>((aufloesen) => {
        speichere = () => {
          datei.inhalt = inhalt;
          aufloesen();
        };
      }),
  );
  await anklicken();
  await act(async () => {
    taste('L', { ctrlKey: true, shiftKey: true, repeat: true });
    expect(datei.schreiben).not.toHaveBeenCalled();
    taste('L', { ctrlKey: true, shiftKey: true });
    expect(taste('Delete')).toBe(false);
    expect(taste('Escape')).toBe(false);
  });
  expect(datei.schreiben).toHaveBeenCalledOnce();
  expect(chip().textContent).toBe('Drücken Sie eine Tastenkombination.');
  await anklicken('GG');
  const neu = chip('GG');
  expect(document.activeElement).toBe(neu);
  await act(async () => speichere?.());
  expect(chip().textContent).toBe('⌃ ⇧ L');
  expect(chip('GG')).toBe(neu);
  expect(neu.textContent).toBe('Drücken Sie eine Tastenkombination.');
  expect(document.activeElement).toBe(neu);
  expect(emitTo).toHaveBeenCalledOnce();
});

it.each(['Delete', 'L'])(
  'zeigt einen Schreibfehler für %s und bewahrt die Belegung',
  async (key) => {
    await anzeigen();
    const protokoll = vi.spyOn(console, 'error').mockImplementation(() => {});
    try {
      datei.schreiben.mockRejectedValueOnce(new Error('Datei gesperrt'));
      await anklicken();
      await act(async () => taste(key, key === 'L' ? { ctrlKey: true, shiftKey: true } : {}));
      expect(chip().textContent).toBe('Konnte nicht gespeichert werden');
      expect(datei.inhalt).toContain(x('BGB', 'b'));
      expect(emitTo).not.toHaveBeenCalled();
      await anklicken();
      await act(async () => taste('Escape'));
      expect(chip().textContent).toBe('⌘ B');
    } finally {
      protokoll.mockRestore();
    }
  },
);
