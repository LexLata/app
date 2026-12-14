const { mitDatenordner } = await vi.hoisted(() => import('@/test/plattform/datenordnerAttrappe'));
import { Gesetzesuebersicht } from '@/desktop/components/hauptfenster/gesetze/gesetzesuebersicht/gesetzesuebersicht.index';
import { alsSuchverzeichniseintraege } from '@/test/suchverzeichnis/suchverzeichnisFabriken';
// @vitest-environment jsdom
// Echte Oberfläche und Importauswahl; ausschließlich native Zugriffe sind ersetzt.
import { act, useState } from 'react';
import { assert, beforeEach, describe, expect, it, vi } from 'vitest';
import { alleBannerSchliessen, leseBannerStand } from '@/lib/banner/banner.index';
import { domTestWurzel } from '@/test/plattform/domTestWurzel';
import { importindexFixture } from '@/test/import/europaImportFixtures';
import { gesetzDarstellung } from '@/test/gesetz/gesetzFabriken';
import type { GesetzDarstellung } from '@/lib/domain/gesetz/gesetzTypes';
import { AktualisierenTestansicht } from '@/test/hauptfenster/AktualisierenTestansicht';
const io = vi.hoisted(() => ({
  lesen: vi.fn(),
  invoke: vi.fn(),
  fetch: vi.fn(),
  registriere: vi.fn(),
  datenbank: vi.fn(),
}));
// Gültiger Datenbankindex ohne Angebote: Die Sammelaktion prüft dann alle Gesetze direkt.
const LEERER_DATENBANKINDEX = {
  art: 'index',
  ergebnis: {
    Ok: '<datenbankindex version="1"><infos><verarbeitungszeit>2026-12-01T00:00:00Z</verarbeitungszeit></infos><inhalt/></datenbankindex>',
  },
};
vi.mock('@tauri-apps/plugin-fs', () => ({ readTextFile: io.lesen }));
vi.mock('@tauri-apps/api/path', () => ({
  join: async (...teile: string[]) => teile.join('/'),
  resolveResource: async (pfad: string) => pfad,
}));
vi.mock('@tauri-apps/api/core', () => ({
  invoke: mitDatenordner((name, ...argumente) =>
    name === 'import_aktualisierung_starten'
      ? io.registriere(...argumente)
      : name === 'app_vorgang_beginnen'
        ? io.datenbank()
        : io.invoke(name, ...argumente),
  ),
}));
vi.mock('@tauri-apps/plugin-http', () => ({ fetch: io.fetch }));
const h = domTestWurzel();
const gesetz = (kurztitel: string) => gesetzDarstellung({ kurztitel, normgeber: 'de-bund' });
const index = importindexFixture(
  'de-bund',
  ['BGB', 'GG', 'Neu']
    .map(
      (titel) =>
        `<gesetz><kurztitel>${titel}</kurztitel><langtitel>Gesetz</langtitel><abrufkennung>${titel}</abrufkennung></gesetz>`,
    )
    .join(''),
);
const zeichne = async (gesetze: GesetzDarstellung[]) =>
  act(async () =>
    h.root.render(
      <AktualisierenTestansicht
        gesetze={alsSuchverzeichniseintraege(gesetze)}
        onSchliessen={vi.fn()}
        onInfoAktualisiert={vi.fn()}
      />,
    ),
  );
const zeichneUebersicht = async (gesetze: GesetzDarstellung[]) =>
  act(async () =>
    h.root.render(
      <Gesetzesuebersicht
        gesetze={alsSuchverzeichniseintraege(gesetze)}
        gesetzeskurzbefehle={{}}
        onSchliessen={vi.fn()}
        onOeffnen={vi.fn()}
        onLoeschen={vi.fn()}
        onExportieren={vi.fn()}
        onExportAktionAnmelden={vi.fn()}
        onDateienAbgelegt={vi.fn()}
        onGesetzeskurzbefehleGeaendert={vi.fn()}
      />,
    ),
  );
const enter = async () =>
  act(async () => {
    window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter' }));
  });
const buttons = () => [...h.host.querySelectorAll('button')];
const start = () =>
  io.invoke.mock.calls.filter(([name]) => name === 'gesetz_vorgangs_sperre_versuchen_zu_erhalten');
