// Sichert den gemeinsamen Katalog und seine Menü- und Handler-Verbraucher.
import { readFileSync } from 'node:fs';
import { expect, it } from 'vitest';
import { leseMenuQuellen, sammleRustMenuIds } from '@/../scripts/gemeinsam/menuQuellenLesen';
import { HAMBURGER_MENU_STRUKTUR, type MenuKnoten } from '@/desktop/lib/plattform/menu/menu.index';
import {
  parseTastenkuerzel,
  reservierteTastenkuerzel,
  tastenkuerzelFamilie,
  tastenkuerzelKatalog,
} from '@/lib/plattform/tastenkuerzel/tastenkuerzel.index';

// Nur die Anzeigeeinträge haben voneinander getrennte lokale Geltungsbereiche.
function lokaleKontexte(eintrag: (typeof tastenkuerzelKatalog)[number]): string[] {
  if (eintrag.bereich === 'hilfsfenster') return [eintrag.thema];
  if (eintrag.bereich !== 'overlay') return [''];
  if (eintrag.thema !== 'Alle Overlays') return [eintrag.thema];
  return [
    ...new Set(tastenkuerzelKatalog.filter((e) => e.bereich === 'overlay').map((e) => e.thema)),
  ];
}

const PLATTFORMEN = ['macos', 'windows', 'linux', 'ios', 'android'] as const;
type Plattform = (typeof PLATTFORMEN)[number];

function modifierAufPlattform(primaer: 'CmdOrCtrl' | 'Ctrl' | null, plattform: Plattform) {
  const cmd = plattform === 'macos' || plattform === 'ios';
  return {
    meta: primaer === 'CmdOrCtrl' && cmd,
    ctrl: primaer === 'Ctrl' || (primaer === 'CmdOrCtrl' && !cmd),
  };
}

it('enthält eindeutige IDs, gültige Plattformen und parsebare Formate', () => {
  const ids = new Set<string>();
  for (const eintrag of tastenkuerzelKatalog) {
    expect(ids.has(eintrag.id), eintrag.id).toBe(false);
    ids.add(eintrag.id);
    if (eintrag.plattformen !== undefined) {
      expect(eintrag.plattformen.length, eintrag.id).toBeGreaterThan(0);
      expect(new Set(eintrag.plattformen).size, eintrag.id).toBe(eintrag.plattformen.length);
      expect(PLATTFORMEN, eintrag.id).toEqual(expect.arrayContaining(eintrag.plattformen));
    }
    if (eintrag.bereich === 'system') {
      expect(eintrag).toMatchObject({ menue: false, behandlung: 'A' });
    }
    if (eintrag.menue) expect(eintrag.plattformen, eintrag.id).toBeUndefined();
  }
});

function katalogAufPlattform(plattform: Plattform) {
  return tastenkuerzelKatalog.filter((e) => e.plattformen?.includes(plattform) ?? true);
}

function belegungenAufPlattform(accelerator: string, plattform: Plattform) {
  const { taste, primaer, shift, alt } = parseTastenkuerzel(accelerator);
  const modifier = modifierAufPlattform(primaer, plattform);
  const shiftVarianten = taste === '+' && !shift ? [false, true] : [shift];
  return shiftVarianten.map((shift) => ({ taste, ...modifier, shift, alt }));
}

it.each(PLATTFORMEN)('belegt Tastenkürzel je Bereich auf %s eindeutig', (plattform) => {
  const belegungen = new Set<string>();
  const systembelegungen = new Set<string>();
  const appbelegungen = new Set<string>();
  for (const eintrag of katalogAufPlattform(plattform)) {
    const varianten = tastenkuerzelFamilie(eintrag.accelerator).flatMap((accelerator) =>
      belegungenAufPlattform(accelerator, plattform),
    );
    for (const variante of varianten) {
      const belegung = JSON.stringify(variante);
      const system = eintrag.bereich === 'system';
      expect((system ? appbelegungen : systembelegungen).has(belegung), eintrag.id).toBe(false);
      (system ? systembelegungen : appbelegungen).add(belegung);
      lokaleKontexte(eintrag).forEach((kontext) => {
        const schluessel = `${eintrag.bereich}:${kontext}:${belegung}`;
        expect(belegungen.has(schluessel), `${eintrag.id}: ${schluessel}`).toBe(false);
        belegungen.add(schluessel);
      });
    }
  }
});

