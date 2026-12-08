// @vitest-environment jsdom
// Anzeigegrenzen schützen zusammengehörende Normangaben und erhalten Importdaten;
// der Importbericht ist nach Kategorie und Aktion gegliedert (P1-A2/A3/A5/A8).
import { act } from 'react';
import { beforeEach, expect, it, vi } from 'vitest';
import { domTestWurzel } from '@/test/plattform/domTestWurzel';
import { DateiImportOverlayInhalt } from './DateiImportOverlayInhalt';
import { textRollen } from '@/lib/stil/textRollen';
import type { AktionsMeldung } from '@/lib/domain/app/aktionsMeldung';
import type {
  BerichtEintrag,
  DateiImportErgebnis,
  ImportKonflikt,
} from '@/lib/import-export/import-export.index';

const api = vi.hoisted(() => ({ loesen: vi.fn() }));
vi.mock('@/hooks/einstellungen/useUiGroesse', () => ({
  useUiSkalierungsFaktor: () => 1,
  useStilPlattformart: () => 'desktop',
}));
vi.mock('@/lib/import-export/import-export.index', async (original) => ({
  loeseImportKonflikt: api.loesen,
  ermittleImportAktionen: () => ['ersetzen'],
  istReinerImportErfolg: () => false,
  gliedereImportbericht: (
    await original<typeof import('@/lib/import-export/import-export.index')>()
  ).gliedereImportbericht,
}));
const h = domTestWurzel();
const roh = 'Art. 1 Abs. 1';
const geschuetzt = 'Art.\u00a01 Abs.\u00a01';
function button(text: string) {
  const gefunden = [...h.host.querySelectorAll('button')].find((el) => el.textContent === text);
  if (!gefunden) throw new Error(`Schaltfläche fehlt: ${text}`);
  return gefunden;
}
beforeEach(() => vi.clearAllMocks());

it('schützt Konfliktnamen, Kategoriebericht und Fehler; Konfliktauflösung erhält Originaldaten', async () => {
  const konflikt: ImportKonflikt = {
    art: 'favoriten',
    anzeigename: roh,
    kurztitel: roh,
    importInhalt: '<favoriten />',
  };
  api.loesen.mockResolvedValue({ kategorie: 'favoriten', name: roh, aktion: 'ersetzt' });
  await act(async () =>
    h.root.render(
      <DateiImportOverlayInhalt
        zustand={{
          art: 'fertig',
          ergebnis: {
            konflikte: [konflikt],
            berichtEintraege: [{ kategorie: 'gesetz', aktion: 'neu', name: roh }],
            fehler: [{ grund: 'unerwartet', datei: `${roh}.xml`, detail: 'Fehler' }],
          },
        }}
        onSchliessen={vi.fn()}
        onNeuLaden={vi.fn()}
      />,
    ),
  );
  expect(h.host.textContent).toContain(geschuetzt);
  expect(h.host.querySelector('[data-kategorie="gesetz"]')?.textContent).toContain(geschuetzt);
  expect(h.host.querySelector('[data-kategorie="fehler"]')?.textContent).toContain(
    // Satzform: das Detail steht in Klammern hinter dem Namen.
    `${geschuetzt}.xml (Fehler)`,
  );
  expect(h.host.querySelector('strong')!.textContent).toBe('Gesetze:');
  await act(async () => button('Ersetzen').click());
  expect(api.loesen).toHaveBeenCalledWith(konflikt, 'ersetzen', true);
  expect(konflikt.anzeigename).toBe(roh);
});

function vorhanden<T>(wert: T | null | undefined): T {
  if (wert === undefined || wert === null) throw new Error('Erwarteter Testwert fehlt.');
  return wert;
}
function gesetzEintrag(
  name: string,
  aktion: BerichtEintrag['aktion'],
  meldungen?: AktionsMeldung[],
) {
  const eintrag: BerichtEintrag = {
    kategorie: 'gesetz',
    aktion,
    name,
    quelle: `${name}-quelle.xml`,
  };
  return meldungen ? { ...eintrag, meldungen } : eintrag;
}
async function zeigeBericht(ergebnis: Partial<DateiImportErgebnis>) {
  await act(async () =>
    h.root.render(
      <DateiImportOverlayInhalt
        zustand={{
          art: 'fertig',
          ergebnis: { konflikte: [], berichtEintraege: [], fehler: [], ...ergebnis },
        }}
        onSchliessen={vi.fn()}
        onNeuLaden={vi.fn()}
      />,
    ),
  );
}
function kategorieText(schluessel: string) {
  return vorhanden(h.host.querySelector(`[data-kategorie="${schluessel}"]`)).textContent;
}