function warten<T>() {
  let resolve!: (wert: T) => void;
  let reject!: (fehler: unknown) => void;
  const promise = new Promise<T>((res, rej) => {
    resolve = res;
    reject = rej;
  });
  return { promise, resolve, reject };
}
beforeEach(() => {
  vi.clearAllMocks();
  alleBannerSchliessen();
  io.registriere.mockImplementation(async ({ vorgangskennung }) => vorgangskennung);
  io.datenbank.mockResolvedValue(LEERER_DATENBANKINDEX);
  io.lesen.mockResolvedValue(index);
  io.invoke.mockImplementation(async (name: string) =>
    name === 'gesetz_vorgangs_sperre_versuchen_zu_erhalten' ? true : null,
  );
  io.fetch.mockRejectedValue(new Error('Netz nicht verfügbar'));
});
it('zeigt nur indexierte Gesetze und den Pluralhinweis; Enter startet ungefiltert alle Kandidaten', async () => {
  await zeichne([gesetz('BGB'), gesetz('GG'), gesetz('MKH'), gesetz('MKN')]);
  expect(h.host.textContent).toContain('BGB');
  expect(h.host.textContent).not.toContain('MKH');
  expect(h.host.textContent).toContain('2 Gesetze stehen nicht im Importindex');
  await enter();
  expect(start()).toHaveLength(2);
  expect(JSON.stringify(start())).not.toContain('mkh');
});
it('zeigt Singular und Leerzustand für einen fehlenden Eintrag und startet nichts', async () => {
  await zeichne([gesetz('MKH')]);
  expect(h.host.textContent).toContain('Keine Gesetze aus dem Internet importiert.');
  expect(h.host.textContent).toContain('1 Gesetz steht nicht im Importindex');
  await enter();
  expect(start()).toHaveLength(0);
});
it('zeigt ohne fehlende Einträge keinen Hinweis und startet über den Sammelbutton nur Kandidaten', async () => {
  await zeichne([gesetz('BGB')]);
  expect(h.host.textContent).not.toContain('stehen nicht im Importindex');
  await act(async () =>
    buttons()
      .find((b) => b.textContent === 'Alle aktualisieren')
      ?.click(),
  );
  expect(start()).toHaveLength(1);
});
it('zeigt bei unlesbarem Index den Fehler statt Liste und startet nichts', async () => {
  io.lesen.mockRejectedValue(new Error('defekt'));
  await zeichne([gesetz('BGB')]);
  expect(h.host.textContent).toContain(
    'Der Importindex konnte nicht gelesen werden. Gesetze lassen sich derzeit nicht aktualisieren.',
  );
  expect(buttons().some((b) => b.textContent === 'Alle aktualisieren')).toBe(false);
  await enter();
  expect(start()).toHaveLength(0);
});
it('zeigt beim ersten Ermitteln keinen Leerzustand und sperrt Enter', async () => {
  const offen = warten<string>();
  io.lesen.mockReturnValue(offen.promise);
  await zeichne([gesetz('BGB')]);
  expect(h.host.textContent).not.toContain('Keine Gesetze');
  await enter();
  expect(start()).toHaveLength(0);
  await act(async () => offen.resolve(index));
  expect(h.host.textContent).toContain('BGB');
});
it('behält bei neuer Menge die Liste, sperrt alle Auslöser und verwirft überholte Ergebnisse', async () => {
  await zeichne([gesetz('BGB')]);
  const alt = warten<string>();
  io.lesen.mockReturnValue(alt.promise);
  await zeichne([gesetz('BGB'), gesetz('GG')]);
  expect(h.host.textContent).toContain('BGB');
  expect(
    buttons()
      .filter((b) => ['Aktualisieren', 'Alle aktualisieren'].includes(b.textContent ?? ''))
      .every((b) => b.disabled),
  ).toBe(true);
  await enter();
  await act(async () =>
    buttons()
      .find((b) => b.textContent === 'Aktualisieren')
      ?.click(),
  );
  expect(start()).toHaveLength(0);
  io.lesen.mockResolvedValue(index);
  await zeichne([gesetz('Neu')]);
  expect(h.host.textContent).toContain('Neu');
  await act(async () => alt.resolve(index));
  expect(h.host.textContent).not.toContain('BGB');
  expect(h.host.textContent).toContain('Neu');
});
it('liest bei neuer Arrayinstanz, Reihenfolge und Prüfzeit nicht erneut und zeigt aktuelle Daten', async () => {
  await zeichne([gesetz('BGB'), gesetz('GG')]);
  const gelesen = io.lesen.mock.calls.length;
  await zeichne([
    { ...gesetz('GG'), quellabrufzeit: new Date('2026-11-01'), quellabrufzeitVorhanden: true },
    { ...gesetz('BGB'), quellabrufzeit: new Date('2026-11-02'), quellabrufzeitVorhanden: true },
  ]);
  expect(io.lesen).toHaveBeenCalledTimes(gelesen);
  expect(h.host.textContent).toContain('1.\u00a0November 2026');
});
it('hält eine laufende Einzelaktualisierung bei Bestandswechsel und Indexfehler sichtbar', async () => {
  await zeichne([gesetz('BGB')]);
  const sperre = warten<boolean>();
  io.invoke.mockImplementation(async (name: string) =>
    name === 'gesetz_vorgangs_sperre_versuchen_zu_erhalten' ? sperre.promise : null,
  );
  await act(async () =>
    buttons()
      .find((b) => b.textContent === 'Aktualisieren')
      ?.click(),
  );
  io.lesen.mockRejectedValue(new Error('defekt'));
  await zeichne([gesetz('GG')]);
  expect(h.host.textContent).toContain('BGB');
  expect(h.host.textContent).toContain('Lädt …');
  await act(async () => sperre.resolve(false));
  expect(h.host.textContent).toContain('Der Importindex konnte nicht gelesen werden.');
});

