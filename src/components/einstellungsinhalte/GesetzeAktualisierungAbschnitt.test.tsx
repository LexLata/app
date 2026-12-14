// @vitest-environment jsdom
// Untergruppe „Gesetze“ der Werkzeuge: Bedienung, deaktiviertes Datenbankintervall und
// Hinweise zur Intervallkombination nach der Warnformel, auf Desktop und Mobile gleich.
import { act, useState } from 'react';
import type { Root } from 'react-dom/client';
import { assert, beforeEach, expect, it, vi } from 'vitest';
import { domTestWurzel } from '@/test/plattform/domTestWurzel';
import type {
  DirektAktualisierungsintervall,
  DatenbankAktualisierungsintervall,
} from '@/lib/einstellungen/einstellungen.index';
import { GesetzeAktualisierungAbschnitt } from './GesetzeAktualisierungAbschnitt';

const plattform: { art: 'desktop' | 'mobile' } = vi.hoisted(() => ({ art: 'desktop' }));
vi.mock('@/hooks/einstellungen/useUiGroesse', async () => ({
  ...(await vi.importActual<object>('@/hooks/einstellungen/useUiGroesse')),
  useStilPlattformart: () => plattform.art,
  useUiSkalierungsFaktor: () => 1,
}));

const OHNE_DATENBANK =
  'Ohne automatische Aktualisierung über die LexLata-Datenbank müssen Gesetze regelmäßig vollständig aus den Originalquellen abgerufen und verarbeitet werden. Dies kann längere Zeit dauern und belastet die Originalquellen sowie Ihr Gerät.';
const HAEUFIG =
  'Bei dieser Kombination der Aktualisierungsintervalle können häufig vollständige Abrufe aus den Originalquellen erforderlich sein. Dies belastet die Originalquellen sowie Ihr Gerät.';
const KEINE = 'Gesetze werden nicht automatisch aktualisiert.';
const HINWEISE = [OHNE_DATENBANK, HAEUFIG, KEINE];

const wurzel = domTestWurzel();
let host: HTMLDivElement;
let root: Root;
const aenderungen: string[] = [];
beforeEach(() => {
  ({ host, root } = wurzel);
  document.body.append(host);
  aenderungen.length = 0;
});

function Harness(start: {
  verwenden: boolean;
  datenbank: DatenbankAktualisierungsintervall;
  direkt: DirektAktualisierungsintervall;
}) {
  const [verwenden, setVerwenden] = useState(start.verwenden);
  const [datenbank, setDatenbank] = useState(start.datenbank);
  const [direkt, setDirekt] = useState(start.direkt);
  return (
    <GesetzeAktualisierungAbschnitt
      datenbankVerwenden={verwenden}
      onDatenbankVerwendenAendern={(wert) => {
        aenderungen.push(`verwenden=${wert}`);
        setVerwenden(wert);
      }}
      datenbankIntervall={datenbank}
      onDatenbankIntervallAendern={(wert) => {
        aenderungen.push(`datenbank=${wert}`);
        setDatenbank(wert);
      }}
      direktIntervall={direkt}
      onDirektIntervallAendern={(wert) => {
        aenderungen.push(`direkt=${wert}`);
        setDirekt(wert);
      }}
    />
  );
}

function auswahl(id: string): HTMLSelectElement {
  const select = host.querySelector<HTMLSelectElement>(`#${id}`);
  assert(select);
  return select;
}
const datenbankAuswahl = () => auswahl('datenbank-aktualisierung-select');
const direktAuswahl = () => auswahl('auto-aktualisierung-select');
function checkbox(): HTMLLabelElement {
  const label = [...host.querySelectorAll('label')].find(
    (eintrag) => eintrag.textContent === 'LexLata-Datenbank verwenden',
  );
  assert(label);
  return label;
}
const angezeigteHinweise = () => HINWEISE.filter((text) => host.textContent.includes(text));

async function waehle(select: HTMLSelectElement, wert: string) {
  await act(async () => {
    select.value = wert;
    select.dispatchEvent(new Event('change', { bubbles: true }));
  });
}

