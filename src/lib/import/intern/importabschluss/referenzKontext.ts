// referenzKontext.ts
// Vorgangsgebundene Referenzgrundlage und Gesetzesbezeichnungen mit bestätigten eigenen Speicherungen und getrennten Diagnosen.
import type { GesetzesreferenzMitLangtitel } from '@/lib/import/intern/gesetzesxml-nachbereitung/gesetzesxml-nachbereitung.index';
import type { Gesetzesreferenz, Normgeber } from '@/lib/domain/gesetz/gesetzTypes';
import type { AktionsMeldungEmpfaenger } from '@/lib/domain/app/aktionsMeldung';
import { meldePersistenzBefund } from '@/lib/persistenz/kern/kern.index';
import {
  ermittleGesetzRefs,
  leseInstallierteGesetzRefs,
  referenzquellenFuer,
} from './gesetzReferenzen';
import { leseReferenzVerzeichnis } from '@/lib/import/intern/importindexbestand/importindexbestand.index';
import { gesetzesreferenzSchluessel } from '@/lib/domain/gesetz/gesetzesreferenz';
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
  merkeGespeichertesGesetz(gesetz: Gesetzesreferenz & { langtitel?: string }): void;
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
  referenzgrundlage:
    | 'appbestand-und-importindizes'
    | 'importindizes'
    | { leseRessource: (pfad: string) => Promise<string> } = 'appbestand-und-importindizes',
): Promise<T> {
  let grundlage: Promise<GesetzesreferenzMitLangtitel[]> | undefined;
  let aliasbestand: Promise<{ xml?: string; fehler?: string }> | undefined;
  const eigene = new Map<string, GesetzesreferenzMitLangtitel>();
  const leseInstallierte = async () => {
    // Entwicklerläufe verarbeiten ausschließlich Repositorydateien, auch bei fehlendem Appcache.
    grundlage ??=
      referenzgrundlage === 'appbestand-und-importindizes'
        ? leseInstallierteGesetzRefs()
        : Promise.resolve([]);
    const referenzen = new Map((await grundlage).map((g) => [gesetzesreferenzSchluessel(g), g]));
    for (const [key, gesetz] of eigene) referenzen.set(key, gesetz);
    return [...referenzen.values()];
  };
  return imKontext(arbeit, meldungEmpfangen);

  async function imKontext<R>(
    arbeit: (kontext: ReferenzKontext) => Promise<R>,
    empfangen?: AktionsMeldungEmpfaenger,
  ): Promise<R> {
    const diagnosen = new Set<string>();
    const kontext: ReferenzKontext = {
      merkeGespeichertesGesetz(gesetz) {
        eigene.set(gesetzesreferenzSchluessel(gesetz), {
          kurztitel: gesetz.kurztitel,
          normgeber: gesetz.normgeber,
          langtitel: gesetz.langtitel ?? gesetz.kurztitel,
        });
      },
      mitMeldungsempfaenger: imKontext,
      meldeEinschraenkung(quelle, meldung) {
        diagnosen.add(`${quelle}: ${meldung}`);
      },
      async gesetzesbezeichnungenFuer(normgeber) {
        const quellen: readonly Normgeber[] = referenzquellenFuer(normgeber);
        if (!quellen.length) return bereiteGesetzesbezeichnungenVor([]);
        const ressourcenleser =
          typeof referenzgrundlage === 'object' ? referenzgrundlage.leseRessource : undefined;
        const [ergebnis, aliase] = await Promise.all([
          ermittleGesetzRefs(
            normgeber,
            leseInstallierte,
            ressourcenleser
              ? (quelle) => leseReferenzVerzeichnis(quelle, ressourcenleser)
              : undefined,
          ),
          ressourcenleser ? (aliasbestand ??= leseAliasbestand(ressourcenleser)) : undefined,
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
