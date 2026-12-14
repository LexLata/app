// oeffnenVorberechnung.ts
// Abgeleitete Indexdaten gelten ausschließlich für die Identität ihres Quellarrays.
import { kurztitelVergleichsform } from '@/lib/domain/gesetz/kurztitelVergleich';
import {
  eindeutigAbrufbareEintraege,
  type ImportindexSucheEintrag,
} from '@/lib/domain/importindex/importindexSucheEintrag';
import type { ImportindexKategorie } from '@/lib/domain/gesetz/normgeber';
import { IMPORTINDEX_KATEGORIEN, NORMGEBER_EU } from '@/lib/domain/gesetz/normgeber';
import { gesetzesreferenzSchluessel } from '@/lib/domain/gesetz/gesetzesreferenz';
import { istDurchfuehrungsakt } from '@/lib/domain/gesetz/euRechtsakt';
import { anfrageFuerKurztitelAbPosition } from '@/lib/domain/app/oeffnen/oeffnenAnfrage';
import { gesetzesrangNachSchluessel } from '@/lib/domain/app/oeffnen/gesetzesrangliste';
import { suchnamenFuerEintrag, type Suchname } from './oeffnenNamen';

export type ImportindexEintraege = Record<ImportindexKategorie, ImportindexSucheEintrag[]>;

export function holeImportindexVorbereitung(index: ImportindexEintraege): Vorbereitung[] {
  return IMPORTINDEX_KATEGORIEN.map((quelle) => bereiteImportindexVor(index[quelle], quelle));
}

/** Vorwärmung der Öffnen-Suchdaten für einen Importindex-Bestand. */
export function bereiteImportindexOeffnenSuchdatenVor(index: ImportindexEintraege): void {
  holeImportindexVorbereitung(index);
}

export function bereiteImportindexVor(
  eintraege: ImportindexSucheEintrag[],
  quelle: ImportindexKategorie,
) {
  let nachQuelle = vorbereitungen.get(eintraege);
  if (!nachQuelle) {
    nachQuelle = new Map();
    vorbereitungen.set(eintraege, nachQuelle);
  }
  const vorhanden = nachQuelle.get(quelle);
  if (vorhanden) return vorhanden;
  const kandidaten = eindeutigAbrufbareEintraege(eintraege).map((eintrag, reihenfolge) => {
    const normgeber = eintrag.normgeber ?? quelle;
    const originalReferenz = gesetzesreferenzSchluessel({
      kurztitel: eintrag.kurztitel,
      normgeber,
    });
    const referenz = gesetzesreferenzSchluessel({ kurztitel: eintrag.kurztitel.trim(), normgeber });
    return {
      eintrag,
      quelle,
      normgeber,
      referenz,
      originalReferenz,
      reihenfolge,
      rang: gesetzesrangNachSchluessel(originalReferenz),
      titel: {
        kurz: kurztitelVergleichsform(eintrag.kurztitel).trim(),
        lang: kurztitelVergleichsform(eintrag.langtitel),
      },
      namen: suchnamenFuerEintrag(eintrag, quelle),
      durchfuehrungsakt: quelle === NORMGEBER_EU && istDurchfuehrungsakt(eintrag.typ),
    };
  });
  const nachReferenz = new Map<string, ImportindexKandidat>();
  const nachSuchname = new Map<string, Suchnamenszuordnung[]>();
  for (const kandidat of kandidaten) {
    if (!nachReferenz.has(kandidat.originalReferenz))
      nachReferenz.set(kandidat.originalReferenz, kandidat);
    for (const [reihenfolge, suchname] of kandidat.namen.entries()) {
      const titel = suchname.name.trim();
      if (!titel) continue;
      const schluessel = kurztitelVergleichsform(titel);
      const zuordnung = { kandidat, suchname, titel, reihenfolge };
      const vorhanden = nachSuchname.get(schluessel);
      if (vorhanden) vorhanden.push(zuordnung);
      else nachSuchname.set(schluessel, [zuordnung]);
    }
  }
  const ergebnis: Vorbereitung = { kandidaten, nachReferenz, nachSuchname };
  nachQuelle.set(quelle, ergebnis);
  return ergebnis;
}
export type ImportindexKandidat = {
  eintrag: ImportindexSucheEintrag;
  rang: number;
  reihenfolge: number;
  quelle: ImportindexKategorie;
  normgeber: string;
  referenz: string;
  originalReferenz: string;
  titel: { kurz: string; lang: string };
  namen: ReturnType<typeof suchnamenFuerEintrag>;
  durchfuehrungsakt: boolean;
};

