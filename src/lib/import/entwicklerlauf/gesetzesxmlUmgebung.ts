// gesetzesxmlUmgebung.ts
// Tauri-Anbindung der lokalen GesetzesXML-Erzeugung eines Dateiauftrags: liest nur die im Auftrag
// zugeordneten Eingaben und schreibt nur GesetzesXML; nichts wird gelöscht, Herkunft bleibt unverändert.
// Die physischen Dateinamen ordnet der native Teil anhand des Auftrags zu.
import { NORMGEBER_DE_BUND, NORMGEBER_EU } from '@/lib/domain/gesetz/normgeber';
import type { ImportindexKategorie } from '@/lib/domain/gesetz/normgeber';
import { rufeBefehl } from '@/lib/plattform/tauri-befehle/tauri-befehle.index';
import { importiereBundXML } from '@/lib/import/intern/bund/bund.index';
import { parseGeladenesGesetz } from '@/lib/import/intern/bw/bw.index';
import type { ReferenzKontext } from '@/lib/import/intern/importabschluss/importabschluss.index';
import { taggeGesetzesXMLMitKontext } from '@/lib/import/intern/gesetzesxml-nachbereitung/gesetzesxml-nachbereitung.index';
import { parseGesetzesXML } from '@/lib/darstellung/darstellung.index';
import { erzeugeGesetzesXML } from './beschaffung';
import { erzeugeEuGesetzesXMLAusBestand } from './euGesetzesxml';
import type { GesetzesXMLUmgebung } from './gesetzesxmlLauf';

const schreibeGesetzesXML = (kurztitel: string, inhalt: string) =>
  rufeBefehl('entwicklerlauf_arbeitsdatei_schreiben', { art: 'gesetzesxml', kurztitel, inhalt });

export function erzeugeTauriGesetzesXMLUmgebung(
  kontext: ReferenzKontext,
  normgeber: ImportindexKategorie,
): GesetzesXMLUmgebung {
  const nachbereiten = (xml: string, e: { kurztitel: string }) =>
    taggeGesetzesXMLMitKontext(xml, e.kurztitel, normgeber, kontext);
  return {
    async erzeuge(eintrag) {
      if (normgeber === NORMGEBER_EU)
        return erzeugeEuGesetzesXMLAusBestand(eintrag, {
          leseHerkunft: (kurztitel) =>
            rufeBefehl('entwicklerlauf_arbeitsdatei_lesen', { art: 'herkunft', kurztitel }),
          async leseArchiv(art, kurztitel) {
            const bytes = await rufeBefehl('entwicklerlauf_archiv_lesen', { art, kurztitel });
            return bytes === null ? null : new Uint8Array(bytes);
          },
          nachbereiten,
          pruefeXML: (xml) => parseGesetzesXML(xml) !== null,
          schreibeGesetzesXML,
          jetzt: () => new Date(),
        });
      const quelle = await rufeBefehl('entwicklerlauf_arbeitsdatei_lesen', {
        art: 'quelle',
        kurztitel: eintrag.kurztitel,
      });
      if (quelle === null) return { fehler: 'Quelldatei fehlt beim Lesen.' };
      const ergebnis = await erzeugeGesetzesXML(quelle, eintrag, {
        konvertieren: (text, e) =>
          normgeber === NORMGEBER_DE_BUND
            ? importiereBundXML(text, 'Gesetze im Internet', e.kurztitel)
            : parseGeladenesGesetz(text, e.kurztitel),
        nachbereiten,
        parsen: parseGesetzesXML,
        schreibeGesetzesXML,
      });
      return ergebnis.fehler !== undefined ? { fehler: ergebnis.fehler } : {};
    },
    ausgabe: (zeile) => rufeBefehl('entwicklerlauf_ausgabe', { zeile }),
  };
}