const NATIV_PER_APPKIT_SCHRIFTKUERZEL = new Set([
  'gesetzesschrift-vergroessern',
  'gesetzesschrift-verkleinern',
  'gesetzesschrift-zuruecksetzen',
]);

it('verknüpft alle nativen Menü-Kürzel mit dem Katalog ohne Accelerator-Literale', () => {
  const rust = leseMenuQuellen();
  expect(rust).not.toMatch(/Some\("CmdOrCtrl\+/);
  const menuRs = readFileSync('src-tauri/src/menu.rs', 'utf8');
  expect(menuRs).toContain('schriftkuerzel_key_equivalent');
  const menueEintraege = [
    ...rust.matchAll(/with_id\(\s*handle,\s*(?:\/\/[^\n]*\n\s*)*"([a-z0-9-]+)"([\s\S]*?)\)\?;/g),
  ];
  for (const eintrag of tastenkuerzelKatalog.filter((e) => e.menue)) {
    const menueEintrag = menueEintraege.find((treffer) => treffer[1] === eintrag.id);
    expect(menueEintrag, eintrag.id).toBeDefined();
    if (NATIV_PER_APPKIT_SCHRIFTKUERZEL.has(eintrag.id)) {
      expect(menueEintrag![2], eintrag.id).toContain('None::<&str>');
      expect(menuRs, eintrag.id).toContain(`"${eintrag.id}"`);
    } else {
      expect(menueEintrag![2], eintrag.id).toContain(`accelerator("${eintrag.id}")`);
    }
  }
});

it('findet auch native Menü-IDs ohne Tastenkürzel vollständig im Dropdown-Menü', () => {
  function blattIds(knoten: MenuKnoten[]): string[] {
    return knoten.flatMap((eintrag) => {
      if (eintrag.trennstrich) return [];
      return eintrag.kinder ? blattIds(eintrag.kinder) : [eintrag.id];
    });
  }
  expect([...sammleRustMenuIds(leseMenuQuellen())].sort()).toEqual(
    blattIds(HAMBURGER_MENU_STRUKTUR).sort(),
  );
});

it('bezieht jedes Windows/Linux-Menü-Kürzel ohne Literale aus dem Katalog', () => {
  const quelle = readFileSync('src/desktop/lib/plattform/menu/menuStruktur.ts', 'utf8');
  expect(quelle).not.toMatch(/accelerator:\s*['"]/);
  function pruefe(knoten: MenuKnoten[]) {
    for (const eintrag of knoten) {
      if (eintrag.trennstrich) continue;
      if (eintrag.kinder) pruefe(eintrag.kinder);
      if (eintrag.accelerator) {
        const katalogEintrag = tastenkuerzelKatalog.find((e) => e.id === eintrag.id);
        expect(katalogEintrag, eintrag.id).toBeDefined();
        expect(eintrag.accelerator, eintrag.id).toBe(katalogEintrag!.accelerator);
      }
    }
  }
  pruefe(HAMBURGER_MENU_STRUKTUR);
});

it('ordnet jedem J-Eintrag genau eine Aktion und jeder Aktion einen J-Eintrag zu', () => {
  const handler = readFileSync('src/desktop/hooks/eingabe/useTastenkuerzel.ts', 'utf8');
  const zuordnung = handler.match(
    /const tastenkuerzelAktionen[\s\S]*?= \{([\s\S]*?)\n {4}\};/,
  )![1]!;
  const aktionsIds = [...zuordnung.matchAll(/^ {6}'?([a-z-]+)'?:/gm)].map((m) => m[1]);
  // Neues Fenster ist J; der Handler schließt macOS und unbekannte Plattformen aus.
  const ausnahmen: string[] = [];
  expect(new Set(aktionsIds).size).toBe(aktionsIds.length);
  expect(aktionsIds.sort()).toEqual(
    tastenkuerzelKatalog
      .filter((e) => e.behandlung === 'J' && !ausnahmen.includes(e.id))
      .map((e) => e.id)
      .sort(),
  );
  expect(handler).not.toMatch(/match:|e\.key|e\.code/);
});

it('bestimmt die Einführungs-Erlaubnis über Katalog-IDs', () => {
  const helper = readFileSync('src/desktop/hooks/eingabe/useTastenkuerzel.helpers.ts', 'utf8');
  const erlaubnis = helper.slice(
    helper.indexOf('export function istTastenkuerzelWaehrendEinfuehrungErlaubt'),
    helper.indexOf('// Speziellere Tastenkürzel'),
  );
  expect(erlaubnis).toContain('findeTastenkuerzel');
  expect(erlaubnis).not.toMatch(/toLowerCase\(\) === '[gs]'/);
});

it('führt die Navigation im Gesetztext einschließlich aller neuen Pfeilbelegungen', () => {
  const erwarteteTasten = [
    'ArrowUp',
    'ArrowDown',
    'Alt+ArrowUp',
    'Alt+ArrowDown',
    'CmdOrCtrl+ArrowUp',
    'CmdOrCtrl+ArrowDown',
    'ArrowLeft',
    'Shift+ArrowLeft',
    'ArrowRight',
    'Shift+ArrowRight',
    'CmdOrCtrl+ArrowLeft',
    'CmdOrCtrl+ArrowRight',
  ];
  for (const accelerator of erwarteteTasten) {
    expect(
      tastenkuerzelKatalog.find((e) => e.bereich === 'gesetztext' && e.accelerator === accelerator),
    ).toMatchObject({ behandlung: 'A', menue: false });
  }
});

it('führt Overlay- und Hilfsfensterkürzel ohne globale Reservierung', () => {
  const { tasten, codes } = reservierteTastenkuerzel('windows');
  for (const eintrag of tastenkuerzelKatalog.filter((e) =>
    ['overlay', 'hilfsfenster'].includes(e.bereich),
  )) {
    expect(eintrag).toMatchObject({ behandlung: 'A', menue: false, physisch: false });
  }
  expect(tasten.some((e) => e.taste === 'enter' || e.taste === ' ')).toBe(false);
  expect(codes.some((e) => ['Enter', 'Space'].includes(e.code))).toBe(false);
});

it('zeigt jedes native Katalog-Menükürzel auch im Windows/Linux-Menü', () => {
  function sammle(knoten: MenuKnoten[]): MenuKnoten[] {
    return knoten.flatMap((eintrag) =>
      !eintrag.trennstrich && eintrag.kinder ? [eintrag, ...sammle(eintrag.kinder)] : [eintrag],
    );
  }
  const menue = sammle(HAMBURGER_MENU_STRUKTUR);
  for (const eintrag of tastenkuerzelKatalog.filter((e) => e.menue)) {
    const knoten = menue.find((e) => e.id === eintrag.id);
    if (eintrag.id === 'gesetzesschrift-vergroessern') {
      expect(knoten, eintrag.id).toBeDefined();
      expect(knoten).not.toHaveProperty('accelerator');
    } else {
      expect(knoten, eintrag.id).toMatchObject({
        accelerator: eintrag.accelerator,
      });
    }
  }
});

it.each(PLATTFORMEN)(
  'reserviert sämtliche anwendbaren App- und Systembelegungen auf %s',
  (plattform) => {
    const { tasten, codes } = reservierteTastenkuerzel(plattform);
    const eintraege = katalogAufPlattform(plattform).filter((eintrag) =>
      ['global', 'gesetztext', 'system'].includes(eintrag.bereich),
    );
    for (const eintrag of eintraege) {
      const varianten = tastenkuerzelFamilie(eintrag.accelerator).flatMap((accelerator) =>
        belegungenAufPlattform(accelerator, plattform),
      );
      for (const { taste, ...modifier } of varianten) {
        if (!Object.values(modifier).some(Boolean)) continue;
        if (eintrag.physisch) {
          const code = /^\d$/.test(taste) ? `Digit${taste}` : `Key${taste.toUpperCase()}`;
          expect(codes, eintrag.id).toContainEqual({ code, ...modifier });
        } else {
          expect(tasten, eintrag.id).toContainEqual({ taste, ...modifier });
        }
      }
    }
  },
);
