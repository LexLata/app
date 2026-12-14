// @vitest-environment jsdom
// Prüft Übergänge, Normalisierung, Sperren und Entwertung über den öffentlichen Hook.
import { act } from 'react';
import { expect, it } from 'vitest';
import { domTestWurzel } from '@/test/plattform/domTestWurzel';
import { useAuftragsentwertung, useSuchzustand } from './suchsteuerung.index';
import { wirksamerSuchbereich } from './suchzustand';

const dom = domTestWurzel();
type Steuerung = ReturnType<typeof useSuchzustand>;

async function rendere(gesetzAktiv: boolean) {
  const ref: { s?: Steuerung } = {};
  function Probe({ aktiv }: { aktiv: boolean }) {
    ref.s = useSuchzustand(aktiv);
    return null;
  }
  await act(async () => dom.root.render(<Probe aktiv={gesetzAktiv} />));
  return {
    get s() {
      if (!ref.s) throw new Error('nicht gerendert');
      return ref.s;
    },
    kontext: (aktiv: boolean) => act(async () => dom.root.render(<Probe aktiv={aktiv} />)),
  };
}

const norm = { modus: 'normmodus' } as const;
const aktiv = { modus: 'volltextmodus', bereich: 'aktivesGesetz' } as const;
const alle = { modus: 'volltextmodus', bereich: 'alleGesetze' } as const;

function aktuell(s: Steuerung) {
  if (!s.sitzung) throw new Error('keine Suchsitzung');
  return s.sitzung;
}

function zustand(s: Steuerung, gesetzAktiv: boolean) {
  const sitzung = s.sitzung;
  if (!sitzung) return null;
  return sitzung.modus === 'normmodus'
    ? 'norm'
    : `volltext:${wirksamerSuchbereich(sitzung, gesetzAktiv)}`;
}

it('wechselt mit aktivem Gesetz Norm öffnen → aktives Gesetz → alle → Norm öffnen unter Erhalt des Suchtexts', async () => {
  const h = await rendere(true);
  await act(async () => void h.s.aufrufen(norm));
  await act(async () => h.s.setSuchtext('§ 1 BGB'));
  const verlauf: (string | null)[] = [zustand(h.s, true)];
  for (const ziel of [aktiv, alle, norm]) {
    const vorher = aktuell(h.s).auftrag;
    await act(async () => void h.s.aufrufen(ziel));
    expect(h.s.istAuftragGueltig(vorher)).toBe(false);
    expect(aktuell(h.s).suchtext).toBe('§ 1 BGB');
    verlauf.push(zustand(h.s, true));
  }
  expect(verlauf).toEqual(['norm', 'volltext:aktivesGesetz', 'volltext:alleGesetze', 'norm']);
});

it('kennt ohne aktives Gesetz nur „alle Gesetze“', async () => {
  const h = await rendere(false);
  await act(async () => void h.s.aufrufen(norm));
  await act(async () => void h.s.aufrufen(aktiv));
  expect(zustand(h.s, false)).toBe('volltext:alleGesetze');
  const auftrag = aktuell(h.s).auftrag;
  // „alle“ ist bereits wirksam: kein Wechsel, kein entwerteter Auftrag.
  await act(async () => void h.s.aufrufen(alle));
  expect(h.s.istAuftragGueltig(auftrag)).toBe(true);
});

it('normalisiert den Bereich nach Wegfall des aktiven Gesetzes dauerhaft und entwertet den Auftrag', async () => {
  const h = await rendere(true);
  await act(async () => void h.s.aufrufen(aktiv));
  await act(async () => h.s.setSuchtext('Frist'));
  const auftrag = aktuell(h.s).auftrag;
  await h.kontext(false);
  expect(zustand(h.s, false)).toBe('volltext:alleGesetze');
  expect(h.s.istAuftragGueltig(auftrag)).toBe(false);
  expect(aktuell(h.s).suchtext).toBe('Frist');
  await h.kontext(true);
  expect(zustand(h.s, true)).toBe('volltext:alleGesetze');
});

it('lässt gesperrte Wechsel ohne Wirkung und Auftrag gültig', async () => {
  const h = await rendere(true);
  await act(async () => void h.s.aufrufen(norm));
  const vorher = h.s.sitzung;
  await act(async () => void h.s.aufrufen(aktiv, { gesperrt: true }));
  expect(h.s.sitzung).toBe(vorher);
  expect(h.s.istAuftragGueltig(vorher?.auftrag ?? -1)).toBe(true);
});

