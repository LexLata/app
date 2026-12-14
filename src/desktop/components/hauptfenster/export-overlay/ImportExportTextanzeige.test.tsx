// @vitest-environment jsdom
// Prüft Exportauswahl, Textanzeige und Desktop-Tastenkürzel durch Bedienung.
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { UiGroesseContext } from '@/hooks/einstellungen/useUiGroesse';
import {
  ExportauswahlInhalt,
  useExportauswahl,
} from '@/components/dateiaustausch-bedienung/dateiaustausch-bedienung.index';
import { plattformFallsBekannt } from '@/lib/plattform/tauriHelpers';
import { ExportOverlay } from './ExportOverlay';

const { speichern } = vi.hoisted(() => ({ speichern: vi.fn(async () => null) }));
vi.mock('@/lib/plattform/tauriHelpers', async (original) => ({
  ...(await original<typeof import('@/lib/plattform/tauriHelpers')>()),
  plattformFallsBekannt: vi.fn(),
}));
vi.mock('@tauri-apps/plugin-dialog', () => ({ save: speichern }));

const referenz = { kurztitel: '§ 12 Abs. 1', normgeber: 'de-bund' };
const aktuellesGesetzLabel = 'Aktuelles Gesetz (§\u00a012 Abs.\u00a01)';
const beschriftungen = [
  aktuellesGesetzLabel,
  'Gesetze',
  'Markierungen',
  'Favoriten',
  'Nichtamtliche Titel',
  'Lesezeichen',
  'Gesetzeskurzbefehle',
  'Importindizes',
  'Einstellungen',
  'Vollständige Sammlung',
];

let host: HTMLElement;
let root: Root;

beforeEach(() => {
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true);
  host = document.createElement('main');
  document.body.append(host);
  root = createRoot(host);
  speichern.mockClear();
  vi.mocked(plattformFallsBekannt).mockReturnValue('windows');
});

afterEach(async () => {
  await act(async () => root.unmount());
  host.remove();
  vi.unstubAllGlobals();
});

async function oeffnen(
  aktuellesGesetz: typeof referenz | null = referenz,
  onSchliessen = () => {},
) {
  await act(async () =>
    root.render(<ExportOverlay aktuellesGesetz={aktuellesGesetz} onSchliessen={onSchliessen} />),
  );
}

function zeilen() {
  return Array.from(host.querySelectorAll('label'));
}

function checkbox(name: string) {
  const feld = zeilen()
    .find((zeile) => zeile.textContent?.startsWith(name))
    ?.querySelector('input');
  if (!feld) throw new Error(`Checkbox fehlt: ${name}`);
  return feld;
}

function auswahl() {
  return zeilen()
    .filter((zeile) => zeile.querySelector('input')?.checked)
    .map((zeile) =>
      (zeile.textContent ?? '').replace(/^Vollständige Sammlung.*$/u, 'Vollständige Sammlung'),
    );
}

function exportieren() {
  const button = Array.from(host.querySelectorAll('button')).find(
    (element) => element.textContent === 'Exportieren',
  );
  if (!button) throw new Error('Exportieren-Schaltfläche fehlt.');
  return button;
}

async function waehlen(name: string) {
  await act(async () => checkbox(name).click());
}

async function taste(key: string, modifier: KeyboardEventInit = {}) {
  await act(async () =>
    checkbox('Gesetze').dispatchEvent(
      new KeyboardEvent('keydown', { bubbles: true, key, ...modifier }),
    ),
  );
}

it('wählt das aktuelle Gesetz vor und lässt eine leere Auswahl ohne Export zu', async () => {
  await oeffnen();
  expect(auswahl()).toEqual([aktuellesGesetzLabel]);
  expect(zeilen()[0]?.textContent).toBe(aktuellesGesetzLabel);
  await waehlen(aktuellesGesetzLabel);
  expect(auswahl()).toEqual([]);
  expect(exportieren().disabled).toBe(true);
});

it('bietet ohne aktuelles Gesetz alle verbleibenden Kategorien an und wählt Gesetze vor', async () => {
  await oeffnen(null);
  expect(auswahl()).toEqual(['Gesetze']);
  expect(zeilen().map((zeile) => zeile.textContent)).toEqual([
    ...beschriftungen.slice(1, -1),
    expect.stringMatching(/^Vollständige Sammlung /u),
  ]);
});

it('kombiniert alle übrigen Kategorien mit genau einer Gesetzesauswahl und wählt Haken einzeln ab', async () => {
  await oeffnen();
  const globaleKategorien = beschriftungen.slice(2, -1);
  for (const name of globaleKategorien) await waehlen(name);
  expect(auswahl()).toEqual([aktuellesGesetzLabel, ...globaleKategorien]);

  await waehlen('Gesetze');
  expect(auswahl()).toEqual(['Gesetze', ...globaleKategorien]);
  await waehlen(aktuellesGesetzLabel);
  expect(auswahl()).toEqual([aktuellesGesetzLabel, ...globaleKategorien]);
  await waehlen(aktuellesGesetzLabel);
  expect(auswahl()).toEqual(globaleKategorien);
  await waehlen(aktuellesGesetzLabel);
  expect(auswahl()).toEqual([aktuellesGesetzLabel, ...globaleKategorien]);
  for (const name of globaleKategorien) {
    await waehlen(name);
    expect(checkbox(aktuellesGesetzLabel).checked).toBe(true);
    expect(checkbox(name).checked).toBe(false);
  }
  expect(auswahl()).toEqual([aktuellesGesetzLabel]);
});