it.each(['desktop', 'mobile'] as const)(
  'P30-A1 (%s): Standardwerte ohne Hinweis; Checkbox aus deaktiviert das Datenbankintervall und erhält den Wert',
  async (art) => {
    plattform.art = art;
    await act(async () =>
      root.render(<Harness verwenden datenbank="sechsstuendlich" direkt="woechentlich" />),
    );
    expect(datenbankAuswahl().value).toBe('sechsstuendlich');
    expect(direktAuswahl().value).toBe('woechentlich');
    expect(datenbankAuswahl().disabled).toBe(false);
    expect(angezeigteHinweise()).toEqual([]);

    await act(async () => checkbox().click());
    expect(datenbankAuswahl().disabled).toBe(true);
    expect(datenbankAuswahl().value).toBe('sechsstuendlich');
    expect(angezeigteHinweise()).toEqual([OHNE_DATENBANK]);
    // Direktintervall bleibt bedienbar.
    await waehle(direktAuswahl(), 'nie');
    expect(angezeigteHinweise()).toEqual([KEINE]);

    await act(async () => checkbox().click());
    expect(datenbankAuswahl().disabled).toBe(false);
    expect(datenbankAuswahl().value).toBe('sechsstuendlich');
    expect(angezeigteHinweise()).toEqual([]);
    expect(aenderungen).toEqual(['verwenden=false', 'direkt=nie', 'verwenden=true']);
  },
);

// Erwartung unabhängig hergeleitet: G täglich 12 h, wöchentlich/zweiwöchentlich 72 h;
// Warnung bei G <= 24 h + Datenbankintervall (stündlich 1, 6 h, täglich 24, wöchentlich 168 h).
it.each([
  // [verwenden, Datenbank, Direkt, erwarteter Hinweis]
  [true, 'stuendlich', 'taeglich', HAEUFIG], // 12 <= 25
  [true, 'sechsstuendlich', 'taeglich', HAEUFIG], // 12 <= 30
  [true, 'sechsstuendlich', 'woechentlich', null], // 72 > 30
  [true, 'taeglich', 'woechentlich', null], // 72 > 48
  [true, 'taeglich', 'zweiwoechentlich', null], // 72 > 48
  [true, 'woechentlich', 'woechentlich', HAEUFIG], // 72 <= 192
  [true, 'woechentlich', 'zweiwoechentlich', HAEUFIG],
  [true, 'stuendlich', 'zweiwoechentlich', null], // 72 > 25
  [true, 'nie', 'woechentlich', OHNE_DATENBANK],
  [false, 'stuendlich', 'zweiwoechentlich', OHNE_DATENBANK],
  [true, 'nie', 'nie', KEINE],
  [false, 'sechsstuendlich', 'nie', KEINE],
  [true, 'stuendlich', 'nie', null],
] as const)(
  'P30-A2: Datenbank %s, %s, direkt %s -> Hinweis %s',
  async (verwenden, datenbank, direkt, erwartet) => {
    plattform.art = 'desktop';
    await act(async () =>
      root.render(<Harness verwenden={verwenden} datenbank={datenbank} direkt={direkt} />),
    );
    expect(angezeigteHinweise()).toEqual(erwartet ? [erwartet] : []);
    // Rein informativ: keine Sperre der Auswahl, kein Dialog.
    expect(direktAuswahl().disabled).toBe(false);
    expect(host.querySelector('dialog, [role="dialog"]')).toBeNull();
  },
);

it('P30-A2: Wechsel auf tägliche Direktaktualisierung warnt auch bei stündlicher Datenbankaktualisierung', async () => {
  plattform.art = 'mobile';
  await act(async () =>
    root.render(<Harness verwenden datenbank="sechsstuendlich" direkt="woechentlich" />),
  );
  await waehle(datenbankAuswahl(), 'stuendlich');
  expect(angezeigteHinweise()).toEqual([]);
  await waehle(direktAuswahl(), 'taeglich');
  expect(angezeigteHinweise()).toEqual([HAEUFIG]);
  expect(aenderungen).toEqual(['datenbank=stuendlich', 'direkt=taeglich']);
});
