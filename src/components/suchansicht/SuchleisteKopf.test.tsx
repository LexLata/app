// @vitest-environment jsdom
// SuchleisteKopf.test.tsx
// Prüft den geschützten Hinweis bei unveränderten Suchwerten und Löschinteraktion.
import { act, createRef } from 'react';
import { createRoot } from 'react-dom/client';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';

beforeEach(() => vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true));
afterEach(() => vi.unstubAllGlobals());
import { SuchleisteKopf } from './SuchleisteKopf';
const stil = vi.hoisted((): { plattformart: 'desktop' | 'mobile' } => ({
  plattformart: 'desktop',
}));
vi.mock('@/hooks/einstellungen/useUiGroesse', () => ({
  useUiSkalierungsFaktor: () => 1,
  useStilPlattformart: () => stil.plattformart,
}));
afterEach(() => {
  stil.plattformart = 'desktop';
});

it('schützt den Platzhalter, erhält Originalwert und Ref und löscht mit Fokus', async () => {
  const host = document.createElement('div');
  document.body.append(host);
  const root = createRoot(host);
  const inputRef = createRef<HTMLInputElement>();
  const onChange = vi.fn();
  const original = '§  9999 Abs. 1';
  await act(async () =>
    root.render(
      <SuchleisteKopf
        value={original}
        onChange={onChange}
        platzhalter="Art. 1 Abs. 1"
        inputRef={inputRef}
      />,
    ),
  );
  expect(inputRef.current).toBe(host.querySelector('input'));
  expect(inputRef.current?.value).toBe(original);
  expect(inputRef.current?.placeholder).toBe('Art.\u00a01 Abs.\u00a01');
  await act(async () => {
    Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!.call(
      inputRef.current,
      'Art. 2',
    );
    inputRef.current!.dispatchEvent(new Event('input', { bubbles: true }));
  });
  expect(onChange).toHaveBeenCalledWith('Art. 2');
  await act(async () => host.querySelector('button')!.click());
  expect(onChange).toHaveBeenLastCalledWith('');
  expect(document.activeElement).toBe(inputRef.current);
  await act(async () => root.unmount());
  host.remove();
});

it('erhält gesperrte Originaleingaben mit Tabs und Zeilenumbruch', async () => {
  const host = document.createElement('div');
  const root = createRoot(host);
  const inputRef = createRef<HTMLInputElement>();
  const original = '§  9999\tAbs. 1\nArt. 2';
  await act(async () =>
    root.render(
      <SuchleisteKopf
        value={original}
        onChange={vi.fn()}
        platzhalter="§ 9999"
        disabled
        inputRef={inputRef}
      />,
    ),
  );
  // Native einzeilige Inputs entfernen Zeilenumbrüche; React erhält den Rohwert im Formularvertrag.
  expect(inputRef.current?.value).toBe(original.replaceAll('\n', ''));
  expect(inputRef.current?.disabled).toBe(true);
  expect(inputRef.current?.placeholder).toBe('§\u00a09999');
  expect(host.querySelector('button')).toBeNull();
  await act(async () => root.unmount());
});

it('behält den vollen unteren Abstand, wenn die Modusleiste wegfällt', async () => {
  const host = document.createElement('div');
  document.body.append(host);
  const root = createRoot(host);
  const kopf = () => {
    const element = host.firstElementChild;
    if (!(element instanceof HTMLElement)) throw new Error('Suchkopf fehlt');
    return element;
  };
  const zeige = (mitModusleiste: boolean) =>
    act(async () =>
      root.render(
        <SuchleisteKopf
          value=""
          onChange={vi.fn()}
          platzhalter="Suche"
          mitModusleiste={mitModusleiste}
        />,
      ),
    );
  await zeige(true);
  expect(kopf().style.paddingBottom).toBe('6px');
  // Etwa beim Einschalten des minimalistischen Modus in einem eingehängten Overlay.
  await zeige(false);
  expect(kopf().style.paddingBottom).toBe('14px');
  expect(kopf().style.borderBottom).toBe('1px solid var(--rahmen)');
  await act(async () => root.unmount());
  host.remove();
});

it('ordnet mobil Zurück, Suchfeld, Löschen und Menü in einer Zeile mit zugänglichen Namen', async () => {
  stil.plattformart = 'mobile';
  const host = document.createElement('div');
  document.body.append(host);
  const root = createRoot(host);
  const inputRef = createRef<HTMLInputElement>();
  const onChange = vi.fn();
  await act(async () =>
    root.render(
      <SuchleisteKopf
        value="BGB"
        onChange={onChange}
        platzhalter="Suche"
        beschriftung="Gesetz oder Norm suchen"
        inputRef={inputRef}
        mitModusleiste
        vorn={<button aria-label="Zurück" />}
        aktionen={<button aria-label="Menü" />}
      />,
    ),
  );
  const zeile = host.firstElementChild;
  if (!(zeile instanceof HTMLElement)) throw new Error('Suchkopf fehlt');
  expect(zeile.style.display).toBe('flex');
  expect(
    [...zeile.children].map(
      (kind) => kind.getAttribute('aria-label') ?? kind.getAttribute('title'),
    ),
  ).toEqual(['Zurück', 'Gesetz oder Norm suchen', 'Eingabe löschen', 'Menü']);
  // Mobil oben wie unten kompakt; die Leiste trägt die Trennlinie.
  expect([zeile.style.paddingTop, zeile.style.paddingBottom]).toEqual(['6px', '6px']);
  expect(zeile.style.borderBottom).toBe('');
  const loeschen = host.querySelector<HTMLButtonElement>('button[aria-label="Eingabe löschen"]');
  expect(loeschen?.style.minHeight).toBe('44px');
  await act(async () => loeschen?.click());
  expect(onChange).toHaveBeenLastCalledWith('');
  expect(document.activeElement).toBe(inputRef.current);
  await act(async () => root.unmount());
  host.remove();
});
