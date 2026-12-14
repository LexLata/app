// euGesetzesxml.ts
// Liest vollständige EU-Quellen offline mit geprüfter Herkunft und Originalzuordnung und erzeugt
// daraus GesetzesXML. Quellen einschließlich Herkunft bleiben unverändert; nichts wird gelöscht.
import type { ImportindexSucheEintrag } from '@/lib/import/intern/importindexbestand/importindexbestand.index';
import {
  extrahiereEuErwaegungsgruende,
  konvertiereEuQuelle,
  type EuQuelle,
} from '@/lib/import/intern/eu/eu.index';
import { originalZuordnung, pruefeEuQuellgruppe } from './euHerkunft';

export interface EuGesetzesXMLUmgebung {
  leseHerkunft(kurztitel: string): Promise<string | null>;
  leseArchiv(art: 'konsolidiert' | 'original', kurztitel: string): Promise<Uint8Array | null>;
  nachbereiten(xml: string, eintrag: ImportindexSucheEintrag): Promise<string>;
  pruefeXML(xml: string): boolean;
  schreibeGesetzesXML(kurztitel: string, xml: string): Promise<void>;
  jetzt(): Date;
}
export async function erzeugeEuGesetzesXMLAusBestand(
  eintrag: ImportindexSucheEintrag,
  umgebung: EuGesetzesXMLUmgebung,
): Promise<{ fehler?: string; teilerfolg?: string }> {
  const text = await umgebung.leseHerkunft(eintrag.kurztitel);
  const vorab = pruefeEuQuellgruppe(text, eintrag.abrufkennung, {
    konsolidiert: true,
    original: true,
  });
  if ('grund' in vorab) return { fehler: vorab.grund };
  const { herkunft } = vorab;
  const quelle: EuQuelle = { archive: {}, herkunft };
  const basis = await umgebung.leseArchiv(herkunft.fassung, eintrag.kurztitel);
  if (!basis) return { fehler: 'Basisarchiv fehlt.' };
  quelle.archive[herkunft.fassung] = basis;
  if (
    herkunft.fassung === 'konsolidiert' &&
    originalZuordnung(herkunft) === eintrag.abrufkennung &&
    herkunft.ergaenzung !== 'nicht-noetig'
  ) {
    const original = await umgebung.leseArchiv('original', eintrag.kurztitel);
    if (original) {
      const gelesen = extrahiereEuErwaegungsgruende(original);
      if ('fehler' in gelesen) return { fehler: gelesen.fehler.meldung };
      quelle.archive.original = original;
    }
  }
  return erzeugeEuGesetzesXML(quelle, eintrag, umgebung);
}

/** Konvertiert, bereitet nach, prüft die Darstellbarkeit und schreibt zuletzt das GesetzesXML. */
async function erzeugeEuGesetzesXML(
  quelle: EuQuelle,
  eintrag: ImportindexSucheEintrag,
  umgebung: EuGesetzesXMLUmgebung,
): Promise<{ fehler?: string; teilerfolg?: string }> {
  let xml: string;
  let originalFehlt: boolean;
  try {
    const konvertiert = konvertiereEuQuelle(eintrag, quelle, umgebung.jetzt());
    if ('fehler' in konvertiert) throw Error(konvertiert.fehler.meldung);
    originalFehlt = konvertiert.originalFehlt;
    xml = await umgebung.nachbereiten(konvertiert.xml, eintrag);
    if (!umgebung.pruefeXML(xml)) throw Error('Das GesetzesXML konnte nicht gelesen werden.');
  } catch (fehler) {
    return { fehler: String(fehler) };
  }
  await umgebung.schreibeGesetzesXML(eintrag.kurztitel, xml);
  return originalFehlt && quelle.herkunft.ergaenzung !== 'nicht-verfuegbar'
    ? {
        teilerfolg:
          'Original für die nötigen Erwägungsgründe fehlt; GesetzesXML ohne Ergänzung gespeichert.',
      }
    : {};
}