it('schaltet die vollständige Sammlung gegenüber jeder anderen Kategorie in beiden Reihenfolgen exklusiv', async () => {
  await oeffnen();
  for (const name of beschriftungen.slice(0, -1)) {
    await waehlen('Vollständige Sammlung');
    expect(auswahl()).toEqual(['Vollständige Sammlung']);
    await waehlen(name);
    expect(auswahl()).toEqual([name]);
  }
  await waehlen('Vollständige Sammlung');
  await waehlen('Vollständige Sammlung');
  expect(auswahl()).toEqual([]);
});

it('markiert zehn eindeutige Desktop-Buchstaben und schaltet jeweils die zugehörige Kategorie', async () => {
  await oeffnen();
  const buchstaben = ['A', 'G', 'M', 'F', 'N', 'L', 'k', 'I', 'E', 'V'];
  expect(zeilen().map((zeile) => zeile.querySelector('strong')?.textContent)).toEqual(buchstaben);
  for (const [index, buchstabe] of buchstaben.entries()) {
    const beschriftung = beschriftungen[index];
    if (!beschriftung) throw new Error(`Beschriftung für ${buchstabe} fehlt.`);
    const feld = checkbox(beschriftung);
    const vorher = feld.checked;
    await taste(buchstabe.toLowerCase());
    expect(feld.checked).toBe(!vorher);
  }
  const markierung = checkbox('Gesetzeskurzbefehle').closest('label')?.querySelector('strong');
  expect(markierung?.textContent).toBe('k');
  expect(markierung?.style.textDecoration).toBe('underline');
  expect(markierung?.style.fontWeight).toBe('inherit');
});

it.each([
  ['windows', { ctrlKey: true }, { metaKey: true }],
  ['macos', { metaKey: true }, { ctrlKey: true }],
] as const)(
  'startet den vollständigen Export nur mit der Primärtaste und Enter auf %s',
  async (plattform, primaer, andereTaste) => {
    vi.mocked(plattformFallsBekannt).mockReturnValue(plattform);
    await oeffnen();
    await taste('e');
    for (const modifier of [
      andereTaste,
      { shiftKey: true },
      { altKey: true },
      { ...primaer, shiftKey: true },
    ]) {
      await taste('Enter', modifier);
    }
    expect(auswahl()).toEqual([aktuellesGesetzLabel, 'Einstellungen']);
    expect(speichern).not.toHaveBeenCalled();
    await taste('Enter', primaer);
    expect(auswahl()).toEqual(['Vollständige Sammlung']);
    expect(speichern).toHaveBeenCalledOnce();
  },
);

it('startet per Enter die bestehende Auswahl und behält die Auswahl bei Dialogabbruch', async () => {
  await oeffnen();
  await taste('e');
  await taste('a');
  await taste('Enter');
  expect(auswahl()).toEqual(['Einstellungen']);
  expect(speichern).toHaveBeenCalledOnce();
});

it('sperrt Schließen und weitere Exportstarts bis zum Ende des nativen Dialogs', async () => {
  const schliessen = vi.fn();
  let dialogAbbrechen!: (ergebnis: null) => void;
  speichern.mockReturnValueOnce(
    new Promise((resolve) => {
      dialogAbbrechen = resolve;
    }),
  );
  await oeffnen(null, schliessen);
  await waehlen('Einstellungen');
  await waehlen('Gesetze');
  await taste('Enter');
  expect(speichern).toHaveBeenCalledOnce();
  expect(checkbox('Einstellungen').disabled).toBe(true);
  await taste('Enter', { ctrlKey: true });
  await taste('Escape');
  expect(schliessen).not.toHaveBeenCalled();
  expect(speichern).toHaveBeenCalledOnce();
  expect(auswahl()).toEqual(['Einstellungen']);
  await act(async () => dialogAbbrechen(null));
  expect(checkbox('Einstellungen').disabled).toBe(false);
  await taste('Escape');
  expect(schliessen).toHaveBeenCalledOnce();
});

it('bietet die mobile Exportauswahl einschließlich Importindizes ohne Desktop-Tastenkürzel an', async () => {
  const exportAusfuehren = vi.fn(async () => 'abgebrochen' as const);
  function MobilerInhalt() {
    const steuerung = useExportauswahl(referenz, exportAusfuehren, () => {});
    return <ExportauswahlInhalt steuerung={steuerung} />;
  }
  await act(async () =>
    root.render(
      <UiGroesseContext.Provider value={{ faktor: 1, plattformart: 'mobile' }}>
        <MobilerInhalt />
      </UiGroesseContext.Provider>,
    ),
  );
  expect(zeilen().map((zeile) => zeile.textContent)).toEqual(beschriftungen);
  expect(host.querySelector('label strong')).toBeNull();
  expect(host.querySelector('[aria-keyshortcuts]')).toBeNull();
  await taste('i');
  await taste('Enter', { ctrlKey: true });
  expect(exportAusfuehren).not.toHaveBeenCalled();
  expect(auswahl()).toEqual([aktuellesGesetzLabel]);
  await waehlen('Importindizes');
  await act(async () => exportieren().click());
  expect(exportAusfuehren).toHaveBeenCalledExactlyOnceWith(
    new Set(['aktuellesGesetz', 'importindizes']),
  );
  await waehlen('Vollständige Sammlung');
  expect(auswahl()).toEqual(['Vollständige Sammlung']);
  await waehlen('Importindizes');
  expect(auswahl()).toEqual(['Importindizes']);
});
