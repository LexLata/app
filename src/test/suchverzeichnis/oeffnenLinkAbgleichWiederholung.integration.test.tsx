// @vitest-environment jsdom
// Echte Navigation, Abgleich und Einzelöffnung; nur native Zugriffe werden angehalten.
import { io, nativeAttrappeZuruecksetzen } from '@/test/einfuehrung/einfuehrungNativeAttrappe';
import { act, useEffect } from 'react';
import { beforeEach, expect, it, vi } from 'vitest';
import { domTestWurzel } from '@/test/plattform/domTestWurzel';
import { useAppTabs } from '@/desktop/hooks/tabs/useAppTabs';
import { useGesetzVerwaltung } from '@/desktop/hooks/tabs/useGesetzVerwaltung';
import { useGesetzOeffnen } from '@/desktop/hooks/tabs/useGesetzOeffnen';
import { useInterneNavigation } from '@/desktop/hooks/fenster/useInterneNavigation';
import { useOeffnenLinkNavigation } from '@/hooks/useOeffnenLinkNavigation';
import { bereiteSuchverzeichnisVor } from '@/lib/gesetz-laden/gesetz-laden.index';
import { leseSuchverzeichnis } from '@/lib/persistenz/gesetz/gesetz.index';
const dom = domTestWurzel();
function sperre() {
  let fertig = () => {};
  const warten = new Promise<void>((resolve) => {
    fertig = resolve;
  });
  return { warten, fertig };
}
const xml = (titel: string) =>
  `<gesetz><infos><kurztitel>${titel}</kurztitel><normgeber>de-bund</normgeber></infos><inhalt><norm id="p1"><bezeichnung>§ 1</bezeichnung><text><absatz>Text</absatz></text></norm></inhalt></gesetz>`;
let zustand: (ReturnType<typeof useAppTabs> & ReturnType<typeof useGesetzVerwaltung>) | undefined;
let navigation: ReturnType<typeof useGesetzOeffnen> | undefined;
const suchfehler = vi.fn();
let anmeldung: unknown;
let auftrag: unknown;
function Host() {
  const tabs = useAppTabs();
  const verwaltung = useGesetzVerwaltung(tabs);
  const oeffnen = useGesetzOeffnen({ ...tabs, ...verwaltung });
  const oeffnenLinkAusfuehren = useOeffnenLinkNavigation({
    zeigeSuchfehler: suchfehler,
  });
  useInterneNavigation({ ...tabs, ...oeffnen, startAbgeschlossen: true, oeffnenLinkAusfuehren });
  useEffect(() => {
    zustand = { ...tabs, ...verwaltung };
    navigation = oeffnen;
  });
  return null;
}
beforeEach(() => {
  nativeAttrappeZuruecksetzen();
  localStorage.clear();
  suchfehler.mockReset();
  anmeldung = undefined;
  auftrag = { kennung: 1, auftrag: { type: 'oeffnen', suchtext: '1' }, neuesFenster: false };
  io.dateien.set('gesetze/A_de-bund.xml', xml('A'));
  io.dateien.set('gesetze/X_de-bund.xml', xml('X'));
  const nativ = io.invoke.getMockImplementation();
  io.invoke.mockImplementation(async (name, args) => {
    if (name === 'interne_navigation_bereit') {
      anmeldung = args.anmeldung;
      return auftrag;
    }
    if (name === 'interne_navigation_lesen') return anmeldung === args.anmeldung ? auftrag : null;
    if (name === 'interne_navigation_anzeigen' || name === 'interne_navigation_abmelden') return;
    if (name === 'interne_navigation_bestaetigen') {
      auftrag = null;
      return;
    }
    return nativ?.(name, args);
  });
});
async function pruefeOeffnungsabschluss(bestandsmeldung = false) {
  await vi.waitFor(async () => {
    await act(async () => {});
    expect(auftrag).toBeNull();
  });
  const tab = zustand?.tabs.find((t) => t.id === zustand?.aktiverTabId);
  expect(zustand?.holeTabGesetz(tab)?.kurztitel).toBe('A');
  expect(tab?.initialNorm).toBe('p1');
  // Genau eine Öffnung: kein zweiter Tab für dasselbe Ziel.
  expect(zustand?.tabs.filter((t) => zustand?.holeTabGesetz(t)?.kurztitel === 'A')).toHaveLength(1);
  // Ein vor der Trefferwahl unlesbares Suchverzeichnis meldet nur der erste Versuch.
  if (bestandsmeldung)
    expect(suchfehler).toHaveBeenCalledExactlyOnceWith({
      suchtext: '1',
      meldung: 'Das Gesetz konnte nicht verlässlich geladen werden.',
      ohneAktivesGesetz: true,
    });
  else expect(suchfehler).not.toHaveBeenCalled();
}
it.each(['Dateilesen', 'Abgleichabschluss'] as const)(
  'wiederholt nach wiederhergestellter Lesbarkeit trotz noch offenem altem %s',
  async (phase) => {
    const alterAbschluss = sperre();
    const abschlussBegonnen = sperre();
    const suchvorbereitungBegonnen = sperre();
    let lesbar = false;
    let gehalten = false;
    const senden = io.emitTo.getMockImplementation();
    io.vorLesen = (pfad) => {
      if (pfad.endsWith('gesetze/A_de-bund.xml') && !lesbar) {
        if (phase === 'Dateilesen') {
          gehalten = true;
          abschlussBegonnen.fertig();
          return alterAbschluss.warten.then(() => {
            throw new Error('Datei gesperrt');
          });
        }
        throw new Error('Datei gesperrt');
      }
      if (gehalten && anmeldung && pfad.endsWith('cache/suchverzeichnis.json'))
        suchvorbereitungBegonnen.fertig();
      return undefined;
    };
    io.emitTo.mockImplementation(async (...args: unknown[]) => {
      if (args[1] === 'gesetze-geaendert' && !gehalten && phase === 'Abgleichabschluss') {
        gehalten = true;
        abschlussBegonnen.fertig();
        await alterAbschluss.warten;
      }
      return senden?.(...args);
    });
    const hintergrund = bereiteSuchverzeichnisVor();
    let wiederholung: Promise<void> | undefined;
    try {
      await abschlussBegonnen.warten;
      const alterStand = await leseSuchverzeichnis();
      if (phase === 'Abgleichabschluss')
        expect(alterStand.eintraege.some((e) => e.status === 'nicht-lesbar')).toBe(true);
      else expect(alterStand.abgeglichen).toBe(false);
      await act(async () => dom.root.render(<Host />));
      await suchvorbereitungBegonnen.warten;
      expect(auftrag).not.toBeNull();
      lesbar = true;
      wiederholung = zustand?.gleicheGesetzeAb();
      alterAbschluss.fertig();
      await act(async () => {
        await hintergrund;
        await wiederholung;
      });
      expect((await leseSuchverzeichnis()).eintraege.every((e) => e.status === 'in-ordnung')).toBe(
        true,
      );
      await pruefeOeffnungsabschluss(true);
    } finally {
      alterAbschluss.fertig();
      await hintergrund;
      await wiederholung;
    }
  },
);

