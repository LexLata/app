// @vitest-environment jsdom
// Nachrangiger Startabruf eines fehlenden Datenbankindex über den echten Startanschluss.
import { startaufgabenGrenze } from './startaufgabenNativeGrenze';
import { expect, it, vi } from 'vitest';
import { startaufgabenFenster } from './startaufgabenTestfenster';
const merke = startaufgabenFenster();

const INDEX = 'https://raw.githubusercontent.com/lexlata/gesetze/main/datenbankindex.xml';
const ZEIT = '2026-01-03T10:00:00Z';
const index = `<datenbankindex version="1"><infos><verarbeitungszeit>${ZEIT}</verarbeitungszeit></infos><inhalt/></datenbankindex>`;

it('stößt den Abruf nach dem Suchverzeichnisabgleich an und schließt die Startaufgaben trotz offener Netzantwort ab', async () => {
  const n = startaufgabenGrenze();
  let antworten = (_: Response) => {};
  const abrufe: number[] = [];
  n.datenbanknetz((url) => {
    if (url !== INDEX) return Promise.reject(new Error(`Unerwarteter Abruf: ${url}`));
    abrufe.push(n.schritt);
    return new Promise<Response>((resolve) => (antworten = resolve));
  });
  const a = await n.kontext('main');
  const b = await n.kontext('zweites');
  await merke(a.start.anmelden()).bereit;
  await merke(b.start.anmelden()).bereit;
  // Alle Startaufgaben enden, obwohl die Netzantwort offen ist.
  await vi.waitFor(() => expect(n.schritt).toBe(5));
  expect(n.stand).toMatchObject({ fehler: null, vorbehalte: [] });
  // Angestoßen im Suchverzeichnisschritt (vor dem Titelabgleich); genau ein Download.
  const anstoesse = n.protokoll.filter((p) => p.name === 'datenbankindex_lesen');
  expect(anstoesse.map((p) => p.schritt)).toEqual([1]);
  expect(abrufe).toHaveLength(1);
  expect(n.indexabrufGesperrt).toBe(true);
  expect(n.dateien.has('datenbankindex.xml')).toBe(false);
  antworten(new Response(index));
  await vi.waitFor(() => expect(n.dateien.get('datenbankindex.xml')).toBe(index));
  expect(n.indexabrufGesperrt).toBe(false);
});

it('bleibt bei Netzfehler ohne Startfehler und gibt die Abrufsperre frei', async () => {
  const n = startaufgabenGrenze();
  n.datenbanknetz(() => Promise.reject(new TypeError('offline')));
  const a = await n.kontext('main');
  await merke(a.start.anmelden()).bereit;
  await vi.waitFor(() => expect(n.schritt).toBe(5));
  await vi.waitFor(() => expect(n.indexabrufGesperrt).toBe(false));
  expect(n.stand).toMatchObject({ fehler: null, vorbehalte: [] });
  expect(n.dateien.has('datenbankindex.xml')).toBe(false);
});
