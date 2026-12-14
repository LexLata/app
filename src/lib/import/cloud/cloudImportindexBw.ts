// Bindet den BW-Abgleich an Playwright und das Cloud-Staging an.
import { setTimeout as warte } from 'node:timers/promises';
import { NORMGEBER_DE_BW } from '@/lib/domain/gesetz/normgeber';
import {
  verarbeiteBwImportindex,
  type BwImportindexAbruffehler,
} from '@/lib/import/intern/importindex-erstellung/importindex-erstellung.index';
import { mitBwBrowser } from './cloudBwBrowser';
import { aktualisiereCloudImportindex, type CloudImportindexAuftrag } from './cloudImportindex';

function beschreibeAbruffehler(fehler: BwImportindexAbruffehler) {
  switch (fehler.art) {
    case 'uebersicht':
      return {
        art: fehler.art,
        beschreibung: `Übersichtsseite ${fehler.teil} konnte nicht gelesen werden.`,
      };
    case 'dokument':
      return {
        art: fehler.art,
        beschreibung: 'Die Dokumentseite für einen neuen Permalink konnte nicht gelesen werden.',
      };
    case 'leer':
      return {
        art: fehler.art,
        beschreibung: 'Die Übersichtsseiten enthalten keine lesbaren Einträge.',
      };
    case 'abbruch':
      return fehler;
  }
}

export async function aktualisiereCloudImportindexBw(auftrag: CloudImportindexAuftrag) {
  const { signal } = auftrag;
  return aktualisiereCloudImportindex(NORMGEBER_DE_BW, auftrag, async (speichern, altXML) => {
    const lauf = await mitBwBrowser(({ uebersicht, dokument }) => {
      const abrufbeginn = new Date();
      return verarbeiteBwImportindex({
        ladeUebersicht: uebersicht,
        // Wie in der App zählt eine unlesbare Dokumentseite als fehlgeschlagener Eintrag.
        // Große Lücken fängt die Plausibilitätsprüfung ab.
        ladeDokument: (adresse) => dokument(adresse).catch(() => null),
        leseBestand: () => Promise.resolve({ xml: altXML }),
        warte: (verzoegerung) => warte(verzoegerung, undefined, { signal }),
        pruefeAbbruch: () => signal?.aborted === true,
        speichern: (_basis, { xml, markiert, permalinkFehlgeschlagen }) =>
          Promise.resolve({ xml, abrufbeginn, zusatz: { markiert, permalinkFehlgeschlagen } }),
      });
    }, signal).catch((ursache: unknown) => {
      if (!signal?.aborted) throw ursache;
      return { erfolg: false, fehler: { art: 'abbruch' } } as const;
    });
    if (!lauf.erfolg) return { erfolg: false, fehler: beschreibeAbruffehler(lauf.fehler) };
    const { xml, abrufbeginn, zusatz } = lauf.ergebnis;
    return { erfolg: true, ergebnis: await speichern(xml, abrufbeginn, zusatz) };
  });
}
