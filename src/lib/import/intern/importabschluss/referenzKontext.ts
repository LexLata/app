// referenzKontext.ts
// Vorgangsgebundene Gesetzesbezeichnungen aus Importindizes und Verweisaliasen.
import type { Normgeber } from '@/lib/domain/gesetz/gesetzTypes';
import type { AktionsMeldungEmpfaenger } from '@/lib/domain/app/aktionsMeldung';
import { meldePersistenzBefund } from '@/lib/persistenz/kern/kern.index';
import { ermittleGesetzRefs, referenzquellenFuer } from './gesetzReferenzen';
import {
  bereiteGesetzesbezeichnungenVor,
  bereiteMitgelieferteGesetzesbezeichnungenVor,
  VERWEISALIASDATEI,
  type Gesetzesbezeichnungen,
} from '@/lib/domain/verweiserkennung/verweiserkennung.index';

const ALIASQUELLE = 'verweisaliase.xml';

export interface ReferenzKontext {
  meldeEinschraenkung(quelle: string, meldung: string): void;
  /** Vorbereitete Gesetzesbezeichnungen für das Verweistagging in Gesetzen des Normgebers.
   * Fremdgesetze kennt der Bestand nur, wenn der Normgeber Referenzquellen hat; sonst ist er leer.
   * Quellenfehler und Aliasbefunde zu maßgeblichen Quellen werden als Einschränkung gemeldet.
   */
  gesetzesbezeichnungenFuer(normgeber: Normgeber): Promise<Gesetzesbezeichnungen>;
  mitMeldungsempfaenger<T>(
    arbeit: (kontext: ReferenzKontext) => Promise<T>,
    empfangen: AktionsMeldungEmpfaenger,
  ): Promise<T>;
}

/** Bündelt eindeutige Referenzdiagnosen und meldet sie auch bei Arbeitsfehlern.
 * Die Arbeit muss alle gestarteten Worker abwarten. Kein dauerhafter Zustand.
 */
export async function mitReferenzKontext<T>(
  arbeit: (kontext: ReferenzKontext) => Promise<T>,
  meldungEmpfangen?: AktionsMeldungEmpfaenger,
  leseRessource?: (pfad: string) => Promise<string>,
): Promise<T> {
  let aliasbestand: Promise<{ xml?: string; fehler?: string }> | undefined;
  return imKontext(arbeit, meldungEmpfangen);

  async function imKontext<R>(
    arbeit: (kontext: ReferenzKontext) => Promise<R>,
    empfangen?: AktionsMeldungEmpfaenger,
  ): Promise<R> {
    const diagnosen = new Set<string>();
    const kontext: ReferenzKontext = {
      mitMeldungsempfaenger: imKontext,
      meldeEinschraenkung(quelle, meldung) {
        diagnosen.add(`${quelle}: ${meldung}`);
      },
      async gesetzesbezeichnungenFuer(normgeber) {
        const quellen: readonly Normgeber[] = referenzquellenFuer(normgeber);
        if (!quellen.length) return bereiteGesetzesbezeichnungenVor([]);
        const [ergebnis, aliase] = await Promise.all([
          ermittleGesetzRefs(normgeber, leseRessource),
          leseRessource ? (aliasbestand ??= leseAliasbestand(leseRessource)) : undefined,
        ]);
        for (const fehler of ergebnis.fehler) diagnosen.add(`${fehler.quelle}: ${fehler.meldung}`);
        if (aliase?.fehler) kontext.meldeEinschraenkung(ALIASQUELLE, aliase.fehler);
        // Aliasbefunde zu nicht maßgeblichen Quellen betreffen dieses Gesetz nicht.
        const meldeAliasbefund = (meldung: string, aliasnormgeber?: Normgeber) => {
          if (aliasnormgeber === undefined || quellen.includes(aliasnormgeber)) {
            kontext.meldeEinschraenkung(ALIASQUELLE, meldung);
          }
        };
        return aliase
          ? bereiteGesetzesbezeichnungenVor(ergebnis.referenzen, aliase.xml, meldeAliasbefund)
          : bereiteMitgelieferteGesetzesbezeichnungenVor(ergebnis.referenzen, meldeAliasbefund);
      },
    };
    try {
      return await arbeit(kontext);
    } finally {
      if (diagnosen.size > 0) {
        // Die Diagnose bestätigt weder einen abgeschlossenen Import noch eine Speicherung.
        meldePersistenzBefund(
          {
            typ: 'fehler',
            art: 'fehler',
            anlass: 'lesen',
            aenderungsstand: 'keine',
            grund: 'verweiserkennungEingeschraenkt',
            detail: [...diagnosen].join(' · '),
            text: `Die Erkennung von Gesetzesverweisen ist eingeschränkt. Für das Verweistagging stehen nur die verfügbaren Referenzen zur Verfügung; Gesetzeszuordnungen können unvollständig oder falsch sein. ${[...diagnosen].join(' · ')}`,
          },
          empfangen,
        );
      }
    }
  }
}

async function leseAliasbestand(
  leseRessource: (pfad: string) => Promise<string>,
): Promise<{ xml?: string; fehler?: string }> {
  try {
    return { xml: await leseRessource(VERWEISALIASDATEI) };
  } catch (fehler) {
    const grund = fehler instanceof Error ? fehler.message : String(fehler);
    return { fehler: `Der Verweisaliasbestand ist nicht lesbar: ${grund}` };
  }
}
