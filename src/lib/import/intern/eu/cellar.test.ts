// cellar.test.ts
// Auswahl und HTTP-Fehlervertrag der Cellar-Quelle.
import { describe, expect, it, vi } from 'vitest';
import { ladeFormex, waehleKonsolidierung } from './cellar';
const abrufen = vi.fn<typeof fetch>();
describe('Cellar', () => {
  it('sortiert selbst, entfernt Dubletten und ignoriert zukünftige Fassungen', () => {
    expect(
      waehleKonsolidierung(
        [
          { celex: 'neu', datum: '2025-01-01' },
          { celex: 'alt', datum: '2020-01-01' },
          { celex: 'neu', datum: '2025-01-01' },
          { celex: 'morgen', datum: '2027-01-01' },
        ],
        '2026-10-20',
      ),
    ).toEqual({ celex: 'neu', datum: '2025-01-01' });
    expect(waehleKonsolidierung([], '2026-10-20')).toBeUndefined();
  });
  it('unterscheidet fehlendes Format, Serverfehler und Verbindungsausfall', async () => {
    abrufen.mockResolvedValueOnce(new Response('', { status: 404 }));
    expect(await ladeFormex('32016R0679', abrufen)).toEqual({ fehlt: true });
    abrufen.mockResolvedValueOnce(new Response('', { status: 406 }));
    expect(await ladeFormex('32016R0679', abrufen)).toEqual({ fehlt: true });
    abrufen.mockResolvedValueOnce(new Response('', { status: 500 }));
    expect(await ladeFormex('32016R0679', abrufen)).toMatchObject({
      fehler: { grund: 'download' },
    });
    abrufen.mockRejectedValueOnce(new TypeError('Failed to fetch'));
    expect(await ladeFormex('32016R0679', abrufen)).toMatchObject({
      fehler: { grund: 'keineVerbindung' },
    });
  });
});

it('folgt Cellar-Redirects ausschließlich über HTTPS und stoppt fremde Hosts', async () => {
  abrufen.mockReset();
  abrufen.mockResolvedValueOnce(
    new Response(null, {
      status: 303,
      headers: { location: 'http://publications.europa.eu/resource/cellar/id/zip' },
    }),
  );
  abrufen.mockResolvedValueOnce(
    new Response(new Uint8Array([1]), { headers: { 'content-type': 'application/zip' } }),
  );
  expect(await ladeFormex('12016E/TXT', abrufen)).toMatchObject({ zip: new Uint8Array([1]) });
  expect(abrufen.mock.calls.map(([url]) => url)).toEqual([
    'https://publications.europa.eu/resource/celex/12016E%2FTXT',
    'https://publications.europa.eu/resource/cellar/id/zip',
  ]);
  expect(abrufen.mock.calls[0]?.[1]).toMatchObject({ redirect: 'manual' });
  abrufen.mockReset();
  abrufen.mockResolvedValueOnce(
    new Response(null, { status: 302, headers: { location: 'https://fremd.example/zip' } }),
  );
  expect(await ladeFormex('32016R0679', abrufen)).toMatchObject({ fehler: { grund: 'download' } });
  expect(abrufen).toHaveBeenCalledTimes(1);
});

it('wendet den optionalen Timeout an und bewahrt den Standard', async () => {
  const { timeoutSignal } = await import('@/lib/import/intern/quellenabruf/quellenabruf.index');
  const timeout = vi.spyOn(AbortSignal, 'timeout');
  timeoutSignal();
  timeoutSignal(60_000);
  expect(timeout.mock.calls.slice(-2)).toEqual([[30_000], [60_000]]);
  timeout.mockRestore();
});
