// @vitest-environment jsdom
// Einstellungsanzeigen.test.tsx
// Prüft Textblätter, native Optionsbeschriftungen und unveränderte Bedienaktionen der
// Einstellungsbausteine und der Seitenleiste (Kategorieninhalte: einstellungsinhalte.anzeigen.test.tsx).
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { TextAnzeige } from '@/components/textanzeige/textanzeige.index';
import {
  EinstellungenZeile,
  EinstellungenKategorieAbschnitt,
  EinstellungenCheckboxZeile,
} from '@/components/bedienbausteine/einstellungsbausteine/einstellungsbausteine.index';
import { EinstellungenSeitenleiste } from './EinstellungenSeitenleiste';
import { FarbAuswahlDropdown } from '@/components/bedienbausteine/einstellungsbausteine/einstellungsbausteine.index';
import { FARBWAHL_OPTIONEN } from '@/lib/einstellungen/einstellungen.index';

vi.mock('@/hooks/einstellungen/useUiGroesse', async (original) => ({
  ...(await original<typeof import('@/hooks/einstellungen/useUiGroesse')>()),
  useUiSkalierungsFaktor: () => 1,
  useStilPlattformart: () => 'desktop',
}));
vi.mock('@/lib/einstellungen/einstellungen.index', async (original) => ({
  ...(await original<typeof import('@/lib/einstellungen/einstellungen.index')>()),
  FARBWAHL_OPTIONEN: [
    { wert: 'blau', label: 'Art. 1 Abs. 1' },
    { wert: 'rot', label: '§ 2' },
  ],
}));

let host: HTMLDivElement;
let root: Root;
beforeEach(() => {
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true);
  host = document.createElement('div');
  document.body.append(host);
  root = createRoot(host);
});
afterEach(async () => {
  await act(async () => root.unmount());
  host.remove();
  vi.unstubAllGlobals();
});

it('schützt Kategorie und Checkbox am Anzeigeort und erhält Layout, Labelklick und Änderung', async () => {
  const onChange = vi.fn();
  await act(async () =>
    root.render(
      <EinstellungenKategorieAbschnitt id="ziel" titel="Art. 1 Abs. 1">
        <EinstellungenZeile label={<TextAnzeige element="label" text="Art. 1 Abs. 1" />}>
          <EinstellungenCheckboxZeile checked={false} onChange={onChange} text="Art. 1 Abs. 1" />
        </EinstellungenZeile>
      </EinstellungenKategorieAbschnitt>,
    ),
  );
  const section = host.querySelector('section')!;
  expect(section.id).toBe('ziel');
  expect(section.firstElementChild!.textContent).toBe('Art.\u00a01 Abs.\u00a01');
  const labels = host.querySelectorAll('label');
  expect(labels[0]!.textContent).toBe('Art.\u00a01 Abs.\u00a01');
  expect(labels[1]!.textContent).toBe('Art.\u00a01 Abs.\u00a01');
  await act(async () => labels[1]!.click());
  expect(onChange).toHaveBeenCalledExactlyOnceWith(true);
});

it('schützt Seitenleistenbeschriftungen und navigiert mit unveränderten IDs', async () => {
  const ziel = document.createElement('section');
  ziel.id = 'Art. 1';
  ziel.scrollIntoView = vi.fn();
  const kategorien = [{ id: 'Art. 1', titel: 'Art. 1 Abs. 1' }];
  // Das Sprungziel steht außerhalb des von React verwalteten Hosts.
  document.body.append(ziel);
  try {
    await act(async () =>
      root.render(
        <EinstellungenSeitenleiste
          kategorien={kategorien}
          aktiveId="Art. 1"
          fehlermeldungen={[]}
        />,
      ),
    );
    const button = host.querySelector('button')!;
    expect(button.textContent).toBe('Art.\u00a01 Abs.\u00a01');
    button.click();
    expect(ziel.scrollIntoView).toHaveBeenCalledWith({ behavior: 'smooth', block: 'start' });
    expect(kategorien[0]).toEqual({ id: 'Art. 1', titel: 'Art. 1 Abs. 1' });
  } finally {
    ziel.remove();
  }
});

it('zeigt Optionen als geschützten Plaintext und behält Originaldaten, Auswahl und Sperrung', async () => {
  const onAendern = vi.fn();
  await act(async () =>
    root.render(
      <FarbAuswahlDropdown id="farbe" wert="blau" onAendern={onAendern} previewVar="--akzent" />,
    ),
  );
  const select = host.querySelector('select')!;
  expect(select.options[0]!.textContent).toBe('Art.\u00a01 Abs.\u00a01');
  expect(select.options[0]!.children).toHaveLength(0);
  expect(select.value).toBe('blau');
  await act(async () => {
    select.value = 'rot';
    select.dispatchEvent(new Event('change', { bubbles: true }));
  });
  expect(onAendern).toHaveBeenCalledExactlyOnceWith('rot');
  expect(FARBWAHL_OPTIONEN[0]).toEqual({ wert: 'blau', label: 'Art. 1 Abs. 1' });
  await act(async () =>
    root.render(
      <FarbAuswahlDropdown
        id="farbe"
        wert="rot"
        onAendern={onAendern}
        previewVar="--akzent"
        disabled
      />,
    ),
  );
  expect(select.disabled).toBe(true);
  expect(select.value).toBe('rot');
});
