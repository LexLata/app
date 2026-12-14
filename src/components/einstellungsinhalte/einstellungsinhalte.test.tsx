// @vitest-environment jsdom
// einstellungsinhalte.test.tsx
// Prüft die gemeinsamen Kategorien: „Allgemein“ (Labelzuordnungen, typisierte
// Auswahlaktionen, nur auf dem Desktop vorhandene Update-Option) und „Gesetzestext“
// (alle Optionen, plattformbezogener Schriftgrößenbereich, abhängige Breitenwahl).
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { AllgemeinAbschnitt } from './AllgemeinAbschnitt';
import { GesetzestextAbschnitt } from './GesetzestextAbschnitt';

const stil = vi.hoisted(() => {
  const anfang: { plattformart: 'desktop' | 'mobile'; faktor: number } = {
    plattformart: 'desktop',
    faktor: 1,
  };
  return anfang;
});

vi.mock('@/hooks/einstellungen/useUiGroesse', async (original) => ({
  ...(await original<typeof import('@/hooks/einstellungen/useUiGroesse')>()),
  useUiSkalierungsFaktor: () => stil.faktor,
  useStilPlattformart: () => stil.plattformart,
}));

let host: HTMLDivElement;
let root: Root;
beforeEach(() => {
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true);
  host = document.body.appendChild(document.createElement('div'));
  root = createRoot(host);
});
afterEach(async () => {
  await act(async () => root.unmount());
  host.remove();
  vi.unstubAllGlobals();
  stil.plattformart = 'desktop';
  stil.faktor = 1;
});

function finde<T extends Element = HTMLElement>(selektor: string): T {
  const gefunden = host.querySelector<T>(selektor);
  if (!gefunden) throw new Error(`Element fehlt: ${selektor}`);
  return gefunden;
}

async function waehle(id: string, wert: string) {
  await act(async () => {
    const auswahl = finde<HTMLSelectElement>(`#${id}`);
    auswahl.value = wert;
    auswahl.dispatchEvent(new Event('change', { bubbles: true }));
  });
}

it('ordnet Labels zu und meldet typisierte Auswahlwerte', async () => {
  const farbschema = vi.fn();
  const akzent = vi.fn();
  const groesse = vi.fn();
  const updates = vi.fn();
  await act(async () =>
    root.render(
      <AllgemeinAbschnitt
        farbschema="system"
        onFarbschemaAendern={farbschema}
        appAkzentfarbe="blau"
        onAppAkzentfarbeAendern={akzent}
        uiGroesse="normal"
        onUiGroesseAendern={groesse}
        appUpdates={{
          zustaendigkeit: { zustaendigkeit: 'selbstupdate', storeProduktlink: null },
          automatischSuchen: true,
          onAendern: updates,
        }}
      />,
    ),
  );
  expect([...host.querySelectorAll('label')].map((label) => label.control?.id)).toEqual([
    'farbschema-select',
    'app-akzentfarbe-select',
    'ui-groesse-select',
    // Checkbox „Automatisch nach Updates suchen“ hat keine eigene ID.
    '',
  ]);
  expect(
    [...host.querySelectorAll<HTMLOptionElement>('#farbschema-select option')].map((o) => [
      o.value,
      o.textContent,
    ]),
  ).toEqual([
    ['system', 'Wie System'],
    ['hell', 'Hell'],
    ['dunkel', 'Dunkel'],
  ]);
  await waehle('farbschema-select', 'dunkel');
  await waehle('ui-groesse-select', 'gross');
  await waehle('app-akzentfarbe-select', 'rot');
  expect(farbschema).toHaveBeenCalledExactlyOnceWith('dunkel');
  expect(groesse).toHaveBeenCalledExactlyOnceWith('gross');
  expect(akzent).toHaveBeenCalledExactlyOnceWith('rot');
  expect(host.textContent).toContain('Automatisch nach Updates suchen');
  await act(async () => finde<HTMLInputElement>('input[type="checkbox"]').click());
  expect(updates).toHaveBeenCalledExactlyOnceWith(false);
  expect([...host.querySelectorAll('option')].every((option) => option.children.length === 0)).toBe(
    true,
  );
});