it('fokussiert die Suche und filtert Kurz- und Langtitel; Enter aktualisiert nur den Treffer', async () => {
  document.body.append(h.host);
  try {
    await zeichne([
      { ...gesetz('BGB'), quellabrufzeit: new Date('2026-11-01'), quellabrufzeitVorhanden: true },
      {
        ...gesetz('GG'),
        langtitel: 'Grundgesetz',
        quellabrufzeit: new Date('2026-11-02'),
        quellabrufzeitVorhanden: true,
      },
      { ...gesetz('MKH'), quellabrufzeit: new Date('2026-10-01'), quellabrufzeitVorhanden: true },
    ]);
    expect(document.activeElement).toBe(h.host.querySelector('input'));
    await act(async () => {
      const input = h.host.querySelector('input')!;
      Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!.call(
        input,
        'gRuNd',
      );
      input.dispatchEvent(new Event('input', { bubbles: true }));
    });
    expect(h.host.textContent).not.toContain('BGB');
    expect(h.host.textContent).toContain('GG');
    expect(h.host.textContent).not.toContain('ausgeblendete Gesetze');
    expect(h.host.textContent).toContain('1.\u00a0November 2026');
    expect(buttons().find((b) => b.textContent === '1 Gesetz aktualisieren')?.disabled).toBe(false);
    await enter();
    expect(start().map(([, args]) => args.gesetzesreferenzSchluessel)).toEqual([
      JSON.stringify(['de-bund', 'gg']),
    ]);
  } finally {
    h.host.remove();
  }
});
it('zeigt den leeren Suchzustand und sperrt Sammelbutton und Enter', async () => {
  await zeichne([gesetz('BGB')]);
  await filtereUnicodeTitel('NFC', 'GG');
  expect(h.host.textContent).toContain('Keine Treffer.');
  expect(h.host.textContent).toContain('Zuletzt geprüft: –');
  const sammelbutton = buttons().find((b) => b.textContent === '0 Gesetze aktualisieren');
  expect(sammelbutton?.disabled).toBe(true);
  await act(async () => sammelbutton?.click());
  await enter();
  expect(start()).toHaveLength(0);
});

it('behält auch wartende Treffer bei einer neuen Suche im laufenden Auftrag', async () => {
  const treffer = Array.from({ length: 11 }, (_, i) => `Treffer-${i}`);
  const titel = [...treffer, 'Ausgeblendet'];
  io.lesen.mockResolvedValue(
    importindexFixture(
      'de-bund',
      titel
        .map(
          (t) =>
            `<gesetz><kurztitel>${t}</kurztitel><langtitel>Gesetz</langtitel><abrufkennung>${t}</abrufkennung></gesetz>`,
        )
        .join(''),
    ),
  );
  const sperre = warten<boolean>();
  io.invoke.mockImplementation(async (name: string) =>
    name === 'gesetz_vorgangs_sperre_versuchen_zu_erhalten' ? sperre.promise : null,
  );
  await zeichne(titel.map(gesetz));
  await filtereUnicodeTitel('NFC', 'Treffer');
  await enter();
  expect(start()).toHaveLength(10);
  await filtereUnicodeTitel('NFC', 'Ausgeblendet');
  expect(h.host.textContent).toContain('Ausgeblendet');
  expect(h.host.textContent).not.toContain('Treffer-');
  await act(async () => sperre.resolve(false));
  expect(
    start()
      .map(([, args]) => args.gesetzesreferenzSchluessel)
      .sort(),
  ).toEqual(treffer.map((t) => JSON.stringify(['de-bund', t.toLowerCase()])).sort());
});

