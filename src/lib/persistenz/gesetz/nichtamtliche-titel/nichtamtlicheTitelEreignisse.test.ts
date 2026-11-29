import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { gesetzesreferenz } from '@/test/gesetz/gesetzFabriken';
import {
  beiNichtamtlicheTitelGeschrieben,
  beiSpeicherBatchAbgeschlossen,
  istSpeicherBatchRuhig,
  warteAufSpeicherBatchAbschluss,
} from '@/lib/persistenz/gesetz/gesetz.index';
import { meldeNichtamtlicheTitelGeschrieben } from './nichtamtlicheTitelEreignisse';

const abmeldungen: Array<() => void> = [];
beforeEach(() => vi.useFakeTimers());
afterEach(() => {
  for (const abmelden of abmeldungen.splice(0)) abmelden();
  vi.useRealTimers();
});

describe('beiNichtamtlicheTitelGeschrieben', () => {
  it('benachrichtigt einen angemeldeten Subscriber sofort und synchron', () => {
    const fn = vi.fn();
    const abmelden = beiNichtamtlicheTitelGeschrieben(fn);
    meldeNichtamtlicheTitelGeschrieben(gesetzesreferenz({ kurztitel: 'BGB' }));
    expect(fn).toHaveBeenCalledExactlyOnceWith(gesetzesreferenz({ kurztitel: 'BGB' }));
    abmelden();
  });

  it('meldet eine Titelarchivierung sofort, ohne den Gesetzbestand-Batch auszulösen', async () => {
    const titelFn = vi.fn();
    const gesetzFn = vi.fn();
    abmeldungen.push(beiSpeicherBatchAbgeschlossen(gesetzFn));
    abmeldungen.push(beiNichtamtlicheTitelGeschrieben(titelFn));
    // Derselbe Kanal wird nach bestätigtem Schreiben oder Entfernen verwendet.
    meldeNichtamtlicheTitelGeschrieben(gesetzesreferenz({ kurztitel: 'GG' }));
    expect(titelFn).toHaveBeenCalledExactlyOnceWith(gesetzesreferenz({ kurztitel: 'GG' }));
    expect(istSpeicherBatchRuhig()).toBe(true);
    await warteAufSpeicherBatchAbschluss();
    expect(gesetzFn).not.toHaveBeenCalled();
  });

  it('mehrere Subscriber werden unabhängig voneinander benachrichtigt', () => {
    const fn1 = vi.fn();
    const fn2 = vi.fn();
    const abmelden1 = beiNichtamtlicheTitelGeschrieben(fn1);
    const abmelden2 = beiNichtamtlicheTitelGeschrieben(fn2);

    meldeNichtamtlicheTitelGeschrieben(gesetzesreferenz({ kurztitel: 'GG' }));

    expect(fn1).toHaveBeenCalledExactlyOnceWith(gesetzesreferenz({ kurztitel: 'GG' }));
    expect(fn2).toHaveBeenCalledExactlyOnceWith(gesetzesreferenz({ kurztitel: 'GG' }));
    abmelden1();
    abmelden2();
  });

  it('die zurückgegebene Abmeldefunktion verhindert weitere Aufrufe des Subscribers', () => {
    const fn = vi.fn();
    const abmelden = beiNichtamtlicheTitelGeschrieben(fn);
    abmelden();

    meldeNichtamtlicheTitelGeschrieben(gesetzesreferenz({ kurztitel: 'BGB' }));

    expect(fn).not.toHaveBeenCalled();
  });

  it('meldeNichtamtlicheTitelGeschrieben ohne jeden Subscriber wirft nicht', () => {
    expect(() =>
      meldeNichtamtlicheTitelGeschrieben(gesetzesreferenz({ kurztitel: 'BGB' })),
    ).not.toThrow();
  });
});

it('ordnet ein Titelereignis seinem vorgemerkten Vorgang zu', () => {
  const fn = vi.fn();
  const abmelden = beiNichtamtlicheTitelGeschrieben(fn);
  try {
    meldeNichtamtlicheTitelGeschrieben(gesetzesreferenz({ kurztitel: 'BGB' }), 'v1');
    expect(fn).toHaveBeenCalledExactlyOnceWith(gesetzesreferenz({ kurztitel: 'BGB' }), 'v1');
  } finally {
    abmelden();
  }
});

it.each(['synchron', 'asynchron'] as const)(
  'meldet %s abgelehnte Titelbenachrichtigung nur ihrem Besitzer',
  async (art) => {
    const { erzeugeAktionsMeldungsSammlung } = await import('@/lib/domain/app/aktionsMeldung');
    const a = erzeugeAktionsMeldungsSammlung();
    const b = erzeugeAktionsMeldungsSammlung();
    const nachbar = vi.fn();
    abmeldungen.push(
      beiNichtamtlicheTitelGeschrieben((gesetz) => {
        if (gesetz.kurztitel !== 'BGB') return;
        if (art === 'synchron') throw Error('Titeltransport');
        return Promise.reject(Error('Titeltransport'));
      }),
      beiNichtamtlicheTitelGeschrieben(nachbar),
    );
    meldeNichtamtlicheTitelGeschrieben(
      gesetzesreferenz({ kurztitel: 'BGB' }),
      'a',
      a.meldungEmpfangen,
    );
    meldeNichtamtlicheTitelGeschrieben(
      gesetzesreferenz({ kurztitel: 'HGB' }),
      'b',
      b.meldungEmpfangen,
    );
    await a.warteAufAbschluss(1000);
    await b.warteAufAbschluss(1000);
    expect(a.meldungen()).toEqual([
      expect.objectContaining({ text: expect.stringContaining('Titeltransport') }),
    ]);
    expect(b.meldungen()).toEqual([]);
    expect(nachbar).toHaveBeenCalledTimes(2);
  },
);