it('verliert einen erfolgreichen Abgleich nicht hinter einem später beendeten erfolglosen Einzelöffnen', async () => {
  await bereiteSuchverzeichnisVor();
  const lesenBegonnen = sperre();
  const alterLesefehler = sperre();
  let anzahl = 0;
  io.vorLesen = (pfad) => {
    if (!pfad.endsWith('gesetze/A_de-bund.xml')) return undefined;
    anzahl++;
    if (anzahl === 1) {
      lesenBegonnen.fertig();
      return alterLesefehler.warten.then(() => {
        throw new Error('Alter Lesefehler');
      });
    }
    return undefined;
  };
  try {
    await act(async () => dom.root.render(<Host />));
    await lesenBegonnen.warten;
    expect(auftrag).not.toBeNull();
    await act(async () => zustand?.gleicheGesetzeAb());
    expect((await leseSuchverzeichnis()).abgeglichen).toBe(true);
    expect(anzahl).toBe(1);
    await act(async () => alterLesefehler.fertig());
    await pruefeOeffnungsabschluss();
    expect(anzahl).toBe(2);
  } finally {
    alterLesefehler.fertig();
  }
});

it('wiederholt einen echten Leertreffer nach erfolgreichem Abgleich nicht', async () => {
  await bereiteSuchverzeichnisVor();
  auftrag = {
    kennung: 1,
    auftrag: { type: 'oeffnen', suchtext: 'Unbekannt' },
    neuesFenster: false,
  };
  await act(async () => dom.root.render(<Host />));
  await vi.waitFor(async () => {
    await act(async () => {});
    expect(auftrag).toBeNull();
  });
  expect(suchfehler).toHaveBeenCalledOnce();
  await act(async () => zustand?.gleicheGesetzeAb());
  await act(async () => {});
  expect(suchfehler).toHaveBeenCalledOnce();
  expect(zustand?.tabs.some((t) => zustand?.holeTabGesetz(t))).toBe(false);
});

