// verweisdiagnoseTextblaetter.ts
// Durchläuft die vom Darstellungsparser gelesenen Textteile mit ihren Textpfaden.
import type {
  AbsatzDarstellung,
  ListenEintragDarstellung,
  SatzDarstellung,
} from '@/lib/domain/gesetz/gesetzTypes';
import type { Eintragskette, Textpfad } from '@/lib/domain/gesetz/textpfadTypes';

type NormtextPfad = Extract<Textpfad, { typ: 'normtext' }>;
type Text = { text?: string; fortsetzung?: string };
type Blatt = { pfad: NormtextPfad; text: string; versatz: number };

function* textteile(inhalt: Text, pfad: NormtextPfad): Iterable<Blatt> {
  yield { pfad, text: inhalt.text ?? '', versatz: 0 };
  if (inhalt.fortsetzung) {
    yield { pfad, text: inhalt.fortsetzung, versatz: inhalt.text?.length ?? 0 };
  }
}

function* eintragsblaetter(
  eintraege: readonly ListenEintragDarstellung[],
  pfad: NormtextPfad,
): Iterable<Blatt> {
  const anzahl = new Map<string, number>();
  for (const eintrag of eintraege) {
    const { bezeichnung, ebene, saetze, untereintraege } = eintrag;
    const wiederholung = anzahl.get(bezeichnung) ?? 0;
    anzahl.set(bezeichnung, wiederholung + 1);
    const schritt = { bezeichnung, ebene, wiederholung: wiederholung || undefined };
    const kette: Eintragskette = pfad.eintraege
      ? [pfad.eintraege[0], ...pfad.eintraege.slice(1), schritt]
      : [schritt];
    const eintragspfad = { ...pfad, eintraege: kette };
    if (saetze) {
      for (const satz of saetze) {
        yield* textteile(satz, { ...eintragspfad, satzInEintrag: satz.zahl });
      }
    } else {
      yield* textteile(eintrag, eintragspfad);
      yield* eintragsblaetter(untereintraege, eintragspfad);
    }
  }
}

function* satzblaetter(saetze: readonly SatzDarstellung[], basis: NormtextPfad) {
  for (const satz of saetze) {
    const pfad = { ...basis, satz: satz.zahl };
    yield* textteile(satz, pfad);
    yield* eintragsblaetter(satz.eintraege, pfad);
  }
}

export function* durchlaufeTextblaetter(absaetze: readonly AbsatzDarstellung[]): Iterable<Blatt> {
  const anzahl = new Map<string | undefined, number>();
  for (const absatz of absaetze) {
    const wiederholung = anzahl.get(absatz.bezeichnung) ?? 0;
    anzahl.set(absatz.bezeichnung, wiederholung + 1);
    const basis = {
      typ: 'normtext',
      absatz: absatz.bezeichnung,
      absatzWiederholung: wiederholung || undefined,
    } as const;
    if (absatz.unterabsaetze) {
      for (const unterabsatz of absatz.unterabsaetze) {
        yield* satzblaetter(unterabsatz.saetze, { ...basis, unterabsatz: unterabsatz.bezeichnung });
      }
    } else {
      yield* satzblaetter(absatz.saetze, basis);
    }
  }
}