it('behält die laufende Sammelaktualisierung bei neuen Prüfzeiten ohne erneutes Indexlesen', async () => {
  await zeichne([gesetz('BGB'), gesetz('GG')]);
  const gelesen = io.lesen.mock.calls.length;
  const sperre = warten<boolean>();
  io.invoke.mockImplementation(async (name: string) =>
    name === 'gesetz_vorgangs_sperre_versuchen_zu_erhalten' ? sperre.promise : null,
  );
  await act(async () =>
    buttons()
      .find((b) => b.textContent === 'Alle aktualisieren')
      ?.click(),
  );
  await zeichne([
    gesetz('GG'),
    { ...gesetz('BGB'), quellabrufzeit: new Date('2026-11-02'), quellabrufzeitVorhanden: true },
  ]);
  expect(io.lesen).toHaveBeenCalledTimes(gelesen);
  expect(h.host.textContent).toContain('BGB');
  expect(h.host.textContent).toContain('Lädt …');
  expect(h.host.textContent).toContain('2.\u00a0November 2026');
  await act(async () => sperre.resolve(false));
});
it('sperrt auch beim Zurückwechseln auf eine frühere Menge bis zum neuen Ergebnis', async () => {
  await zeichne([gesetz('BGB')]);
  const offen = warten<string>();
  io.lesen.mockReturnValue(offen.promise);
  await zeichne([gesetz('GG')]);
  await zeichne([gesetz('BGB')]);
  expect(buttons().find((b) => b.textContent === 'Alle aktualisieren')?.disabled).toBe(true);
  await enter();
  expect(start()).toHaveLength(0);
  await act(async () => offen.resolve(index));
  expect(buttons().find((b) => b.textContent === 'Alle aktualisieren')?.disabled).toBe(false);
});
it('behält die bisherige Liste auch wenn bei der Neuermittlung alle alten Gesetze entfallen', async () => {
  await zeichne([gesetz('BGB')]);
  const offen = warten<string>();
  io.lesen.mockReturnValue(offen.promise);
  await zeichne([gesetz('Neu')]);
  expect(h.host.textContent).toContain('BGB');
  expect(h.host.textContent).not.toContain('Keine Gesetze');
  await act(async () => offen.resolve(index));
  expect(h.host.textContent).toContain('Neu');
  expect(h.host.textContent).not.toContain('BGB');
});
it('ermittelt bei Normgeberwechsel neu und hält namensgleiche laufende Gesetze getrennt', async () => {
  io.lesen.mockImplementation(async (pfad: string) =>
    pfad.endsWith('de-bw.xml')
      ? importindexFixture(
          'de-bw',
          '<gesetz><kurztitel>BGB</kurztitel><langtitel>Gesetz</langtitel><abrufkennung>bgb</abrufkennung></gesetz>',
        )
      : index,
  );
  const bund = gesetz('BGB');
  const bw = { ...bund, normgeber: 'de-bw' };
  await zeichne([bund]);
  const gelesen = io.lesen.mock.calls.length;
  await zeichne([bw]);
  expect(io.lesen.mock.calls.length).toBeGreaterThan(gelesen);
  await zeichne([bund, bw, gesetz('GG')]);
  await filtereUnicodeTitel('NFC', 'BGB');
  const sperre = warten<boolean>();
  io.invoke.mockImplementation(
    async (name: string, args: { gesetzesreferenzSchluessel?: string }) => {
      if (name !== 'gesetz_vorgangs_sperre_versuchen_zu_erhalten') return null;
      return args.gesetzesreferenzSchluessel === JSON.stringify(['de-bw', 'bgb'])
        ? sperre.promise
        : false;
    },
  );
  await act(async () =>
    buttons()
      .find((b) => b.textContent === '2 Gesetze aktualisieren')
      ?.click(),
  );
  expect(
    start()
      .map(([, args]) => args.gesetzesreferenzSchluessel)
      .sort(),
  ).toEqual([JSON.stringify(['de-bund', 'bgb']), JSON.stringify(['de-bw', 'bgb'])]);
  expect(h.host.textContent).toContain('Übersprungen – Gesetz wird bereits bearbeitet');
  expect(h.host.textContent).toContain('Lädt …');
  await filtereUnicodeTitel('NFC', 'GG');
  expect(buttons().find((b) => b.textContent === 'Aktualisierung abbrechen')?.disabled).toBe(false);
  await enter();
  await act(async () => sperre.resolve(false));
  expect(h.host.textContent).not.toContain('Lädt …');
  expect(start()).toHaveLength(2);
});

