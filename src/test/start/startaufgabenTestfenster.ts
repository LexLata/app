// Gemeinsame Hilfen der Startaufgaben-Integrationstests: angemeldete Fenster nach jedem Test
// abmelden, Mocks zurücksetzen; minimales Gesetzes-XML.
import { afterEach, vi } from 'vitest';

type Empfang = { abmelden: () => Promise<void> };

/** Registriert das Aufräumen und liefert `merke`, das ein Fenster zum Abmelden vormerkt. */
export function startaufgabenFenster() {
  const empfaenger: Empfang[] = [];
  afterEach(async () => {
    for (const e of empfaenger.splice(0)) await e.abmelden();
    vi.restoreAllMocks();
  });
  return function merke<T extends Empfang>(e: T): T {
    empfaenger.push(e);
    return e;
  };
}

export const gesetzXml = (titel: string) =>
  `<gesetz><infos><kurztitel>${titel}</kurztitel><normgeber>de-bund</normgeber></infos><inhalt><norm id="p1"><bezeichnung>§ 1</bezeichnung><text><absatz>Text</absatz></text></norm></inhalt></gesetz>`;
