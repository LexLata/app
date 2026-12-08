// Ergebnisse und Befunde für Anbindungstests, die den Quellenimport an der Grenze
// importiereGesetzesreferenz ersetzen und jeden Lauf selbst beenden.
import type { AktionsMeldung, AktionsMeldungEmpfaenger } from '@/lib/domain/app/aktionsMeldung';
import type { GesetzDarstellung, Gesetzesreferenz } from '@/lib/domain/gesetz/gesetzTypes';
import { act } from 'react';
import { assert, expect, vi } from 'vitest';
import { leseBannerStand } from '@/lib/banner/banner.index';
import { gesetzMitNormen } from '@/test/gesetz/gesetzFabriken';
import { importindexFixture } from '@/test/import/europaImportFixtures';

/** Ein ersetzter Quellenimport: Referenz, Rückmeldewege und Abschluss. */
export interface Importlauf {
  referenz: Gesetzesreferenz;
  meldungEmpfangen?: AktionsMeldungEmpfaenger;
  beiWartenAufSperre?: () => void;
  beenden: (ergebnis: unknown) => void;
}

const gelesen = { status: 'fehlt', befunde: [] } as const;

export const importerfolgFuerTest = (gesetz: GesetzDarstellung) => ({
  art: 'erfolg',
  gesetz,
  ladeabschluss: gelesen,
  bestandspruefung: gelesen,
});

export const importfehlerFuerTest = (grund: string, meldung: string) => ({
  art: 'fehler',
  fehler: { grund, meldung },
  ladeabschluss: gelesen,
  bestandspruefung: gelesen,
});

/** Importbefund, der im Banner „Importiert“ als „ohne nichtamtliche Titel“ erscheint. */
const befundFuerTest = (betroffen: string): AktionsMeldung => ({
  text: 'Titel nicht ergänzt.',
  typ: 'warnung',
  grund: 'titelNichtErgaenzt',
  art: 'hinweis',
  anlass: 'import',
  aenderungsstand: 'keine',
  betroffen,
});

/** Importindex des Bundes mit je einem Angebot (Abrufkennung = Kurztitel). */
export const bundImportindexFuerTest = (kurztitel: readonly string[]) =>
  importindexFixture(
    'de-bund',
    kurztitel
      .map(
        (k) =>
          `<gesetz><kurztitel>${k}</kurztitel><langtitel>${k} Langtitel</langtitel><abrufkennung>${k}</abrufkennung></gesetz>`,
      )
      .join(''),
  );

/** Wählt per `waehlen` ein Importangebot und liefert den dadurch begonnenen Lauf. */
export async function neuerImportlauf(
  laeufe: readonly Importlauf[],
  kurztitel: string,
  waehlen: () => Promise<void>,
) {
  const bisher = laeufe.length;
  await waehlen();
  return await vi.waitFor(() => {
    const lauf = laeufe.slice(bisher).find((l) => l.referenz.kurztitel === kurztitel);
    assert(lauf);
    return lauf;
  });
}

export async function beendeImportlauf(lauf: Importlauf, ergebnis: unknown) {
  await act(async () => lauf.beenden(ergebnis));
  for (let i = 0; i < 5; i++) await act(async () => {});
}

/** Beendet den Lauf erfolgreich mit einem Befund und prüft das Banner „Importiert“. */
export async function importiereMitBefund(lauf: Importlauf) {
  const { kurztitel } = lauf.referenz;
  lauf.meldungEmpfangen?.(befundFuerTest(kurztitel));
  await beendeImportlauf(lauf, importerfolgFuerTest(gesetzMitNormen(['1'], { kurztitel })));
  await vi.waitFor(() => expect(leseBannerStand()).toHaveLength(1));
  expect(leseBannerStand()[0]).toMatchObject({
    art: 'vorgangsergebnis',
    text: `Importiert: ${kurztitel} (ohne nichtamtliche Titel).`,
  });
}