async function filtereUnicodeTitel(form: 'NFC' | 'NFD', titel = 'AÜG') {
  await act(async () => {
    const input = h.host.querySelector('input');
    const setter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')?.set;
    assert(input);
    assert(setter);
    setter.call(input, titel.normalize(form));
    input.dispatchEvent(new Event('input', { bubbles: true }));
  });
}
it.each(['NFC', 'NFD'] as const)(
  'filtert Unicode-Kurztitel im Aktualisieren-Dialog (%s)',
  async (form) => {
    io.lesen.mockResolvedValue(index.replaceAll('BGB', 'AÜG'));
    await zeichne([gesetz('AÜG'), gesetz('GG')]);
    await filtereUnicodeTitel(form);
    expect(h.host.textContent).toContain('AÜG');
    expect(h.host.textContent).not.toContain('GG');
  },
);

it.each(['NFC', 'NFD'] as const)(
  'filtert Unicode-Kurztitel in der Gesetzesübersicht (%s)',
  async (form) => {
    await zeichneUebersicht([gesetz('AÜG'), gesetz('GG')]);
    await filtereUnicodeTitel(form);
    expect(h.host.textContent).toContain('AÜG');
    expect(h.host.textContent).not.toContain('GG');
  },
);

it.each(['NFC', 'NFD'] as const)(
  'filtert zerlegte Langtitel in beiden Listen und zeigt das Original (%s)',
  async (form) => {
    const langtitel = 'Ärztegesetz'.normalize('NFD');
    const gesetze = [{ ...gesetz('BGB'), langtitel }, gesetz('GG')];
    await zeichne(gesetze);
    await filtereUnicodeTitel(form, 'Ärztegesetz');
    expect.soft(h.host.textContent).toContain('BGB');
    expect(gesetze[0]?.langtitel).toBe(langtitel);
    expect(h.host.textContent).not.toContain('GG');
    await zeichneUebersicht(gesetze);
    await filtereUnicodeTitel(form, 'Ärztegesetz');
    expect(h.host.textContent).toContain('BGB');
    expect(h.host.textContent).toContain(langtitel);
    expect(h.host.textContent).not.toContain('GG');
  },
);

const reihenfolge = (titel: string[]) =>
  titel
    .map((t) => [t, h.host.textContent?.indexOf(t) ?? -1] as const)
    .sort(([, a], [, b]) => a - b)
    .map(([t]) => t);
