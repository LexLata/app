// Ermittelt nur den Bedarf für das allgemeine Wechselangebot.
import { istDurchfuehrungsakt } from '@/lib/domain/gesetz/euRechtsakt';
import { kurztitelVergleichsform } from '@/lib/domain/gesetz/kurztitelVergleich';
import { IMPORTINDEX_KATEGORIEN, NORMGEBER_EU } from '@/lib/domain/gesetz/normgeber';
import type { ImportindexEintraege } from './suchbestand/oeffnenVorberechnung';
import { parseSuchanfrage } from './oeffnenAnfrage';
import { suchnamenFuerEintrag } from './suchbestand/oeffnenNamen';
import type { Suchverzeichniseintrag } from './suchbestand/suchverzeichnis';

const normalisiere = (titel: string) => kurztitelVergleichsform(titel).trim();

export function istEingabeFuerOeffnen(text: string, kurztitel?: ReadonlySet<string>): boolean {
  const eingabe = text.trim();
  if (!eingabe) return false;
  return (
    /^(?:\d|§|art\.|(?:art|artikel|paragraf|paragraph)(?![\p{L}\p{M}\p{N}_]))/iu.test(eingabe) ||
    parseSuchanfrage(eingabe).erwaegungsgrundNummer !== null ||
    (kurztitel?.has(normalisiere(eingabe)) ?? false)
  );
}

export function bereiteKurztitelFuerWechselangebotVor({
  suchverzeichnis,
  importindex,
  euDurchfuehrungsaktSuche = false,
}: {
  suchverzeichnis?: readonly Suchverzeichniseintrag[];
  importindex?: ImportindexEintraege;
  euDurchfuehrungsaktSuche?: boolean;
}): ReadonlySet<string> {
  const titel = new Set<string>();
  for (const eintrag of suchverzeichnis ?? []) {
    if (eintrag.status === 'in-ordnung') titel.add(normalisiere(eintrag.kurztitel));
  }
  if (!importindex) return titel;
  for (const quelle of IMPORTINDEX_KATEGORIEN) {
    for (const eintrag of importindex[quelle]) {
      // Genau wie in Öffnen bleibt der Hauptkurztitel eines Durchführungsakts exakt auffindbar.
      const nurHauptkurztitel =
        quelle === NORMGEBER_EU && istDurchfuehrungsakt(eintrag.typ) && !euDurchfuehrungsaktSuche;
      const suchnamen = nurHauptkurztitel
        ? [{ name: eintrag.kurztitel }]
        : suchnamenFuerEintrag(eintrag, quelle);
      for (const { name } of suchnamen) titel.add(normalisiere(name));
    }
  }
  return titel;
}