it('entwertet einen verzögerten Ergebnisauftrag und eine verzögerte Zielöffnung beim Wechsel und beim Ende', async () => {
  const h = await rendere(true);
  await act(async () => void h.s.aufrufen(aktiv));
  const ergebnis = aktuell(h.s).auftrag;
  let ergebnisUebernommen = false;
  const verzoegertesErgebnis = Promise.resolve().then(() => {
    if (h.s.istAuftragGueltig(ergebnis)) ergebnisUebernommen = true;
  });
  await act(async () => void h.s.aufrufen(alle));
  await verzoegertesErgebnis;
  expect(ergebnisUebernommen).toBe(false);

  const ziel = aktuell(h.s).auftrag;
  await act(async () => h.s.beenden());
  expect(h.s.istAuftragGueltig(ziel)).toBe(false);
});

it('beginnt einen neuen Aufruf leer, schließt beim Umschalten und bewahrt kontextfreie Fehlervorbelegung', async () => {
  const h = await rendere(true);
  await act(async () => void h.s.aufrufen(norm));
  await act(async () => h.s.setSuchtext('alt'));
  await act(async () => void h.s.aufrufen(norm, { umschalten: true }));
  expect(h.s.sitzung).toBeNull();
  await act(async () => void h.s.aufrufen(norm));
  expect(aktuell(h.s).suchtext).toBe('');

  const fehler = { suchtext: 'XYZ', meldung: 'Unbekannt', ohneAktivesGesetz: true } as const;
  await act(async () => void h.s.vorbelegen(fehler));
  expect(h.s.sitzung).toMatchObject({ modus: 'normmodus', suchtext: 'XYZ', vorbelegung: fehler });
  // Der Volltextbereich folgt dem tatsächlich aktiven Gesetz, nicht der Vorbelegung.
  await act(async () => void h.s.aufrufen(aktiv));
  expect(zustand(h.s, true)).toBe('volltext:aktivesGesetz');
  expect(h.s.sitzung).toMatchObject({ suchtext: 'XYZ', vorbelegung: '' });
});

it('behält ohne aktives Gesetz den Auftrag einer neuen Sitzung, bis ein Wechsel erfolgt', async () => {
  const h = await rendere(false);
  await act(async () => void h.s.vorbelegen(''));
  const normauftrag = aktuell(h.s).auftrag;
  await h.kontext(false);
  expect(h.s.istAuftragGueltig(normauftrag)).toBe(true);
  await act(async () => void h.s.aufrufen(aktiv));
  const volltextauftrag = aktuell(h.s).auftrag;
  expect(h.s.istAuftragGueltig(normauftrag)).toBe(false);
  await h.kontext(false);
  expect(h.s.istAuftragGueltig(volltextauftrag)).toBe(true);
});

it('entwertet laufende Zielöffnungen über useAuftragsentwertung nur bei zulässigen Wechseln und am Ende', async () => {
  const entwertet: number[] = [];
  const ref: { s?: Steuerung } = {};
  function Probe({ aktiv: gesetzAktiv }: { aktiv: boolean }) {
    const s = useSuchzustand(gesetzAktiv);
    ref.s = s;
    useAuftragsentwertung(s.sitzung?.auftrag, () => entwertet.push(1));
    return null;
  }
  const s = () => {
    if (!ref.s) throw new Error('nicht gerendert');
    return ref.s;
  };
  await act(async () => dom.root.render(<Probe aktiv />));
  await act(async () => void s().aufrufen(norm));
  await act(async () => s().setSuchtext('Frist'));
  await act(async () => void s().aufrufen(aktiv, { gesperrt: true }));
  expect(entwertet).toHaveLength(0);
  await act(async () => void s().aufrufen(aktiv));
  expect(entwertet).toHaveLength(1);
  await act(async () => void s().aufrufen(alle));
  expect(entwertet).toHaveLength(2);
  await act(async () => dom.root.render(<Probe aktiv={false} />));
  expect(entwertet).toHaveLength(2);
  await act(async () => void s().aufrufen(norm));
  expect(entwertet).toHaveLength(3);
  await act(async () => s().beenden());
  expect(entwertet).toHaveLength(4);
});