describe('Reihenfolge und Sofortanzeige', () => {
  it('ordnet die Gesetzesübersicht nach Kurztitel und bei Gleichstand nach Normgeber', async () => {
    await zeichneUebersicht([
      gesetz('Zzzgesetz'),
      gesetz('aaagesetz'),
      { ...gesetz('Mmmgesetz'), normgeber: 'de-bund', langtitel: 'LangtitelB' },
      { ...gesetz('Mmmgesetz'), normgeber: 'de-bw', langtitel: 'LangtitelA' },
    ]);
    expect(reihenfolge(['aaagesetz', 'Mmmgesetz', 'Zzzgesetz'])).toEqual([
      'aaagesetz',
      'Mmmgesetz',
      'Zzzgesetz',
    ]);
    const text = h.host.textContent ?? '';
    expect(text.indexOf('LangtitelA')).toBeGreaterThan(-1);
    expect(text.indexOf('LangtitelA')).toBeLessThan(text.indexOf('LangtitelB'));
  });
  it('ordnet das Aktualisieren-Overlay nach Ermittlung alphabetisch', async () => {
    io.lesen.mockResolvedValue(
      importindexFixture(
        'de-bund',
        ['Zzzgesetz', 'aaagesetz', 'Mmmgesetz']
          .map(
            (t) =>
              `<gesetz><kurztitel>${t}</kurztitel><langtitel>Gesetz</langtitel><abrufkennung>${t}</abrufkennung></gesetz>`,
          )
          .join(''),
      ),
    );
    await zeichne([gesetz('Zzzgesetz'), gesetz('aaagesetz'), gesetz('Mmmgesetz')]);
    expect(reihenfolge(['aaagesetz', 'Mmmgesetz', 'Zzzgesetz'])).toEqual([
      'aaagesetz',
      'Mmmgesetz',
      'Zzzgesetz',
    ]);
  });
  it('zeigt vor dem Prüfergebnis sofort alle Gesetze mit Importindex-Normgeber, sortiert und gesperrt', async () => {
    const offen = warten<string>();
    io.lesen.mockReturnValue(offen.promise);
    await zeichne([
      gesetz('Zzzgesetz'),
      gesetz('aaagesetz'),
      { ...gesetz('Fremdgesetz'), normgeber: 'europarat' },
    ]);
    expect(reihenfolge(['aaagesetz', 'Zzzgesetz'])).toEqual(['aaagesetz', 'Zzzgesetz']);
    expect(h.host.textContent).not.toContain('Fremdgesetz');
    expect(buttons().find((b) => b.textContent === 'Alle aktualisieren')?.disabled).toBe(true);
    await enter();
    expect(start()).toHaveLength(0);
    await act(async () => offen.resolve(index));
  });
  it('entfernt nach dem Prüfergebnis Gesetze, die nicht im Importindex stehen', async () => {
    const offen = warten<string>();
    io.lesen.mockReturnValue(offen.promise);
    await zeichne([gesetz('BGB'), gesetz('Zzzgesetz')]);
    expect(h.host.textContent).toContain('Zzzgesetz');
    await act(async () => offen.resolve(index));
    expect(h.host.textContent).toContain('BGB');
    expect(h.host.textContent).not.toContain('Zzzgesetz');
    expect(h.host.textContent).toContain('1 Gesetz steht nicht im Importindex');
  });
  it('ersetzt die Sofortanzeige bei unlesbarem Importindex durch den Fehler', async () => {
    const offen = warten<string>();
    io.lesen.mockReturnValue(offen.promise);
    await zeichne([gesetz('BGB')]);
    expect(h.host.textContent).toContain('BGB');
    await act(async () => offen.reject(new Error('defekt')));
    expect(h.host.textContent).toContain('Der Importindex konnte nicht gelesen werden.');
    expect(h.host.textContent).not.toContain('BGB');
  });
});

function button(text: string) {
  const treffer = buttons().find((b) => b.textContent === text);
  assert(treffer, `Schaltfläche „${text}“ fehlt`);
  return treffer;
}

function FensterMitAktualisierung() {
  const [ansicht, setAnsicht] = useState<'aktualisieren' | 'eigenesInfo' | 'fremd' | 'geschlossen'>(
    'aktualisieren',
  );
  return (
    <>
      <button onClick={() => setAnsicht('aktualisieren')}>Öffnen</button>
      <button onClick={() => setAnsicht('fremd')}>Fremdes Overlay öffnen</button>
      <button onClick={() => setAnsicht('eigenesInfo')}>Eigenes Info-Teiloverlay öffnen</button>
      {ansicht === 'fremd' && <aside>Fremdes Overlay</aside>}
      {ansicht === 'eigenesInfo' && <aside>Eigenes Info-Teiloverlay</aside>}
      <AktualisierenTestansicht
        sichtbar={ansicht === 'aktualisieren' || ansicht === 'eigenesInfo'}
        gesetze={alsSuchverzeichniseintraege([gesetz('BGB'), gesetz('GG')])}
        onSchliessen={() => setAnsicht('geschlossen')}
        onInfoAktualisiert={() => {}}
      />
    </>
  );
}

function taste(ziel: EventTarget, optionen: KeyboardEventInit) {
  const event = new KeyboardEvent('keydown', {
    key: 'Enter',
    bubbles: true,
    cancelable: true,
    ...optionen,
  });
  ziel.dispatchEvent(event);
  return event;
}

