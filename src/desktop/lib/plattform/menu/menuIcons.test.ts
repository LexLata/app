// menuIcons.test.ts
// Prüft die Iconvarianten für Datenschutz, Tastenkürzel und Updateprüfung in allen Menüstatus.
import { expect, it, vi } from 'vitest';
import { existsSync } from 'node:fs';
import { menuIconPfad } from './menuIcons';
vi.mock('@/lib/plattform/dateipfade', () => ({ ressourcenPfad: async (pfad: string) => pfad }));
it.each(
  ['datenschutz', 'tastenkuerzel'].flatMap((id) =>
    (
      [
        [false, true, 'light'],
        [false, false, 'light-disabled'],
        [true, true, 'dark'],
        [true, false, 'dark-disabled'],
      ] as const
    ).map(([dunkel, aktiv, ordner]) => ({ id, dunkel, aktiv, ordner })),
  ),
)('verwendet $id bei dunkel=$dunkel und aktiv=$aktiv', async ({ id, dunkel, aktiv, ordner }) => {
  expect(await menuIconPfad(id, dunkel, aktiv)).toBe(`icons/menu/${ordner}/${id}.png`);
});
it.each([
  [false, true, 'light'],
  [false, false, 'light-disabled'],
  [true, true, 'dark'],
  [true, false, 'dark-disabled'],
] as const)(
  'verwendet für Nach App-Updates suchen bei dunkel=%s und aktiv=%s das Download-Icon',
  async (dunkel, aktiv, ordner) => {
    expect(await menuIconPfad('nach-updates-suchen', dunkel, aktiv)).toBe(
      `icons/menu/${ordner}/nach_updates_suchen.png`,
    );
  },
);
it('verwendet für Über LexLata das Info-Icon', async () => {
  expect(await menuIconPfad('ueber', true, false)).toBe('icons/menu/dark-disabled/gesetz_info.png');
});

it.each([
  ['gesetze', 'gesetzesuebersicht.png'],
  ['suche', 'volltext_alle.png'],
  ['ansicht', 'gesetzesschrift_vergroessern.png'],
])('verwendet ein vorhandenes Untermenüsymbol für %s', async (id, datei) => {
  for (const [dunkel, ordner] of [
    [false, 'light'],
    [true, 'dark'],
  ] as const) {
    const pfad = await menuIconPfad(id, dunkel, true);
    expect(pfad).toBe(`icons/menu/${ordner}/${datei}`);
    expect(existsSync(`src-tauri/${pfad}`)).toBe(true);
  }
});

it.each([
  'geoeffnetes-gesetz-aktualisieren',
  'gesetzesschrift-vergroessern',
  'gesetzesschrift-verkleinern',
  'gesetzesschrift-zuruecksetzen',
])('liefert für %s die vorhandenen PNGs in allen vier Varianten', async (id) => {
  for (const [dunkel, aktiv, ordner] of [
    [false, true, 'light'],
    [false, false, 'light-disabled'],
    [true, true, 'dark'],
    [true, false, 'dark-disabled'],
  ] as const) {
    const pfad = await menuIconPfad(id, dunkel, aktiv);
    const symbol = id === 'geoeffnetes-gesetz-aktualisieren' ? 'gesetze-aktualisieren' : id;
    expect(pfad).toBe(`icons/menu/${ordner}/${symbol.replaceAll('-', '_')}.png`);
    expect(existsSync(`src-tauri/${pfad}`)).toBe(true);
  }
});
