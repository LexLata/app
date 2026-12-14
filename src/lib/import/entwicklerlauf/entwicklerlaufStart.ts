// entwicklerlaufStart.ts
// Sondermodus: Dateiauftrag aus `npm run gesetze` ausführen, Terminalabschluss, strukturierte
// Abschlussantwort und genau ein Exit; nur die GesetzesXML-Erzeugung lädt den Referenzkontext.
import { NORMGEBER_EU } from '@/lib/domain/gesetz/normgeber';
import { rufeBefehl } from '@/lib/plattform/tauri-befehle/tauri-befehle.index';

import { erzeugeTauriQuelldateienUmgebung } from './quelldateienUmgebung';
import { erzeugeTauriEuQuelldateienUmgebung } from './euUmgebung';
import { erzeugeTauriGesetzesXMLUmgebung } from './gesetzesxmlUmgebung';
import { fuehreGesetzesXMLLaufAus } from './gesetzesxmlLauf';
import { fuehreQuelldateienLaufAus } from './quelldateienLauf';
import {
  formatiereLaufBericht,
  formatiereLaufZusammenfassung,
  erzeugeLaufAntwort,
  type LaufBericht,
} from './laufBericht';
import type { LaufMeldung } from './laufMeldung';
import { mitEntwicklerlaufReferenzen } from './entwicklerlaufReferenzen';
import {
  fuehrePraefixstrukturenAus,
  erzeugeTauriPraefixstrukturenUmgebung,
} from './praefixlauf/praefixlaufNachladen';
import type { EntwicklerlaufAuftrag } from '@/lib/plattform/entwicklerlaufAuftrag';

/** Die reine Beschaffung braucht keinen Referenzkontext. */
const erzeugeQuelldateienUmgebung = (normgeber: EntwicklerlaufAuftrag['normgeber']) =>
  normgeber === NORMGEBER_EU
    ? erzeugeTauriEuQuelldateienUmgebung()
    : erzeugeTauriQuelldateienUmgebung(normgeber);

export async function fuehreEntwicklerlaufAuftragAus(
  auftrag: EntwicklerlaufAuftrag,
): Promise<void> {
  let code = 0;
  const beginn = new Date().toISOString();
  const laufangaben = `Modus: ${auftrag.modus} / Normgeber: ${auftrag.normgeber}\nBeginn: ${beginn}\n`;
  let bericht: LaufBericht | undefined;
  let schwererFehler: unknown;
  let ausgaben: Promise<void> = Promise.resolve();
  const ausgabe = (zeile: string, art: 'detail' | 'ergebnis' | 'status' = 'detail') => {
    ausgaben = ausgaben
      .then(() => rufeBefehl('entwicklerlauf_ausgabe', { zeile, art }))
      .catch((fehler: unknown) => {
        code = 1;
        console.error('Entwicklerlauf-Ausgabe fehlgeschlagen:', fehler);
      });
    return ausgaben;
  };
  const melde = (meldung: LaufMeldung) => ausgabe(meldung.text, meldung.art);
  await melde({ art: 'status', text: 'Vorbereitung …' });
  try {
    if (auftrag.normgeber === NORMGEBER_EU && auftrag.modus === 'praefixstrukturen')
      throw new Error('EU hat keine Präfixstrukturen.');
    const normgeber = auftrag.normgeber;
    const abschluss = (stand: LaufBericht) =>
      ausgabe(`Entwicklerlauf abgeschlossen: ${formatiereLaufZusammenfassung(stand)}`, 'ergebnis');
    if (auftrag.modus === 'quelldateien') {
      const umgebung = erzeugeQuelldateienUmgebung(normgeber);
      umgebung.ausgabe = (zeile) => ausgabe(zeile);
      umgebung.melde = melde;
      bericht = await fuehreQuelldateienLaufAus(auftrag, umgebung, (stand) => {
        bericht = stand;
      });
      await abschluss(bericht);
    } else if (auftrag.modus === 'praefixstrukturen') {
      // Präfixbefunde lesen nur vorhandenes GesetzesXML; kein Referenzkontext.
      const umgebung = await erzeugeTauriPraefixstrukturenUmgebung();
      umgebung.ausgabe = (zeile) => ausgabe(zeile);
      umgebung.melde = melde;
      bericht = await fuehrePraefixstrukturenAus(auftrag, umgebung, (stand) => {
        bericht = stand;
      });
      await abschluss(bericht);
    } else
      await mitEntwicklerlaufReferenzen(
        async (kontext) => {
          const umgebung = erzeugeTauriGesetzesXMLUmgebung(kontext, normgeber);
          umgebung.ausgabe = (zeile) => ausgabe(zeile);
          umgebung.melde = melde;
          bericht = await fuehreGesetzesXMLLaufAus(auftrag, umgebung, (stand) => {
            bericht = stand;
          });
          await abschluss(bericht);
        },
        (meldung) => {
          void ausgabe(meldung.text, 'ergebnis');
        },
      );
  } catch (fehler) {
    code = 1;
    schwererFehler = fehler;
    await ausgabe(`Entwicklerlauf fehlgeschlagen: ${String(fehler)}`, 'ergebnis');
  }
  let fehlerbericht = formatiereLaufBericht(
    bericht ?? { gespeichert: 0, teilerfolge: [], fehlgeschlagen: [] },
  );
  fehlerbericht += `\n${laufangaben}`;
  if (schwererFehler !== undefined) fehlerbericht += `Schwerer Fehler: ${String(schwererFehler)}\n`;
  await melde({ art: 'status', text: 'Bericht schreiben …' });
  try {
    const pfad = await rufeBefehl('entwicklerlauf_bericht_schreiben', {
      zeitstempel: beginn.replace(/[:.]/g, '-'),
      inhalt: fehlerbericht,
    });
    await ausgabe(`Fehlerbericht: ${pfad}`, 'ergebnis');
  } catch (fehler) {
    code = 1;
    await ausgabe(`Fehlerbericht konnte nicht geschrieben werden: ${String(fehler)}`, 'ergebnis');
  }
  const ergebnis = bericht ?? { gespeichert: 0, teilerfolge: [], fehlgeschlagen: [] };
  if (ergebnis.teilerfolge.length || ergebnis.fehlgeschlagen.length) code = 1;
  try {
    await rufeBefehl('entwicklerlauf_antwort_schreiben', {
      inhalt: erzeugeLaufAntwort(auftrag, ergebnis, schwererFehler === undefined),
    });
  } catch (fehler) {
    code = 1;
    await ausgabe(
      `Abschlussantwort konnte nicht geschrieben werden: ${String(fehler)}`,
      'ergebnis',
    );
  }
  await melde({ art: 'status', text: code ? 'Abgebrochen.' : 'Beendet.' });
  try {
    await ausgaben;
  } catch (fehler) {
    code = 1;
    console.error('Entwicklerlauf-Ausgabe fehlgeschlagen:', fehler);
  } finally {
    await rufeBefehl('entwicklerlauf_beenden', { code });
  }
}