it('zeigt ohne Update-Option (Mobile) keine Update-Suche', async () => {
  await act(async () =>
    root.render(
      <AllgemeinAbschnitt
        farbschema="hell"
        onFarbschemaAendern={vi.fn()}
        appAkzentfarbe="blau"
        onAppAkzentfarbeAendern={vi.fn()}
        uiGroesse="klein"
        onUiGroesseAendern={vi.fn()}
      />,
    ),
  );
  expect(host.textContent).not.toContain('Updates');
  expect(host.querySelector('input[type="checkbox"]')).toBeNull();
  expect(host.querySelectorAll('select')).toHaveLength(3);
});

function gesetzestextProps() {
  return {
    schriftgroesse: 15,
    onSchriftgroesseAendern: vi.fn(),
    schriftart: 'sans' as const,
    onSchriftartAendern: vi.fn(),
    zeilenabstand: 1.2,
    onZeilenabstandAendern: vi.fn(),
    satzNeuZeile: false,
    onSatzNeuZeileAendern: vi.fn(),
    blocksatz: false,
    onBlocksatzAendern: vi.fn(),
    silbentrennung: false,
    onSilbentrennungAendern: vi.fn(),
    randbreite: 'normal' as const,
    onRandbreiteAendern: vi.fn(),
    lesbareZeilenlaenge: true,
    onLesbareZeilenlaengeAendern: vi.fn(),
    lesbareZeilenlaengeBreite: 'normal' as const,
    onLesbareZeilenlaengeBreiteAendern: vi.fn(),
    strukturKontextLeisteGroesse: 'normal' as const,
    onStrukturKontextLeisteGroesseAendern: vi.fn(),
    gesetzestextAkzentfarbe: 'blau' as const,
    onGesetzestextAkzentfarbeAendern: vi.fn(),
  };
}

async function schiebe(regler: HTMLInputElement, wert: string) {
  await act(async () => {
    Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')?.set?.call(regler, wert);
    regler.dispatchEvent(new Event('input', { bubbles: true }));
  });
}

function klickeCheckbox(text: string) {
  const label = [...host.querySelectorAll('label')].find((l) => l.textContent === text);
  return act(async () => label?.click());
}

