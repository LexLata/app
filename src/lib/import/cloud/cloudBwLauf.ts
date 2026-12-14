// Prüft den BW-Grundbestand mit dem Landesrecht-Portal und dem gemeinsamen Importkern.
import { setTimeout as warte } from 'node:timers/promises';
import { kurztitelVergleichsform } from '@/lib/domain/gesetz/kurztitelVergleich';
import { NORMGEBER_DE_BW } from '@/lib/domain/gesetz/normgeber';
import { parseGeladenesGesetz } from '@/lib/import/intern/bw/bw.index';
import { datenbankImportindexpfad } from '@/lib/import/intern/datenbankvertrag/datenbankvertrag.index';
import { parseImportindex } from '@/lib/import/intern/importindexbestand/importindexbestand.index';
import {
  berechneVerzoegerungMs,
  parallelMitLimit,
} from '@/lib/import/intern/quellenabruf/quellenabruf.index';
import { liesBestand, mitCloudReferenzen, type CloudAuftrag } from './cloudBestand';
import { mitBwBrowser } from './cloudBwBrowser';
import {
  erfasseNationalenQuellenfehler,
  pruefeNationalesGesetz,
  schreibeNationalesStaging,
  type Gesetzesstand,
} from './cloudNationalerStand';

const normgeber = NORMGEBER_DE_BW;

interface CloudBwAuftrag extends CloudAuftrag {
  signal?: AbortSignal;
  jetzt?: () => Date;
}

/** Prüft den BW-Grundbestand mit höchstens zwei gleichzeitigen Quellenabrufen. */
export async function aktualisiereCloudBw(auftrag: CloudBwAuftrag) {
  const { signal, jetzt = () => new Date() } = auftrag;
  signal?.throwIfAborted();
  const bestand = await liesBestand(auftrag, jetzt(), normgeber);
  const ergebnisse = new Map<string, Gesetzesstand>();
  if (bestand.titel.length) {
    const importindex = await bestand.liesRessource(
      `resources/${datenbankImportindexpfad(normgeber)}`,
    );
    const angebote = parseImportindex(importindex, normgeber);
    let abrufe = 0;
    await mitCloudReferenzen(bestand, (kontext) =>
      mitBwBrowser(
        ({ gesamtausgabe }) =>
          parallelMitLimit(
            bestand.titel,
            2,
            async (kurztitel) => {
              try {
                const schluessel = kurztitelVergleichsform(kurztitel);
                const kennungen = new Set(
                  angebote
                    .filter((angebot) => kurztitelVergleichsform(angebot.kurztitel) === schluessel)
                    .map(({ abrufkennung }) => abrufkennung),
                );
                const [kennung] = kennungen;
                if (kennungen.size !== 1 || !kennung || /[/?#&=]/.test(kennung)) {
                  throw new Error('Keine eindeutige Abrufkennung im BW-Importindex.');
                }
                const verzoegerung = berechneVerzoegerungMs(++abrufe);
                if (verzoegerung) await warte(verzoegerung, undefined, { signal });
                const abrufbeginn = jetzt();
                const html = await gesamtausgabe(kennung);
                signal?.throwIfAborted();
                ergebnisse.set(
                  kurztitel,
                  await pruefeNationalesGesetz(
                    bestand,
                    kurztitel,
                    html,
                    abrufbeginn,
                    jetzt,
                    kontext,
                    (text) => parseGeladenesGesetz(text, kurztitel),
                  ),
                );
              } catch (fehler) {
                erfasseNationalenQuellenfehler(ergebnisse, kurztitel, fehler, signal);
              }
            },
            signal,
          ),
        signal,
      ),
    );
  }
  return schreibeNationalesStaging(auftrag, bestand, ergebnisse, jetzt(), signal);
}
