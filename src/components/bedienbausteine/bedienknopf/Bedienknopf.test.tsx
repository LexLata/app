// @vitest-environment jsdom
// Bedienknopf.test.tsx
// Native Buttonsemantik, Fokus, Drücken, deaktiviert und zugänglicher Name.
import { act } from 'react';
import { expect, it, vi } from 'vitest';
import { TextAnzeige } from '@/components/textanzeige/textanzeige.index';
import { stilBuehne } from '@/test/stil/stilBuehne';
import { Bedienknopf } from './bedienknopf.index';

const { rendere, finde, zeiger } = stilBuehne();

it('ist ein fokussierbarer nativer Button mit zugänglichem Namen', async () => {
  const klick = vi.fn();
  await rendere(
    <Bedienknopf stil={{ padding: 4 }} onClick={klick} beschriftung="Schließen">
      <svg />
    </Bedienknopf>,
  );
  const button = finde('button', HTMLButtonElement);
  expect(button.type).toBe('button');
  expect(button.getAttribute('aria-label')).toBe('Schließen');
  button.focus();
  expect(document.activeElement).toBe(button);
  await act(async () => button.click());
  expect(klick).toHaveBeenCalledTimes(1);
});

it('zeigt Drücken nur bei Touch, nicht bei Maus, und hebt es beim Loslassen auf', async () => {
  await rendere(
    <Bedienknopf stil={{ opacity: 1 }} onClick={() => {}}>
      <TextAnzeige text="Speichern" />
    </Bedienknopf>,
  );
  const button = finde('button', HTMLButtonElement);
  expect(button.textContent).toBe('Speichern');
  await zeiger(button, 'pointerdown', 'mouse');
  expect(button.dataset.gedrueckt).toBeUndefined();
  expect(button.style.opacity).toBe('1');
  await zeiger(button, 'pointerdown', 'touch');
  expect(button.dataset.gedrueckt).toBe('true');
  expect(button.style.opacity).toBe('0.7');
  await zeiger(button, 'pointerup', 'touch');
  expect(button.dataset.gedrueckt).toBeUndefined();
  await zeiger(button, 'pointerdown', 'touch');
  await zeiger(button, 'pointercancel', 'touch');
  expect(button.dataset.gedrueckt).toBeUndefined();
});

it('löst deaktiviert weder Klick noch Drück-Rückmeldung aus', async () => {
  const klick = vi.fn();
  await rendere(
    <Bedienknopf stil={{}} onClick={klick} disabled>
      <TextAnzeige text="Löschen" />
    </Bedienknopf>,
  );
  const button = finde('button', HTMLButtonElement);
  expect(button.disabled).toBe(true);
  await zeiger(button, 'pointerdown', 'touch');
  await act(async () => button.click());
  expect(klick).not.toHaveBeenCalled();
  expect(button.dataset.gedrueckt).toBeUndefined();
});