it('schließt und öffnet während der Sammelaktualisierung und behält Nenner und Abbruch bis zur Freigabe', async () => {
  const sperre = warten<boolean>();
  const freigabe = warten<void>();
  io.invoke.mockImplementation(
    async (name: string, args: { gesetzesreferenzSchluessel?: string }) => {
      if (name === 'gesetz_vorgangs_sperre_versuchen_zu_erhalten')
        return args.gesetzesreferenzSchluessel?.includes('bgb') ? true : sperre.promise;
      if (name === 'gesetz_dateistempel_lesen') throw new Error('Bestand unlesbar');
      if (name === 'import_aktualisierung_beenden') return freigabe.promise;
      return null;
    },
  );
  await act(async () => h.root.render(<FensterMitAktualisierung />));

  await act(async () => {
    taste(window, { repeat: true });
    taste(window, { isComposing: true });
  });
  expect(io.registriere).not.toHaveBeenCalled();

  const ausloeser = button('Alle aktualisieren');
  await act(async () => {
    ausloeser.click();
    ausloeser.click();
  });
  expect(io.registriere).toHaveBeenCalledOnce();
  expect(h.host.textContent).toContain('1 von 2 Gesetzen geprüft');

  await act(async () => taste(window, { key: 'Escape' }));
  expect(h.host.textContent).not.toContain('Gesetze aktualisieren');
  await act(async () => button('Öffnen').click());
  expect(h.host.textContent).toContain('1 von 2 Gesetzen geprüft');

  const abbrechen = button('Aktualisierung abbrechen');
  await act(async () => {
    taste(window, {});
    expect(taste(abbrechen, { repeat: true }).defaultPrevented).toBe(true);
    expect(taste(abbrechen, { isComposing: true }).defaultPrevented).toBe(true);
    abbrechen.dispatchEvent(new MouseEvent('click', { bubbles: true, detail: 2 }));
  });
  expect(button('Aktualisierung abbrechen')).toBe(abbrechen);
  await act(async () => {
    // Tastatur-Klick eines fokussierten Buttons hat detail=0.
    expect(taste(abbrechen, {}).defaultPrevented).toBe(false);
    abbrechen.click();
    abbrechen.click();
  });
  expect(button('Wird abgebrochen …').disabled).toBe(true);

  await act(async () => taste(window, { key: 'Escape' }));
  await act(async () => button('Öffnen').click());
  expect(button('Wird abgebrochen …').disabled).toBe(true);
  await act(async () => sperre.resolve(true));
  expect(h.host.textContent).toContain('1 von 2 Gesetzen geprüft');
  expect(button('Wird abgebrochen …').disabled).toBe(true);

  await act(async () => button('Fremdes Overlay öffnen').click());
  await act(async () => freigabe.resolve());
  expect(h.host.textContent).toContain('Fremdes Overlay');
  expect(h.host.textContent).not.toContain('Gesetze aktualisieren');
  expect(leseBannerStand()).toEqual([
    expect.objectContaining({
      text: expect.stringContaining('Aktualisierung abgebrochen. Geprüft: 1, aktualisiert: 0.'),
      typ: 'fehler',
    }),
  ]);

  await act(async () => button('Öffnen').click());
  expect(h.host.textContent).toContain('Der Gesetzesbestand konnte nicht geprüft werden.');
  expect(h.host.textContent).toContain('Abgebrochen');
  expect(button('Alle aktualisieren').disabled).toBe(false);
  expect(leseBannerStand()).toHaveLength(1);
  await act(async () => taste(window, { key: 'Escape' }));
  await act(async () => button('Öffnen').click());
  expect(h.host.textContent).not.toContain('Der Gesetzesbestand konnte nicht geprüft werden.');
  expect(h.host.textContent).not.toContain('Abgebrochen');
});

