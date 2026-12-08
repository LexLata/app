// konfliktansichtTestAufbau.tsx
// Gemeinsamer Aufbau der Zielkonflikt-Integrationstests ohne App-Bezug: native Attrappe,
// Ereignisgrenze, Prüfverwaltung und ein geprüfter BGB-Verweis auf Art. 10, 5 und 999 GG;
// dazu DOM-Helfer für Konfliktzeilen und gespeicherte Verweisziele.
import { act } from 'react';
import { beforeEach, vi } from 'vitest';
import { gesetzesreferenz } from '@/test/gesetz/gesetzFabriken';
import { markierungsEintrag } from '@/test/markierungen/markierungsFabriken';
import { verweisziel } from '@/test/markierungen/verweiszielFabrik';
import { normAusgangsstelle } from '@/test/markierungen/ausgangsstelleFabrik';
import * as nativeFenster from '@/test/markierungen/markierungsFensterNativeAttrappe';
import type { domTestWurzel } from '@/test/plattform/domTestWurzel';

const konfliktTestpfad = 'markierungen/BGB_de-bund-markierungen.xml';

/** Registriert den gemeinsamen beforeEach-Aufbau; Netzattrappen bleiben im Testmodul. */
export function konfliktansichtTestAufbau(dom: ReturnType<typeof domTestWurzel>) {
  const m = nativeFenster.markierungsFensterNativeAttrappe();
  const pfad = konfliktTestpfad;
  // Nach resetModules je Test neu geladen; Zugriff vor dem Laden ist ein Testfehler.
  let geladen:
    | {
        eintragsbearbeitung: typeof import('@/lib/markierungen/eintrag/eintrag.index');
        markierungen: typeof import('@/lib/markierungen/markierungskonflikte/markierungskonflikte.index');
      }
    | undefined;
  const ladeStand = () => {
    if (!geladen) throw new Error('Module erst im beforeEach verfügbar.');
    return geladen;
  };
  const module = {
    get eintragsbearbeitung() {
      return ladeStand().eintragsbearbeitung;
    },
    get markierungen() {
      return ladeStand().markierungen;
    },
  };

  beforeEach(async () => {
    // Browser-Geometrie als externe Grenze; diese Tests beginnen nach der Erklärung.
    vi.stubGlobal(
      'ResizeObserver',
      class {
        observe() {}
        disconnect() {}
      },
    );
    localStorage.setItem('lexlata.markierungskonfliktErklaerungGelesen', 'true');
    vi.resetModules();
    vi.clearAllMocks();
    m.dateien.clear();
    m.empfang.clear();
    m.label = 'markierungskonflikte';
    // Die native Ereignisgrenze liefert die echten Speicher-Broadcasts an das Fenster.
    vi.doMock('@tauri-apps/api/event', () => ({
      listen: async (name: string, callback: (event: { payload: unknown }) => void) => {
        m.empfang.set(name, callback);
        return () => m.empfang.delete(name);
      },
      emitTo: async (_ziel: unknown, name: string, payload: unknown) => {
        m.empfang.get(name)?.({ payload });
      },
    }));
    nativeFenster.bereiteMarkierungsFensterDateienVor();
    nativeFenster.bereiteMarkierungsFensterPruefverwaltungVor();
    const nativ = m.invoke.getMockImplementation()!;
    m.invoke.mockImplementation(async (befehl, args) => {
      if (befehl === 'import_aktualisierung_starten') return args?.vorgangskennung;
      if (befehl === 'gesetz_vorgangs_sperre_versuchen_zu_erhalten') return true;
      if (
        befehl === 'gesetz_vorgangs_sperre_freigeben' ||
        befehl === 'import_aktualisierung_beenden' ||
        befehl === 'interne_navigation_senden'
      )
        return;
      return nativ(befehl, args);
    });
    m.dateien.set('markierungskonflikte.xml', '<markierungskonflikte pruefstatus="aktuell"/>');
    geladen = {
      eintragsbearbeitung: await import('@/lib/markierungen/eintrag/eintrag.index'),
      markierungen:
        await import('@/lib/markierungen/markierungskonflikte/markierungskonflikte.index'),
    };
    module.markierungen.initialisiereMarkierungen();
    await module.eintragsbearbeitung.hinzufuegenMarkierung(
      gesetzesreferenz({ kurztitel: 'BGB' }),
      markierungsEintrag({
        bezug: { typ: 'pauschal' as const, elementstand: { textlaenge: 0 } },
        typ: 'verweismarkierung',
        ausgangsstelle: normAusgangsstelle('§ 1'),

        verweisinhalt: {
          verweistext: 'Art. 10, 5 und 999 GG',
          verweisziele: ['10', '5', '999'].map((bezeichnung, index) =>
            verweisziel({
              typ: 'zielnorm',
              gesetz: { kurztitel: 'GG', normgeber: 'de-bund' },
              bezeichnung: `Art. ${bezeichnung}`,
              elementstand: { titel: 'Alter Titel', textlaenge: 99 },
              verweistextZeichenbereich: [index * 5, index * 5 + 4] as [number, number],
            }),
          ),
        },
      }),
      () => {},
    );
    await module.markierungen.pruefeAlleMarkierungen(() => {});
  });
  async function abwarten(pruefen: () => void) {
    await vi.waitFor(async () => {
      await act(async () => {});
      pruefen();
    });
  }
  function textNormal(text: string | null) {
    return text?.replaceAll('\u00a0', ' ');
  }
  function zeile(text: string) {
    return [...dom.host.querySelectorAll('span')].find(
      (el) => textNormal(el.textContent) === text,
    )!;
  }
  function ausgewaehlteZeile() {
    return [...dom.host.querySelectorAll('span')].find((el) => el.style.color === 'var(--akzent)');
  }
  function gespeicherteZiele() {
    return [
      ...new DOMParser()
        .parseFromString(m.dateien.get(pfad)!, 'application/xml')
        .querySelectorAll('verweisziel'),
    ];
  }
  return {
    m,
    pfad,
    module,
    knopf: nativeFenster.markierungsFensterBedienung(() => dom.host).knopf,
    abwarten,
    textNormal,
    zeile,
    ausgewaehlteZeile,
    gespeicherteZiele,
  };
}