const aktivesGesetz = () =>
  zustand?.holeTabGesetz(zustand.tabs.find((t) => t.id === zustand?.aktiverTabId))?.kurztitel;
const X = { kurztitel: 'X', normgeber: 'de-bund' };
function loeseAb(abloesung: 'ausdrückliche Zielwahl' | 'ungültigen Link') {
  // Desktop-Linkanbindung: gültige Links öffnen über gesetzesreferenzOeffnen,
  // ungültige entwerten über entwerte (useTiefenLinks).
  if (abloesung === 'ungültigen Link') navigation?.entwerte();
  else navigation?.gesetzesreferenzOeffnen({ gesetzesreferenz: X, nurInstalliert: true });
}

/** Die abgelöste Absicht ist quittiert; auch ein weiterer Abgleich öffnet sie nicht. */
async function pruefeQuittiertOhneAlteOeffnung(abloesung: Parameters<typeof loeseAb>[0]) {
  await vi.waitFor(async () => {
    await act(async () => {});
    expect(auftrag).toBeNull();
  });
  await act(async () => zustand?.gleicheGesetzeAb());
  await act(async () => {});
  expect(zustand?.tabs.some((t) => zustand?.holeTabGesetz(t)?.kurztitel === 'A')).toBe(false);
  expect(aktivesGesetz()).toBe(abloesung === 'ausdrückliche Zielwahl' ? 'X' : undefined);
}

it.each(['ausdrückliche Zielwahl', 'ungültigen Link'] as const)(
  'ein vorgemerkter Öffnen-Link bleibt nach %s auch bei erfolgreichem Abgleich wirkungslos',
  async (abloesung) => {
    let lesbar = false;
    io.vorLesen = (pfad) => {
      if (pfad.endsWith('gesetze/A_de-bund.xml') && !lesbar) throw new Error('Datei gesperrt');
      return undefined;
    };
    await bereiteSuchverzeichnisVor();
    await act(async () => dom.root.render(<Host />));
    await vi.waitFor(() => expect(suchfehler).toHaveBeenCalledOnce());
    expect(auftrag).not.toBeNull();
    await act(async () => loeseAb(abloesung));
    if (abloesung === 'ausdrückliche Zielwahl')
      await vi.waitFor(() => expect(aktivesGesetz()).toBe('X'));
    lesbar = true;
    await act(async () => zustand?.gleicheGesetzeAb());
    // Die abgelöste Absicht ist fachlich erledigt und wird quittiert, nicht wiederholt.
    await pruefeQuittiertOhneAlteOeffnung(abloesung);
    expect(suchfehler).toHaveBeenCalledOnce();
  },
);

it.each(['ausdrückliche Zielwahl', 'ungültigen Link'] as const)(
  'eine verzögerte Öffnen-Link-Suche wird durch %s vor der Zielübergabe entwertet',
  async (abloesung) => {
    await bereiteSuchverzeichnisVor();
    const verzeichnis = sperre();
    const begonnen = sperre();
    let halten = true;
    io.vorLesen = (pfad) => {
      if (!halten || !pfad.endsWith('cache/suchverzeichnis.json')) return undefined;
      halten = false;
      begonnen.fertig();
      return verzeichnis.warten;
    };
    try {
      await act(async () => dom.root.render(<Host />));
      await begonnen.warten;
      await act(async () => loeseAb(abloesung));
      if (abloesung === 'ausdrückliche Zielwahl')
        await vi.waitFor(() => expect(aktivesGesetz()).toBe('X'));
      await act(async () => verzeichnis.fertig());
      await pruefeQuittiertOhneAlteOeffnung(abloesung);
      expect(suchfehler).not.toHaveBeenCalled();
    } finally {
      verzeichnis.fertig();
    }
  },
);

it('bestätigt ein veraltet gespeichertes „abgeglichen“ vor der Leertrefferentscheidung', async () => {
  // Gespeicherter Stand eines früheren Laufs: abgeglichen, aber ohne das inzwischen vorhandene X.
  io.dateien.set(
    'cache/suchverzeichnis.json',
    JSON.stringify({ version: 1, abgeglichen: true, eintraege: [] }),
  );
  auftrag = { kennung: 1, auftrag: { type: 'oeffnen', suchtext: 'X' }, neuesFenster: false };
  await act(async () => dom.root.render(<Host />));
  await vi.waitFor(async () => {
    await act(async () => {});
    expect(auftrag).toBeNull();
  });
  expect(suchfehler).not.toHaveBeenCalled();
  expect(aktivesGesetz()).toBe('X');
});