it('zeigt übersprungene Gesetze neutral und wiederholt nur über die Zeilenaktion', async () => {
  io.invoke.mockImplementation(
    async (name: string, args: { gesetzesreferenzSchluessel?: string }) => {
      if (name === 'gesetz_vorgangs_sperre_versuchen_zu_erhalten')
        return !args.gesetzesreferenzSchluessel?.includes('bgb');
      if (name === 'gesetz_dateistempel_lesen') return [];
      return null;
    },
  );
  await act(async () => h.root.render(<FensterMitAktualisierung />));
  await act(async () => button('Alle aktualisieren').click());

  const befunde = [...h.host.querySelectorAll('span')];
  const belegt = befunde.find((element) =>
    /Übersprungen.*bereits bearbeitet/.test(element.textContent ?? ''),
  );
  assert(belegt);
  expect(belegt.style.color).toBe('var(--text-sekundaer)');
  expect(h.host.textContent).toContain('Keine Gesetze geprüft.');
  expect(belegt.closest('button')).toBeNull();

  await filtereUnicodeTitel('NFC', 'GG');
  expect(h.host.textContent).toMatch(/Übersprungen.*nicht mehr auf dem Gerät/);
  expect(h.host.querySelector('[aria-label="BGB erneut aktualisieren"]')).toBeNull();
  await filtereUnicodeTitel('NFC', 'BGB');
  const wiederholen = h.host.querySelector<HTMLButtonElement>(
    '[aria-label="BGB erneut aktualisieren"]',
  );
  assert(wiederholen);
  const sichtbarerBefund = [...h.host.querySelectorAll('span')].find(
    (element) => element.textContent === belegt.textContent,
  );
  assert(sichtbarerBefund);
  await act(async () => sichtbarerBefund.click());
  expect(start()).toHaveLength(2);
  await act(async () => wiederholen.click());
  expect(start()).toHaveLength(3);
  expect(start().at(-1)?.[1].gesetzesreferenzSchluessel).toBe('["de-bund","bgb"]');

  await act(async () => taste(window, { key: 'Escape' }));
  await act(async () => button('Öffnen').click());
  expect(h.host.textContent).not.toContain('Übersprungen');
  expect(h.host.querySelector('[aria-label$="erneut aktualisieren"]')).toBeNull();
  expect(button('Aktualisieren').disabled).toBe(false);
});

it('bricht nur die gewählte Einzelaktualisierung ab und zeigt den sichtbaren Abschluss bei eigenem Info-Teiloverlay lokal', async () => {
  const sperren = { bgb: warten<boolean>(), gg: warten<boolean>() };
  io.invoke.mockImplementation(
    async (name: string, args: { gesetzesreferenzSchluessel?: string }) =>
      name === 'gesetz_vorgangs_sperre_versuchen_zu_erhalten'
        ? sperren[args.gesetzesreferenzSchluessel?.includes('bgb') ? 'bgb' : 'gg'].promise
        : null,
  );
  await act(async () => h.root.render(<FensterMitAktualisierung />));
  await act(async () => {
    const [bgb, gg] = buttons().filter((b) => b.textContent === 'Aktualisieren');
    assert(bgb && gg);
    bgb.click();
    bgb.click();
    gg.click();
  });
  expect(io.registriere).toHaveBeenCalledTimes(2);
  const zuBgb = h.host.querySelector<HTMLButtonElement>(
    '[aria-label="Aktualisierung von BGB abbrechen"]',
  );
  const zuGG = h.host.querySelector<HTMLButtonElement>(
    '[aria-label="Aktualisierung von GG abbrechen"]',
  );
  assert(zuBgb && zuGG);
  await act(async () => zuBgb.click());
  expect(zuBgb.disabled).toBe(true);
  expect(zuGG.disabled).toBe(false);
  expect(button('Alle aktualisieren').disabled).toBe(true);

  await act(async () => button('Eigenes Info-Teiloverlay öffnen').click());
  await act(async () => sperren.bgb.resolve(false));
  expect(h.host.textContent).toContain('Eigenes Info-Teiloverlay');
  expect(h.host.textContent).not.toContain('Übersprungen – Gesetz wird bereits bearbeitet');
  expect(h.host.textContent).toContain('Aktualisierung abgebrochen. Geprüft: 0, aktualisiert: 0.');
  expect(leseBannerStand()).toEqual([]);
  expect(zuGG.disabled).toBe(false);
  await act(async () => sperren.gg.resolve(false));
});

it.each(['Aktualisieren', 'Alle aktualisieren'])(
  'meldet die native Ablehnung von „%s“ als Beschäftigt-Hinweis und beginnt keine Prüfung',
  async (beschriftung) => {
    io.registriere.mockResolvedValue(null);
    await zeichne([gesetz('BGB')]);
    await act(async () => button(beschriftung).click());
    expect(start()).toEqual([]);
    expect(h.host.textContent).not.toContain('Lädt …');
    expect(leseBannerStand()).toEqual([
      expect.objectContaining({
        art: 'bedienhinweis',
        typ: 'info',
        text: 'An anderer Stelle läuft bereits eine Aktualisierung.',
      }),
    ]);
  },
);