it('P1-A2: 3 neue und 2 unveränderte Gesetze in Satzform ohne Dateinamen', async () => {
  await zeigeBericht({
    berichtEintraege: [
      gesetzEintrag('AAG', 'neu'),
      gesetzEintrag('BGB', 'neu'),
      gesetzEintrag('StGB', 'neu'),
      gesetzEintrag('ZPO', 'unveraendert'),
      gesetzEintrag('GG', 'unveraendert'),
    ],
  });
  expect(h.host.querySelector('[data-gruppe]')).toBeNull();
  const text = kategorieText('gesetz');
  for (const name of ['AAG', 'BGB', 'StGB', 'ZPO', 'GG']) expect(text).toContain(name);
  expect(text).not.toContain('-quelle.xml');
});

it('P1-A3: 6 Einträge in Gliederungsform mit Gruppen, eingerückten Namen, Anzahl und allen Namen', async () => {
  const neu = ['A', 'B', 'C', 'D'];
  await zeigeBericht({
    berichtEintraege: [
      ...neu.map((n) => gesetzEintrag(n, 'neu')),
      gesetzEintrag('E', 'ersetzt'),
      gesetzEintrag('F', 'ersetzt'),
    ],
  });
  const kategorie = vorhanden(h.host.querySelector('[data-kategorie="gesetz"]'));
  const gruppen = Array.from(kategorie.querySelectorAll<HTMLElement>('[data-gruppe]'));
  expect(gruppen.map((g) => g.dataset.gruppe)).toEqual(['neu', 'ersetzt']);
  // Eine Kategorie mit mehreren Gruppen: Gruppen links, nur die Namen eingerückt.
  for (const g of gruppen) {
    const [kopf, namen] = Array.from(g.querySelectorAll<HTMLElement>('[data-zeile]'));
    expect(kopf?.dataset.einzug).toBe('0');
    expect(namen?.style.paddingLeft).toBe(textRollen.berichtGruppe.paddingLeft);
  }
  const [neuGruppe, ersetztGruppe] = gruppen.map((g) => g.textContent);
  expect(neuGruppe).toContain('(4)');
  for (const n of neu) expect(neuGruppe).toContain(n);
  expect(ersetztGruppe).toContain('(2)');
});

it('P1-A5: Konflikte erscheinen nicht im Bericht; nach Ersetzen steht der Eintrag unter Ersetzt', async () => {
  const konflikt: ImportKonflikt = {
    art: 'favoriten',
    anzeigename: 'KonfliktG',
    kurztitel: 'KonfliktG',
    importInhalt: '<favoriten />',
  };
  api.loesen.mockResolvedValue({ kategorie: 'favoriten', name: 'KonfliktG', aktion: 'ersetzt' });
  await zeigeBericht({ konflikte: [konflikt], berichtEintraege: [gesetzEintrag('BGB', 'neu')] });
  expect(h.host.querySelector('[data-kategorie="favoriten"]')).toBeNull();
  await act(async () => button('Ersetzen').click());
  // Zwei Einträge: Satzform; die Aktion „ersetzt“ steht im Satz der Kategorie.
  expect(kategorieText('favoriten')).toContain('KonfliktG ersetzt');
});

it('P1-A8: jede Meldung genau einmal im Bericht, kein Sammeltext', async () => {
  const meldung = (text: string): AktionsMeldung => ({
    text,
    typ: 'fehler',
    art: 'fehler',
    anlass: 'pruefabschluss',
    aenderungsstand: 'vollstaendig',
  });
  await zeigeBericht({
    berichtEintraege: [
      gesetzEintrag('BGB', 'neu', [meldung('Abgleich fehlgeschlagen X1')]),
      gesetzEintrag('StGB', 'neu', [meldung('Abgleich fehlgeschlagen X2')]),
    ],
  });
  const text = vorhanden(h.host.textContent);
  expect(text.split('Abgleich fehlgeschlagen X1')).toHaveLength(2);
  expect(text.split('Abgleich fehlgeschlagen X2')).toHaveLength(2);
});
