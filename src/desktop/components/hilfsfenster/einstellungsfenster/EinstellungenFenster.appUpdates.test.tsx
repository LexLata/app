// @vitest-environment jsdom
// EinstellungenFenster.appUpdates.test.tsx
// Bedienung der Einstellung „Automatisch nach Updates suchen“ im echten Einstellungsfenster.
import { io, nativeAttrappeZuruecksetzen } from '@/test/einfuehrung/einfuehrungNativeAttrappe';
import { act } from 'react';
import { beforeEach, expect, it, vi } from 'vitest';
import { domTestWurzel } from '@/test/plattform/domTestWurzel';
import EinstellungenFenster from './EinstellungenFenster';
import { wendeEinstellungenXMLAn } from '@/lib/einstellungen/einstellungen.index';

const dom = domTestWurzel();
beforeEach(() => {
  nativeAttrappeZuruecksetzen();
  localStorage.clear();
  vi.stubGlobal(
    'IntersectionObserver',
    class {
      observe() {}
      disconnect() {}
    },
  );
});

it('bietet „Automatisch nach Updates suchen“ zuletzt unter Allgemein an, standardmäßig an, und speichert das Umschalten', async () => {
  await act(async () => dom.root.render(<EinstellungenFenster />));
  const label = [...dom.host.querySelectorAll('label')].find(
    (element) => element.textContent === 'Automatisch nach Updates suchen',
  );
  expect(label).toBeDefined();
  expect(label?.nextElementSibling).toBeNull();
  expect(label?.closest('#allgemein')).not.toBeNull();
  const checkbox = label?.querySelector('input');
  expect(checkbox?.checked).toBe(true);

  await act(async () => checkbox?.click());
  expect(checkbox?.checked).toBe(false);
  expect(localStorage.getItem('lexlata.appUpdatesAutomatischSuchen')).toBe('false');

  await act(async () => checkbox?.click());
  expect(localStorage.getItem('lexlata.appUpdatesAutomatischSuchen')).toBe('true');
});

it('schaltet nach Import einer Einstellungsdatei ohne das Element wieder ein', async () => {
  localStorage.setItem('lexlata.appUpdatesAutomatischSuchen', 'false');
  await act(async () => dom.root.render(<EinstellungenFenster />));
  const checkbox = () =>
    [...dom.host.querySelectorAll('label')]
      .find((element) => element.textContent === 'Automatisch nach Updates suchen')
      ?.querySelector('input');
  expect(checkbox()?.checked).toBe(false);
  await act(async () =>
    wendeEinstellungenXMLAn(
      '<einstellungen version="1" plattform="desktop"><verarbeitungszeit>2026-10-24T00:00:00Z</verarbeitungszeit><farbschema>hell</farbschema></einstellungen>',
    ),
  );
  expect(checkbox()?.checked).toBe(true);
});

it('zeigt den Store-Hinweis und öffnet die feste Produktseite', async () => {
  const standard = io.invoke.getMockImplementation();
  const produktlink = 'https://apps.microsoft.com/detail/9MSN4T17Q82B';
  io.invoke.mockImplementation(async (name, args) => {
    if (name === 'app_update_zustaendigkeit')
      return { zustaendigkeit: 'windowsPaketverwaltung', storeProduktlink: produktlink };
    if (name === 'app_update_store_produktseite_oeffnen') return;
    return standard?.(name, args);
  });
  await act(async () => dom.root.render(<EinstellungenFenster />));

  const allgemein = dom.host.querySelector('#allgemein');
  expect(allgemein?.textContent).toContain(
    'LexLata wird über den Microsoft Store aktualisiert. Die automatische Aktualisierung richtet sich nach den Store-Einstellungen.',
  );
  expect(allgemein?.textContent).not.toContain('Automatisch nach Updates suchen');
  const link = allgemein?.querySelector('a');
  expect(link?.getAttribute('href')).toBe(produktlink);
  await act(async () => link?.click());
  expect(io.invoke).toHaveBeenCalledWith('app_update_store_produktseite_oeffnen');
});

it('erklärt die gesperrte Suche bei unbekanntem Windows-Paketkontext ohne Store-Hinweis', async () => {
  const standard = io.invoke.getMockImplementation();
  io.invoke.mockImplementation(async (name, args) => {
    if (name === 'app_update_zustaendigkeit')
      return { zustaendigkeit: 'windowsPaketkontextUnbekannt', storeProduktlink: null };
    return standard?.(name, args);
  });
  await act(async () => dom.root.render(<EinstellungenFenster />));

  const allgemein = dom.host.querySelector('#allgemein');
  expect(allgemein?.textContent).toContain('Die App-Update-Suche ist deaktiviert.');
  expect(allgemein?.textContent).not.toMatch(/Microsoft Store|Automatisch nach Updates suchen/);
  expect(allgemein?.querySelector('a')).toBeNull();
});