it('bietet alle Gesetzestextoptionen in fester Reihenfolge und meldet typisierte Werte', async () => {
  const props = gesetzestextProps();
  await act(async () => root.render(<GesetzestextAbschnitt {...props} />));
  const beschriftungen = [...host.querySelectorAll('label')].map((l) => l.textContent);
  expect(beschriftungen).toEqual([
    'Schriftgröße',
    'Schriftart',
    'Zeilenabstand',
    'Neue Zeile für jeden Satz',
    'Blocksatz',
    'Automatische Silbentrennung',
    'Lesbare Zeilenlänge',
    'Randbreite',
    'Größe der Kontextleiste',
    'Akzentfarbe für Gesetze',
  ]);
  const optionen = (id: string) =>
    [...host.querySelectorAll<HTMLOptionElement>(`#${id} option`)].map((o) => o.textContent);
  expect(optionen('schriftart-select')).toEqual(['Standard', 'Mit Serifen']);
  expect(optionen('zeilenabstand-select')).toEqual([
    '1,0',
    '1,1',
    '1,2',
    '1,3',
    '1,4',
    '1,6',
    '1,8',
    '2,0',
  ]);
  expect(optionen('zeilenlaenge-select')).toEqual(['Schmal', 'Normal', 'Breit']);
  expect(optionen('randbreite-select')).toEqual(['Schmal', 'Normal', 'Breit']);
  expect(optionen('strukturleiste-select')).toEqual(['Klein', 'Normal', 'Groß']);

  await schiebe(finde<HTMLInputElement>('#schriftgroesse-slider'), '18');
  await waehle('schriftart-select', 'serif');
  await waehle('zeilenabstand-select', '1.6');
  await klickeCheckbox('Neue Zeile für jeden Satz');
  await klickeCheckbox('Blocksatz');
  await klickeCheckbox('Automatische Silbentrennung');
  await klickeCheckbox('Lesbare Zeilenlänge');
  await waehle('zeilenlaenge-select', 'breit');
  await waehle('randbreite-select', 'schmal');
  await waehle('strukturleiste-select', 'gross');
  await waehle('gesetzestext-akzent-select', 'rot');
  expect(props.onSchriftgroesseAendern).toHaveBeenCalledExactlyOnceWith(18);
  expect(props.onSchriftartAendern).toHaveBeenCalledExactlyOnceWith('serif');
  expect(props.onZeilenabstandAendern).toHaveBeenCalledExactlyOnceWith(1.6);
  expect(props.onSatzNeuZeileAendern).toHaveBeenCalledExactlyOnceWith(true);
  expect(props.onBlocksatzAendern).toHaveBeenCalledExactlyOnceWith(true);
  expect(props.onSilbentrennungAendern).toHaveBeenCalledExactlyOnceWith(true);
  expect(props.onLesbareZeilenlaengeAendern).toHaveBeenCalledExactlyOnceWith(false);
  expect(props.onLesbareZeilenlaengeBreiteAendern).toHaveBeenCalledExactlyOnceWith('breit');
  expect(props.onRandbreiteAendern).toHaveBeenCalledExactlyOnceWith('schmal');
  expect(props.onStrukturKontextLeisteGroesseAendern).toHaveBeenCalledExactlyOnceWith('gross');
  expect(props.onGesetzestextAkzentfarbeAendern).toHaveBeenCalledExactlyOnceWith('rot');
});

it.each([
  ['desktop', '11', '24'],
  ['mobile', '10', '24'],
] as const)(
  'begrenzt die Schriftgröße plattformbezogen (%s) und zeigt sie ohne Einheit',
  async (plattformart, min, max) => {
    stil.plattformart = plattformart;
    await act(async () =>
      root.render(<GesetzestextAbschnitt {...gesetzestextProps()} schriftgroesse={Number(min)} />),
    );
    const regler = finde<HTMLInputElement>('#schriftgroesse-slider');
    expect([regler.min, regler.max, regler.value]).toEqual([min, max, min]);
    expect(host.firstElementChild!.textContent).toBe(`Schriftgröße${min}`);
    expect(host.textContent).not.toMatch(/\bpt\b/);
  },
);

it.each([
  ['klein', 0.9, '44px'],
  ['normal', 1, '44px'],
  ['gross', 1.15, '51px'],
] as const)('gibt dem mobilen Regler die Touch-Höhe (%s)', async (_stufe, faktor, hoehe) => {
  stil.plattformart = 'mobile';
  stil.faktor = faktor;
  await act(async () => root.render(<GesetzestextAbschnitt {...gesetzestextProps()} />));
  expect(finde<HTMLInputElement>('#schriftgroesse-slider').style.height).toBe(hoehe);
});

it('sperrt die abhängige Breitenwahl ohne lesbare Zeilenlänge und erhält ihren Wert', async () => {
  await act(async () =>
    root.render(
      <GesetzestextAbschnitt
        {...gesetzestextProps()}
        lesbareZeilenlaenge={false}
        lesbareZeilenlaengeBreite="breit"
      />,
    ),
  );
  const breite = finde<HTMLSelectElement>('#zeilenlaenge-select');
  const checkbox = [...host.querySelectorAll('label')].find(
    (l) => l.textContent === 'Lesbare Zeilenlänge',
  )?.control;
  expect(checkbox?.getAttribute('type')).toBe('checkbox');
  expect(breite).not.toBe(checkbox);
  expect(breite.getAttribute('aria-labelledby')).toBe('zeilenlaenge-beschriftung');
  expect([breite.disabled, breite.value]).toEqual([true, 'breit']);
});
