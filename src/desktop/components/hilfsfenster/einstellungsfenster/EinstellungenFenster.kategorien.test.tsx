// @vitest-environment jsdom
// EinstellungenFenster.kategorien.test.tsx
// Gemeinsame Kategorien im echten Desktop-Einstellungsfenster: unveränderte
// Kategorienavigation, Gesetzestext mit sofortiger Speicherung jedes Reglerwerts,
// Werkzeuge mit Desktop-Seitenleisten und sofortiger Speicherung je Option.
import { nativeAttrappeZuruecksetzen } from '@/test/einfuehrung/einfuehrungNativeAttrappe';
import { act } from 'react';
import { assert, beforeEach, expect, it, vi } from 'vitest';
import { domTestWurzel } from '@/test/plattform/domTestWurzel';
import EinstellungenFenster from './EinstellungenFenster';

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

// Wie eine Nutzereingabe: Reacts Wertverfolgung über den nativen Setter umgehen.
const setzeWert = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')?.set;

async function schiebe(regler: HTMLInputElement | null, wert: string) {
  assert(regler);
  await act(async () => {
    setzeWert?.call(regler, wert);
    regler.dispatchEvent(new Event('input', { bubbles: true }));
  });
}

it('speichert jeden Schriftgrößenwert sofort innerhalb der Desktop-Grenzen', async () => {
  await act(async () => dom.root.render(<EinstellungenFenster />));
  expect([...dom.host.querySelectorAll('section')].map((s) => s.id)).toEqual([
    'allgemein',
    'gesetzestext',
    'werkzeuge',
    'erweitert',
  ]);
  const regler = dom.host.querySelector<HTMLInputElement>('#gesetzestext #schriftgroesse-slider');
  expect([regler?.min, regler?.max]).toEqual(['11', '24']);
  await schiebe(regler, '16');
  expect(localStorage.getItem('lexlata.schriftgroesse')).toBe('16');
  await schiebe(regler, '24');
  expect(localStorage.getItem('lexlata.schriftgroesse')).toBe('24');
  expect(regler?.value).toBe('24');
  expect(dom.host.querySelector('#gesetzestext')?.textContent).toContain('Schriftgröße24');

  const rand = dom.host.querySelector<HTMLSelectElement>('#randbreite-select');
  assert(rand);
  await act(async () => {
    rand.value = 'breit';
    rand.dispatchEvent(new Event('change', { bubbles: true }));
  });
  expect(localStorage.getItem('lexlata.randbreite')).toBe('breit');
  expect(dom.host.textContent).not.toMatch(/\d pt/);
});

const werkzeuge = () => dom.host.querySelector<HTMLElement>('#werkzeuge');

async function waehle(id: string, wert: string) {
  const auswahl = werkzeuge()?.querySelector<HTMLSelectElement>(`#${id}`);
  assert(auswahl);
  await act(async () => {
    auswahl.value = wert;
    auswahl.dispatchEvent(new Event('change', { bubbles: true }));
  });
}

async function klicke(text: string) {
  const label = [...(werkzeuge()?.querySelectorAll('label') ?? [])].find(
    (l) => l.textContent?.replace(/\s+/g, ' ') === text,
  );
  assert(label);
  await act(async () => label.click());
}

it('speichert jede Werkzeug-Option sofort und zeigt nur die Desktop-Seitenleisten', async () => {
  await act(async () => dom.root.render(<EinstellungenFenster />));
  const text = werkzeuge()?.textContent ?? '';
  expect(text).toContain('Seitenleisten');
  expect(dom.host.querySelector('#seitenleistengroesse-select')).toBeNull();
  expect(text).not.toContain('Seitenleiste links anzeigen');

  const faelle: [() => Promise<void>, string, string][] = [
    [
      () => waehle('auto-aktualisierung-select', 'nie'),
      'lexlata.direktAktualisierungsintervall',
      'nie',
    ],
    [
      () => waehle('datenbank-aktualisierung-select', 'taeglich'),
      'lexlata.datenbankAktualisierungsintervall',
      'taeglich',
    ],
    [() => klicke('LexLata-Datenbank verwenden'), 'lexlata.datenbankVerwenden', 'false'],
    [() => waehle('markierungsfarbe-select', 'rot'), 'lexlata.markierungsfarbe', 'rot'],
    [() => klicke('Markierungen deaktivieren'), 'lexlata.markierungenDeaktiviert', 'true'],
    [() => waehle('leisten-schriftgroesse-select', '16'), 'lexlata.leistenSchriftgroesse', '16'],
    [
      () => klicke('Tastenkürzel in Seitenleisten aktivieren'),
      'lexlata.seitenleistenTastenkuerzel',
      'true',
    ],
    [
      () => klicke('Leisten tauschen: Favoriten links, Lesezeichen rechts'),
      'lexlata.leistenTauschen',
      'true',
    ],
    [() => klicke('Abkürzungen ohne Punkt (Abs statt Abs.)'), 'lexlata.zitatOhnePunkt', 'true'],
    [
      () => klicke('Absätze als römische Zahlen (Abs. 1 → I)'),
      'lexlata.zitatRoemischeAbsaetze',
      'true',
    ],
    [
      () => klicke('Abkürzungen nutzen (Abs., Nr., S., lit., UAbs.)'),
      'lexlata.zitatAbkuerzungenAktiv',
      'false',
    ],
  ];
  for (const [aktion, schluessel, wert] of faelle) {
    await aktion();
    expect(localStorage.getItem(schluessel), schluessel).toBe(wert);
  }
});
