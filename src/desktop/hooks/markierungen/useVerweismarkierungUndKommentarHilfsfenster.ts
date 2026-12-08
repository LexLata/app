// Bereitet Markierungsanfragen vor und öffnet die passenden Hilfsfenster.
import type { GesetzLader } from '@/lib/gesetz-laden/gesetz-laden.index';
// Statt dynamisch: useMarkierungenDeaktiviert.ts wird bereits über App.tsx
// (Hook-Aufruf beim Root-Component) statisch/eager geladen – ein dynamischer
// Import hier brachte keinen Chunk-Splitting-Vorteil, nur die
// Vite-Warnung INEFFECTIVE_DYNAMIC_IMPORT.

import type { useAppTabs as Tabsteuerung } from '@/desktop/hooks/tabs/useAppTabs';
import type { EinklappZustand, Tab } from '@/lib/domain/app/appTypes';
import {
  gesetzesreferenzSchluessel,
  istGleichesGesetz,
} from '@/lib/domain/gesetz/gesetzesreferenz';
import type { Gesetzesreferenz } from '@/lib/domain/gesetz/gesetzTypes';
import type {
  KommentarKontext,
  VerweismarkierungKontext,
} from '@/lib/markierungen/hilfsfenster-aktionen/hilfsfenster-aktionen.index';
import type { MarkierungsEintrag } from '@/lib/markierungen/markierungsmodell.types';
import {
  erzeugeBannerMeldungsSammlung,
  zeigeMeldungenNachZustaendigkeit,
} from '@/lib/banner/banner.index';
import type { AktionsMeldungEmpfaenger } from '@/lib/domain/app/aktionsMeldung';

/** Lesebefunde beim Öffnen eines Hilfsfensters: Dateibefunde ins
 *  Dateibefund-Banner, die übrigen einer Öffnung zusammen als ein
 *  Vorgangsergebnis; spätere nach Ende der Folgeläufe gesammelt. */
async function mitOeffnungsmeldungen<T>(
  oeffnen: (meldungEmpfangen: AktionsMeldungEmpfaenger) => Promise<T>,
): Promise<T> {
  const sammlung = erzeugeBannerMeldungsSammlung();
  try {
    return await oeffnen(sammlung.meldungEmpfangen);
  } finally {
    zeigeMeldungenNachZustaendigkeit(sammlung.abschliessen());
  }
}
import type { RefObject } from 'react';
import { zeigeMarkierungenDeaktiviertBanner } from '@/hooks/einstellungen/useMarkierungenDeaktiviert';
import { ermittleAuswahl } from '@/lib/domain/textpfad/textpfad.index';
import {
  bereiteNeueMarkierungsAnfrageVor,
  bereiteKommentarBearbeitungVor,
  bereiteVerweisBearbeitungVor,
} from '@/hooks/markierungen/bearbeitungsanfrage/bearbeitungsanfrage.index';
import {
  oeffneKommentarFenster,
  oeffneVerweismarkierungFenster,
} from './useVerweismarkierungUndKommentarHilfsfenster.oeffnen';

interface VerweismarkierungUndKommentarFensterOptionen {
  ladeGesetz: GesetzLader;
  holeTabGesetz: ReturnType<typeof Tabsteuerung>['holeTabGesetz'];
  tabsRef: RefObject<Tab[]>;
  aktiverTabIdRef: RefObject<string | null>;
  /** Nur für handleVerweismarkierungAnfrage/handleKommentarAnfrage gebraucht:
   *  liefert das aktive Element (Norm ODER Überschrift), wenn ohne
   *  Textauswahl ausgelöst wird – analog zu aktivesElementErmitteln in
   *  useLesezeichenUndFavoriten.ts. */
  einklappZustandRef: RefObject<Record<string, EinklappZustand>>;
  /** Einstellung "Markierungen deaktivieren" (siehe useMarkierungenDeaktiviert.ts). */
  markierungenDeaktiviertRef: RefObject<boolean>;
}

