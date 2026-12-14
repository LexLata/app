// Gleicht den BW-Importindex mit den neun systematischen Übersichtsseiten ab.
import { berechneVerzoegerungMs } from '@/lib/import/intern/quellenabruf/quellenabruf.index';
import { ermittleNeueEintraege, erstelleAbgleichsplan } from './bwImportindexKern.abgleich';
import {
  leseGuterPermalink,
  leseUebersichtsseiteSchlechteLinks,
} from './bwImportindexKern.parsing';
import {
  type ImportindexEintrag,
  pruefeNichtLeer,
  sortiereUndMarkiereDuplikate,
} from './importindexErstellung';
import { wendeBWAbgleichsplanAn } from './importindexBWRohxml';
import { parseImportindex } from '@/lib/import/intern/importindexbestand/importindexbestand.index';

const DOK_IDS = Array.from({ length: 9 }, (_, i) => `jlr-BWFFNAbsch${i + 1}`);
// Das Portal verwendet für das Landesverwaltungsgesetz ein abweichendes Kürzel.
const KURZTITEL_KORREKTUREN: Record<string, string> = { VwG: 'LVG' };

type BwAbgleich = ReturnType<typeof wendeBWAbgleichsplanAn> & { permalinkFehlgeschlagen: number };

interface BwImportindexAbrufe {
  ladeUebersicht: (dokId: string) => Promise<string>;
  ladeDokument: (adresse: string) => Promise<string | null>;
  warte: (verzoegerung: number) => Promise<void>;
  pruefeAbbruch?: () => boolean;
  fortschritt?: (text: string) => void;
}

interface BwImportindexAuftrag<
  Bestand extends { xml: string },
  Ergebnis,
> extends BwImportindexAbrufe {
  leseBestand: () => Promise<Bestand>;
  speichern: (bestand: Bestand, abgleich: BwAbgleich) => Promise<Ergebnis>;
}

export type BwImportindexAbruffehler =
  | { art: 'abbruch' }
  | { art: 'uebersicht'; teil: string; text: string }
  | { art: 'leer' | 'dokument'; text: string };

type Ladeergebnis<T> = { ok: true; wert: T } | { ok: false; fehler: BwImportindexAbruffehler };

function abgebrochen() {
  return { ok: false, fehler: { art: 'abbruch' } } as const;
}

async function ladeUebersichten(
  auftrag: BwImportindexAbrufe,
): Promise<Ladeergebnis<ImportindexEintrag[]>> {
  const eintraege: ImportindexEintrag[] = [];
  for (const [i, dokId] of DOK_IDS.entries()) {
    if (auftrag.pruefeAbbruch?.()) return abgebrochen();
    auftrag.fortschritt?.(
      `Importindex Landesrecht BW: Datei ${i + 1}/${DOK_IDS.length} analysieren …`,
    );
    try {
      eintraege.push(...leseUebersichtsseiteSchlechteLinks(await auftrag.ladeUebersicht(dokId)));
    } catch (ursache) {
      if (auftrag.pruefeAbbruch?.()) return abgebrochen();
      const text = `${dokId}: ${ursache instanceof Error ? ursache.message : String(ursache)}`;
      return { ok: false, fehler: { art: 'uebersicht', teil: dokId, text } };
    }
  }
  if (auftrag.pruefeAbbruch?.()) return abgebrochen();
  // Ein guter Permalink kann zu mehreren gültigen Fassungen führen.
  const sortiert = sortiereUndMarkiereDuplikate(
    eintraege,
    (kurztitel) => KURZTITEL_KORREKTUREN[kurztitel] ?? kurztitel,
    false,
  );
  const text = pruefeNichtLeer(sortiert, 'landesrecht-bw.de');
  return text ? { ok: false, fehler: { art: 'leer', text } } : { ok: true, wert: sortiert };
}

async function warteVorPermalink(
  auftrag: BwImportindexAbrufe,
  verzoegerung: number,
  nummer: number,
  gesamt: number,
) {
  if (verzoegerung === 0) return;
  auftrag.fortschritt?.(
    `Importindex Landesrecht BW: Permalink ${nummer}/${gesamt} – kurze Pause (${(verzoegerung / 1000).toFixed(1)}s) …`,
  );
  await auftrag.warte(verzoegerung);
}

async function ladePermalink(
  kandidat: ImportindexEintrag,
  auftrag: BwImportindexAbrufe,
  nummer: number,
  gesamt: number,
): Promise<Ladeergebnis<ImportindexEintrag | null>> {
  if (auftrag.pruefeAbbruch?.()) return abgebrochen();
  try {
    await warteVorPermalink(auftrag, berechneVerzoegerungMs(nummer), nummer, gesamt);
    if (auftrag.pruefeAbbruch?.()) return abgebrochen();
    auftrag.fortschritt?.(`Importindex Landesrecht BW: Permalink ${nummer}/${gesamt} laden …`);
    const html = await auftrag.ladeDokument(kandidat.abrufkennung);
    if (auftrag.pruefeAbbruch?.()) return abgebrochen();
    const abrufkennung = html && leseGuterPermalink(html);
    return { ok: true, wert: abrufkennung ? { ...kandidat, abrufkennung } : null };
  } catch (ursache) {
    if (auftrag.pruefeAbbruch?.()) return abgebrochen();
    const text = ursache instanceof Error ? ursache.message : String(ursache);
    return { ok: false, fehler: { art: 'dokument', text } };
  }
}

async function ladePermalinks(
  kandidaten: ImportindexEintrag[],
  auftrag: BwImportindexAbrufe,
): Promise<Ladeergebnis<ImportindexEintrag[]>> {
  const erfolgreicheKandidaten: ImportindexEintrag[] = [];
  for (const [i, kandidat] of kandidaten.entries()) {
    const ergebnis = await ladePermalink(kandidat, auftrag, i + 1, kandidaten.length);
    if (!ergebnis.ok) return ergebnis;
    if (ergebnis.wert) erfolgreicheKandidaten.push(ergebnis.wert);
  }
  return { ok: true, wert: erfolgreicheKandidaten };
}

export async function verarbeiteBwImportindex<Bestand extends { xml: string }, Ergebnis>(
  auftrag: BwImportindexAuftrag<Bestand, Ergebnis>,
): Promise<
  { erfolg: true; ergebnis: Ergebnis } | { erfolg: false; fehler: BwImportindexAbruffehler }
> {
  const uebersichten = await ladeUebersichten(auftrag);
  if (!uebersichten.ok) return { erfolg: false, fehler: uebersichten.fehler };
  const basis = await auftrag.leseBestand();
  if (auftrag.pruefeAbbruch?.()) return { erfolg: false, fehler: { art: 'abbruch' } };
  const bestehende = parseImportindex(basis.xml);
  const kandidaten = ermittleNeueEintraege(uebersichten.wert, bestehende);
  const permalinks = await ladePermalinks(kandidaten, auftrag);
  if (!permalinks.ok) return { erfolg: false, fehler: permalinks.fehler };
  if (auftrag.pruefeAbbruch?.()) return { erfolg: false, fehler: { art: 'abbruch' } };
  const plan = erstelleAbgleichsplan(permalinks.wert, bestehende, uebersichten.wert);
  const heute = new Date().toISOString().slice(0, 10);
  const abgleich = wendeBWAbgleichsplanAn(basis.xml, plan, uebersichten.wert, bestehende, heute);
  const ergebnis = await auftrag.speichern(basis, {
    ...abgleich,
    permalinkFehlgeschlagen: kandidaten.length - permalinks.wert.length,
  });
  return { erfolg: true, ergebnis };
}
