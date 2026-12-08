// Prüft die vorbereitete Anfrage unabhängig von Browser-Auswahl und Fenstern.
import { expect, it, vi } from 'vitest';
import { gesetzDarstellung, normaleNorm } from '@/test/gesetz/gesetzFabriken';
import { markierungsEintrag } from '@/test/markierungen/markierungsFabriken';
import { normAusgangsstelle } from '@/test/markierungen/ausgangsstelleFabrik';
import { ausstehendesPromise } from '@/test/plattform/ausstehendesPromise';
import { leseBannerStand } from '@/lib/banner/banner.index';
import { elementstand } from '@/test/markierungen/elementstandFabrik';
import type { GesetzLader } from '@/lib/gesetz-laden/gesetz-laden.index';
import type { AuswahlErgebnis } from '@/lib/domain/textpfad/textpfad.index';
import {
  bereiteKommentarBearbeitungVor,
  bereiteNeueMarkierungsAnfrageVor,
  bereiteVerweisBearbeitungVor,
} from './bearbeitungsanfrage.index';

const norm = normaleNorm({
  bezeichnung: '§ 1',
  id: 'sichtbar',
  xmlId: 'n1',
  titel: 'Anwendungsbereich',
});
const gesetz = gesetzDarstellung({ kurztitel: 'BGB', elemente: [{ typ: 'norm', data: norm }] });
const ausgangsstelle = normAusgangsstelle('§ 1');
const auswahl: AuswahlErgebnis = {
  xmlId: 'n1',
  textstelle: {
    pfad: { typ: 'bereich', bereich: 'amtlicherTitel' },
    zeichenbereichStart: 0,
    zeichenbereichEnde: 9,
  },
  bezugstext: 'Anwendung',
};

const { mitDatenordner } = await vi.hoisted(() => import('@/test/plattform/datenordnerAttrappe'));
const fs = vi.hoisted(() => ({ exists: vi.fn(async () => false) }));
vi.mock('@tauri-apps/api/core', () => ({ invoke: mitDatenordner(vi.fn()) }));
vi.mock('@tauri-apps/api/path', () => ({ join: async (...teile: string[]) => teile.join('/') }));
vi.mock('@tauri-apps/plugin-fs', () => ({ readDir: async () => [], exists: fs.exists }));

it('verwendet Ausgangsstelle und Textbezug aus der gesicherten Auswahl', async () => {
  const anfrage = await bereiteNeueMarkierungsAnfrageVor(gesetz, auswahl);
  expect(anfrage).toMatchObject({
    gesetz: { kurztitel: 'BGB' },
    ausgangsstelle,
    ausgangsBezeichnung: '§ 1',
    auswahl: { textstelle: auswahl.textstelle, bezugstext: 'Anwendung' },
    aktuellesElement: norm,
  });
  expect(anfrage).not.toHaveProperty('openerLabel');
});

it('legt nur bei bewusst fehlender Auswahl pauschal an', async () => {
  const aktiv = { aktivesElementId: 'sichtbar' };
  await expect(bereiteNeueMarkierungsAnfrageVor(gesetz, undefined)).resolves.toBeNull();
  await expect(
    bereiteNeueMarkierungsAnfrageVor(gesetz, { ...auswahl, xmlId: 'entfallen' }, aktiv),
  ).resolves.toBeNull();
  await expect(
    bereiteNeueMarkierungsAnfrageVor(gesetz, { fehler: 'leer' }, aktiv),
  ).resolves.toBeNull();
  await expect(
    bereiteNeueMarkierungsAnfrageVor(gesetz, { fehler: 'ueberspannt-mehrere' }, aktiv),
  ).resolves.toBeNull();
  await expect(bereiteNeueMarkierungsAnfrageVor(gesetz, undefined, aktiv)).resolves.toMatchObject({
    ausgangsstelle,
    auswahl: undefined,
    aktuellesElement: undefined,
  });
});

it('verwirft die abgesicherte Auswahl, wenn sich während der Prüfung der Kontext ändert', async () => {
  const pruefung = ausstehendesPromise<boolean>();
  fs.exists.mockClear().mockReturnValueOnce(pruefung.promise);
  let aktuell = true;
  const anfrage = bereiteNeueMarkierungsAnfrageVor(gesetz, auswahl, { istAktuell: () => aktuell });
  await vi.waitFor(() => expect(fs.exists).toHaveBeenCalled());
  aktuell = false;
  pruefung.resolve(false);
  await expect(anfrage).resolves.toBeNull();
});

it.each(['ueberspannt-mehrere', 'markierungsanhang'] as const)(
  'meldet den Fehler %s nach einer entwerteten Auswahl nicht verspätet',
  async (fehler) => {
    const vorher = leseBannerStand();
    let aktuell = true;
    const anfrage = bereiteNeueMarkierungsAnfrageVor(
      gesetz,
      { fehler },
      { istAktuell: () => aktuell },
    );
    aktuell = false;
    await expect(anfrage).resolves.toBeNull();
    expect(leseBannerStand()).toEqual(vorher);
  },
);

it('übernimmt bei der Bearbeitung den ursprünglichen Eintrag auch bei fehlender Ausgangsstelle', async () => {
  const ladeGesetz: GesetzLader = async () => ({ status: 'fehlt', befunde: [] });
  const empfangen = vi.fn();
  const elementstandVorher = elementstand();
  const bezug = {
    typ: 'bezugstext',
    textstelle: auswahl.textstelle,
    bezugstext: 'Alt',
  } as const;
  const kommentar = markierungsEintrag({
    typ: 'kommentar',
    ausgangsstelle,
    kommentarText: 'Bisher',
    bezug,
  });
  const verweisinhalt = { verweistext: '§ 9 BGB', verweisziele: [] };
  const verweis = markierungsEintrag({
    typ: 'verweismarkierung',
    ausgangsstelle,
    verweisinhalt,
    bezug: { typ: 'pauschal', elementstand: elementstandVorher },
  });
  await expect(
    bereiteKommentarBearbeitungVor(gesetz, ladeGesetz, kommentar, empfangen),
  ).resolves.toMatchObject({
    ausgangsstelle,
    ausgangsBezeichnung: undefined,
    bearbeiten: {
      textbezug: { textstelle: auswahl.textstelle, bezugstext: 'Alt' },
      kommentarText: 'Bisher',
      vorher: { kommentarText: 'Bisher', elementstand: undefined },
    },
  });
  await expect(
    bereiteVerweisBearbeitungVor(gesetz, ladeGesetz, verweis, empfangen),
  ).resolves.toMatchObject({
    ausgangsstelle,
    ausgangsBezeichnung: undefined,
    bearbeiten: {
      textbezug: undefined,
      verweistext: '§ 9 BGB',
      vorher: { verweisinhalt, elementstand: elementstandVorher },
    },
  });
});