type Suchnamenszuordnung = {
  kandidat: ImportindexKandidat;
  suchname: Suchname;
  titel: string;
  reihenfolge: number;
};

type Vorbereitung = {
  readonly kandidaten: readonly ImportindexKandidat[];
  readonly nachReferenz: ReadonlyMap<string, ImportindexKandidat>;
  readonly nachSuchname: ReadonlyMap<string, readonly Suchnamenszuordnung[]>;
};
const vorbereitungen = new WeakMap<
  ImportindexSucheEintrag[],
  Map<ImportindexKategorie, Vorbereitung>
>();

/** Je sichtbarem Kandidaten der längste zulässige Originalname, bei Gleichstand der erste. */
export function loeseExakteImportindexSuchnamenAuf(
  text: string,
  vorbereitungen: readonly Vorbereitung[],
  sichtbar: (kandidat: ImportindexKandidat) => boolean,
): Map<ImportindexKandidat, Suchname> {
  const besteNamen = new Map<ImportindexKandidat, Suchnamenszuordnung>();
  if (!vorbereitungen.length) return new Map();

  for (const [suffix, beginn] of suchnamensuffixe(text)) {
    for (const vorbereitung of vorbereitungen) {
      const zuordnungen = vorbereitung.nachSuchname.get(suffix);
      if (zuordnungen)
        waehleBesteSuchnamen(
          besteNamen,
          zuordnungen,
          sichtbar,
          (titel) => !!anfrageFuerKurztitelAbPosition(text, titel, beginn),
        );
    }
  }
  return new Map([...besteNamen].map(([kandidat, { suchname }]) => [kandidat, suchname]));
}

/** Direkter Nachschlag zulässiger EG-Varianten in derselben Tabelle wie die Originalnamen. */
export function loeseExakteEgSuchnamenAuf(
  schluessel: Iterable<string>,
  vorbereitungen: readonly Vorbereitung[],
  sichtbar: (kandidat: ImportindexKandidat) => boolean,
): Map<ImportindexKandidat, Suchname> {
  const besteNamen = new Map<ImportindexKandidat, Suchnamenszuordnung>();
  for (const name of schluessel) {
    for (const vorbereitung of vorbereitungen) {
      const zuordnungen = vorbereitung.nachSuchname.get(name);
      if (zuordnungen) waehleBesteSuchnamen(besteNamen, zuordnungen, sichtbar);
    }
  }
  return new Map([...besteNamen].map(([kandidat, { suchname }]) => [kandidat, suchname]));
}

function waehleBesteSuchnamen(
  besteNamen: Map<ImportindexKandidat, Suchnamenszuordnung>,
  zuordnungen: readonly Suchnamenszuordnung[],
  sichtbar: (kandidat: ImportindexKandidat) => boolean,
  hatZulaessigeGrenze?: (titel: string) => boolean,
) {
  for (const zuordnung of zuordnungen) {
    const { kandidat, titel, reihenfolge } = zuordnung;
    if (!sichtbar(kandidat)) continue;
    const bisher = besteNamen.get(kandidat);
    if (
      bisher &&
      (bisher.titel.length > titel.length ||
        (bisher.titel.length === titel.length && bisher.reihenfolge < reihenfolge))
    )
      continue;
    if (!hatZulaessigeGrenze || hatZulaessigeGrenze(titel)) besteNamen.set(kandidat, zuordnung);
  }
}

/** Normalisierte Suffixe mit ihrer jeweils ersten Grenze im Originaltext. */
export function* suchnamensuffixe(text: string) {
  const gepruefteSuffixe = new Set<string>();
  for (let beginn = 0; beginn < text.length; beginn++) {
    const suffix = kurztitelVergleichsform(text.slice(beginn));
    if (gepruefteSuffixe.has(suffix)) continue;
    gepruefteSuffixe.add(suffix);
    yield [suffix, beginn] as const;
  }
}