export function useVerweismarkierungUndKommentarHilfsfenster({
  holeTabGesetz,
  ladeGesetz,
  tabsRef,
  aktiverTabIdRef,
  einklappZustandRef,
  markierungenDeaktiviertRef,
}: VerweismarkierungUndKommentarFensterOptionen) {
  async function oeffneNeueMarkierungsAnfrage(
    oeffnen: (
      anfrage: Omit<VerweismarkierungKontext, 'openerLabel' | 'bearbeiten'>,
    ) => Promise<void>,
  ) {
    const tab = aktiverTabIdRef.current
      ? tabsRef.current.find((kandidat) => kandidat.id === aktiverTabIdRef.current)
      : null;
    if (markierungenDeaktiviertRef.current) {
      if (holeTabGesetz(tab)) await zeigeMarkierungenDeaktiviertBanner();
      return;
    }
    const tabGesetz = holeTabGesetz(tab);
    if (!tab || !tabGesetz) return;

    let anfrage: Awaited<ReturnType<typeof bereiteNeueMarkierungsAnfrageVor>>;
    try {
      const schluessel = tab.id + '-' + gesetzesreferenzSchluessel(tabGesetz);
      const auswahl = ermittleAuswahl(window.getSelection());
      // Beim Desktop-Kurzbefehl bleibt der bisherige pauschale Einstieg erhalten,
      // auch wenn die Browserauswahl zu einem nicht mehr gerenderten Gesetz gehört.
      const keineNutzbareAuswahl =
        'fehler' in auswahl
          ? auswahl.fehler === 'leer'
          : !tabGesetz.elemente.some((element) => element.data.xmlId === auswahl.xmlId);
      const desktopAuswahl = keineNutzbareAuswahl ? undefined : auswahl;
      anfrage = await bereiteNeueMarkierungsAnfrageVor(tabGesetz, desktopAuswahl, {
        aktivesElementId: einklappZustandRef.current[schluessel]?.aktivesElementId,
      });
    } catch (fehler) {
      // Der geschützte Lader hat den Dateifehler bereits als Banner angezeigt.
      // Die Anfrage endet hier, damit Menü und Tastenkürzel keine abgelehnte
      // Promise zurücklassen und kein Fenster ohne Konkurrenzprüfung öffnet.
      console.error('Markierungen konnten vor dem Öffnen nicht geprüft werden:', fehler);
      return;
    }
    if (anfrage) await oeffnen(anfrage);
  }

  // Trigger für ⌘K / Menü „Verweismarkierung": öffnet ein EIGENES Fenster (siehe
  // VerweismarkierungKontext-Kommentar in markierungen.hilfsfensterKontext.ts), statt sofort zu speichern.
  // Die Auswahl wird – falls vorhanden – SOFORT erfasst, weil sie spätestens
  // beim Fokussieren des Hilfsfensters verloren geht (Browser-Selektion ist
  // fensterspezifisch). Liegt keine identifizierbare Textauswahl vor, wird
  // stattdessen das aktive Element des Tabs (Norm ODER Überschrift, siehe
  // aktivesElementErmitteln in useLesezeichenUndFavoriten.ts) als Ziel eines
  // ALLGEMEINEN Verweises herangezogen.
  async function handleVerweismarkierungAnfrage() {
    await oeffneNeueMarkierungsAnfrage(async (anfrage) => {
      await oeffneVerweismarkierungFenster({ openerLabel: '', ...anfrage }, false);
    });
  }

  // Trigger für "Verweis bearbeiten" (Rechtsklick auf den Zitat-Text
  // eines bestehenden 'verweismarkierung'-Eintrags im Gesetzes-View, siehe
  // markierungContext.ts: onMarkierungRechtsklick). Öffnet
  // dasselbe Hilfsfenster wie handleVerweismarkierungAnfrage, aber vorausgefüllt
  // mit den bisherigen Werten (kontext.bearbeiten, siehe markierungen.hilfsfensterKontext.ts) – die
  // eigentliche Auflösung/Speicherung übernimmt VerweismarkierungFenster.tsx wie
  // gehabt. `eintrag` stammt direkt aus MarkierungCtx.markierungenNachXmlId
  // (bereits geladene, ECHTE persistierte Markierung – getaggte Verweise aus
  // dem Quell-XML dürfen hier nicht ankommen, siehe Aufrufer-Filter).
  // Anders als der Konfliktweg (bearbeiteVerweismarkierung, ausKonfliktfenster)
  // übernimmt dieses Hauptfenster die bestätigte Änderung in die Historie.
  async function handleVerweismarkierungBearbeiten(
    gesetz: Gesetzesreferenz,
    eintrag: MarkierungsEintrag,
  ) {
    // Die Lesebefunde erscheinen erst nach der nativen Fenstereröffnung.
    await mitOeffnungsmeldungen(async (meldungEmpfangen) => {
      const anfrage = await bereiteVerweisBearbeitungVor(
        gesetz,
        ladeGesetz,
        eintrag,
        meldungEmpfangen,
      );
      if (anfrage) await oeffneVerweismarkierungFenster({ openerLabel: '', ...anfrage }, true);
    });
  }

  // Trigger für ⇧⌘K / Menü „Kommentar": öffnet ein EIGENES Fenster (analog zu
  // handleVerweismarkierungAnfrage) – strukturell schlanker, da kein Zitat-Parsing
  // und keine Ziel-Auflösung nötig sind (reiner Freitext-Kommentar).
  async function handleKommentarAnfrage() {
    await oeffneNeueMarkierungsAnfrage(async (anfrage) => {
      const kontext: KommentarKontext = { openerLabel: '', ...anfrage };
      await oeffneKommentarFenster(kontext, false);
    });
  }

  // Trigger für "Kommentar bearbeiten" (Klick auf das Infosymbol ⓘ eines
  // bestehenden 'kommentar'-Eintrags im Gesetzes-View, siehe
  // textBlatt.tsx / markierung/markierungsAnzeige.tsx:
  // onKommentarKlick). Öffnet SOFORT dasselbe Hilfsfenster wie
  // handleKommentarAnfrage, aber vorausgefüllt mit den bisherigen Werten –
  // anders als beim Verweismarkierung kein Zwischenschritt über ein Kontextmenü.
  async function handleKommentarBearbeiten(gesetz: Gesetzesreferenz, eintrag: MarkierungsEintrag) {
    const anfrage = await mitOeffnungsmeldungen((meldungEmpfangen) =>
      bereiteKommentarBearbeitungVor(gesetz, ladeGesetz, eintrag, meldungEmpfangen, () => {
        const tab = tabsRef.current.find((t) => t.id === aktiverTabIdRef.current);
        return tab?.gesetzesreferenz && istGleichesGesetz(tab.gesetzesreferenz, gesetz)
          ? holeTabGesetz(tab)
          : undefined;
      }),
    );
    if (anfrage) await oeffneKommentarFenster({ openerLabel: '', ...anfrage }, true);
  }

  return {
    handleVerweismarkierungAnfrage,
    handleVerweismarkierungBearbeiten,
    handleKommentarAnfrage,
    handleKommentarBearbeiten,
  };
}
