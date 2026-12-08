// @vitest-environment jsdom
// Sperre gegen doppeltes Löschen: ein Vorgang zugleich, Sperrzustand, Fehlerfall.
import { act, useEffect } from 'react';
import { expect, it, vi } from 'vitest';
import { domTestWurzel } from '@/test/plattform/domTestWurzel';
import { gesetzesreferenz } from '@/test/gesetz/gesetzFabriken';
import type { Gesetzesreferenz } from '@/lib/domain/gesetz/gesetzTypes';
import { useGesetzLoeschung } from './useGesetzLoeschung';

const dom = domTestWurzel();
let ergebnis: ReturnType<typeof useGesetzLoeschung>;
const bgb = gesetzesreferenz({ kurztitel: 'BGB' });
const zpo = gesetzesreferenz({ kurztitel: 'ZPO' });

function Probe({ loeschen }: { loeschen: (referenz: Gesetzesreferenz) => Promise<unknown> }) {
  const aktuell = useGesetzLoeschung(loeschen);
  useEffect(() => {
    ergebnis = aktuell;
  });
  return null;
}
function offenerVorgang() {
  let beenden = () => {};
  let scheitern = (_fehler: Error) => {};
  const loeschen = vi.fn(
    () =>
      new Promise<void>((resolve, reject) => {
        beenden = resolve;
        scheitern = reject;
      }),
  );
  return { loeschen, beenden: () => beenden(), scheitern: (f: Error) => scheitern(f) };
}

it('führt während eines laufenden Löschvorgangs keinen weiteren aus und sperrt bis zum Ende', async () => {
  const vorgang = offenerVorgang();
  await act(async () => dom.root.render(<Probe loeschen={vorgang.loeschen} />));
  expect(ergebnis.loescht).toBe(false);
  let erstes = Promise.resolve(false);
  let zweites = Promise.resolve(true);
  await act(async () => {
    erstes = ergebnis.loesche(bgb);
    expect(ergebnis.laeuft()).toBe(true);
    zweites = ergebnis.loesche(zpo);
  });
  expect(await zweites).toBe(false);
  expect(vorgang.loeschen).toHaveBeenCalledExactlyOnceWith(bgb);
  expect(ergebnis.loescht).toBe(true);
  await act(async () => vorgang.beenden());
  expect(await erstes).toBe(true);
  expect(ergebnis.loescht).toBe(false);
  expect(ergebnis.laeuft()).toBe(false);
});

it('reicht eine Ablehnung weiter und gibt die Sperre danach frei', async () => {
  const vorgang = offenerVorgang();
  await act(async () => dom.root.render(<Probe loeschen={vorgang.loeschen} />));
  let lauf = Promise.resolve(false);
  await act(async () => {
    lauf = ergebnis.loesche(bgb);
  });
  const fehler = new Error('Datei belegt');
  await act(async () => {
    vorgang.scheitern(fehler);
    await expect(lauf).rejects.toBe(fehler);
  });
  expect(ergebnis.loescht).toBe(false);
  await act(async () => {
    void ergebnis.loesche(zpo);
  });
  expect(vorgang.loeschen).toHaveBeenLastCalledWith(zpo);
});
