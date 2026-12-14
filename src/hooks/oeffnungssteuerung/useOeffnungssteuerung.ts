// Gemeinsamer Öffnungsauftrag mit Bestandsprüfung, Import, Zielauflösung und Abschluss.
import type { Gesetzesreferenz } from '@/lib/domain/gesetz/gesetzTypes';
import { useCallback, useEffect, useRef } from 'react';
import {
  bannerAktualisieren,
  bannerSchliessen,
  erzeugeBannerMeldungsSammlung,
  leseBannerStand,
  zeigeAktionsMeldungsBanner,
  zeigeBanner,
} from '@/lib/banner/banner.index';
import type { Navigationsziel } from '@/lib/domain/app/appTypes';
import { TIEFENLINK_ZIEL_HINWEIS } from '@/lib/domain/app/tiefenLink';
import {
  gesetzesreferenzSchluessel,
  istGleichesGesetz,
} from '@/lib/domain/gesetz/gesetzesreferenz';
import type { GesetzDarstellung } from '@/lib/domain/gesetz/gesetzTypes';
import type { AktionsMeldungEmpfaenger } from '@/lib/domain/app/aktionsMeldung';
import { meldePersistenzBefund } from '@/lib/persistenz/kern/kern.index';
import { importiereGesetzesreferenz } from '@/lib/import/gesetzesimport/gesetzesimport.index';
import { loeseNormzielNachImportAuf } from '@/lib/gesetz-laden/gesetz-laden.index';
import type { GesetzLader } from '@/lib/gesetz-laden/gesetz-laden.index';
import type { Suchanfrage } from '@/lib/domain/app/oeffnen/oeffnen.index';
import { importFehlertext, oeffnungsziel } from './oeffnungsziel';

type Oeffnungsfehler = 'nicht-lesbar' | 'fehlt' | 'normziel' | 'abgebrochen';
export type AbschlussMelden = (erfolg: boolean, grund?: Oeffnungsfehler) => void;

type Zielwechsel = (gesetz: GesetzDarstellung, xmlId: string | null | undefined) => boolean;

/** Fehler einer Öffnung; keineVerbindung erlaubt einen zusätzlichen Verbindungshinweis. */
export interface Oeffnungsfehleranzeige {
  text: string;
  wiederholbar: boolean;
  keineVerbindung: boolean;
  /** Der Gesetzesbestand war nicht verlässlich lesbar; nach erfolgreichem Nachladen
   * kann dieselbe Öffnung gelingen. */
  bestandUnlesbar?: true;
}

/** Rückmeldungen an eine Ansicht, die den Import einer Öffnung selbst anzeigt
 * (z. B. in der Trefferzeile des Öffnens). */
export interface Importanzeige {
  /** Kein Fortschrittsbanner; die Ansicht zeigt den Fortschritt selbst. */
  ohneFortschrittsbanner?: true;
  importBeginnt?: () => void;
  /** Der Import wartet auf ein anderswo gerade gespeichertes Gesetz. */
  beiWartenAufSperre?: () => void;
  /** Die Ansicht zeigt Fehler selbst statt als Banner; eine Wiederholung startet sie neu. */
  fehlerZeigen?: (fehler: Oeffnungsfehleranzeige) => void;
}

/** Öffnung eines Importangebots aus dem Öffnen: ursprüngliche Anfrage, gegebenenfalls
 * der Titel, über den der Treffer gefunden wurde, und die Abrufkennung des Angebots.
 * Befunde des Imports erscheinen als Banner „Importiert“, auch wenn die Öffnung
 * inzwischen abgelöst ist. */
export interface Suchauftrag {
  anfrage: Suchanfrage;
  gefundenUeber?: string;
  abrufkennung: string;
}

/** Öffnung eines Importangebots, deren Import die Ansicht selbst anzeigt. */
export type Suchimport = Importanzeige & {
  suche: Suchauftrag;
  /** Prüft unmittelbar vor der Anzeige, ob die Öffnung noch gewünscht ist (z. B. ob ein
   * Öffnen-Link noch der aktuelle Auftrag ist). Ohne Freigabe endet sie als abgebrochen. */
  vorAnzeige?: () => Promise<boolean>;
};

interface Auftrag extends Importanzeige {
  ziel: Navigationsziel;
  suche?: Suchauftrag;
  vorAnzeige?: Suchimport['vorAnzeige'];
  /** Gleichartige Mehrfachauswahl im selben Kontext teilt den laufenden Versuch. */
  schluessel?: string;
  /** Kennung des aufrufenden Tabs oder Overlays für gezielte Entwertung. */
  besitzer?: string | number;
  /** Unabhängiger Desktop-Startlauf. */
  startwiederherstellung?: true;
  beiGesetzesloeschung?: (referenzen: readonly Gesetzesreferenz[]) => void;
  melden?: AbschlussMelden;
  /** Flüchtiger Kontext einer expliziten Zielwahl. Gilt bis zum bestätigten Wechsel. */
  kontextGueltig?: () => boolean;
  /** Prüft die fachliche Identität des exakten Ziels im geladenen Gesetz.
   * null lehnt den Auftrag ohne Ersatzstelle ab. */
  pruefeZiel?: (gesetz: GesetzDarstellung) => Promise<string | null>;
  /** Kann eine Bestätigung abwarten. Nur die Ausführung des eigenen Zielwechsels bestätigt den Auftrag. */
  anzeigen: (
    wechsleZiel: (wechsel: Zielwechsel) => boolean,
    absicht: AbortSignal,
  ) => void | Promise<unknown>;
  wiederholen?: () => void;
  /** Prüft vor dem erneuten Laden, ob der Besitzer den Versuch noch annimmt. */
  wiederholungBeginnen?: () => boolean;
}

/** Je Referenz höchstens ein laufender Quellenimport, den neuere Aufträge mitnutzen. */
interface GeteilterImport {
  lauf: ReturnType<typeof importiereGesetzesreferenz>;
  wartetAufSperre: boolean;
  sperrbeobachter: Set<() => void>;
  /** Ein gewähltes Importangebot nutzt den Import; seine Befunde erscheinen als „Importiert“. */
  fuerOeffnen: boolean;
}

interface Versuch {
  auftrag: Auftrag;
  banner?: string;
  abbruch: () => void;
  fertig: Promise<void>;
  abgeschlossen: boolean;
}

type Ergebnis = { gesetz: GesetzDarstellung } | Oeffnungsfehleranzeige;

const fehler = (text: string, wiederholbar = true, keineVerbindung = false) => ({
  text,
  wiederholbar,
  keineVerbindung,
});
const NICHT_LESBAR: Oeffnungsfehleranzeige = {
  ...fehler('Das Gesetz konnte nicht verlässlich geladen werden.'),
  bestandUnlesbar: true,
};

const bannerIstOffen = (id: string) => leseBannerStand().some((banner) => banner.id === id);

export function zeigeNormzielHinweis(tiefenlink?: true, text?: string) {
  const id = zeigeBanner({
    art: 'bedienhinweis',
    text: text ?? (tiefenlink ? TIEFENLINK_ZIEL_HINWEIS : 'Norm nicht gefunden.'),
    typ: 'warnung',
  });
  bannerAktualisieren(id, { laedt: false });
}

/** Je Hauptfenster ein Besitzer. Neuere Aufträge ersetzen ältere und deren
 * Wiederholung. Der getrennte Desktop-Startlauf bleibt unabhängig. Laufende
 * Quellenimporte derselben Referenz werden geteilt und dürfen nach Abbruch
 * den Bestand weiter ergänzen. */
export function useOeffnungssteuerung(
  ladeGesetz: GesetzLader | undefined,
  ladefortschritt = false,
  /** Vor jedem Quellenimport abzuwartende Vorbereitung (z. B. Importindexabgleich);
   * ihr Ergebnis oder Fehler hindert den Import nicht. */
  importVorbereitung?: () => Promise<unknown>,
) {
  const laufend = useRef<Versuch | null>(null);
  const startlauf = useRef<Versuch | null>(null);
  const fehlerbanner = useRef<Versuch | null>(null);
  const importe = useRef(new Map<string, GeteilterImport>());
  /** Zählt ausdrückliche Zielwahlen: neue Aufträge und Entwertungen ohne Besitzerfilter. */
  const zielwahlen = useRef(0);

  useEffect(() => {
    const laeufe = [laufend, startlauf, fehlerbanner];
    return () => {
      for (const lauf of laeufe) {
        lauf.current?.abbruch();
        lauf.current = null;
      }
    };
  }, []);

  const entwerte = useCallback((passt?: (besitzer: Auftrag['besitzer']) => boolean) => {
    if (!passt) zielwahlen.current++;
    for (const versuch of [laufend.current, fehlerbanner.current])
      if (versuch && (!passt || passt(versuch.auftrag.besitzer))) versuch.abbruch();
  }, []);
  /** Stand der ausdrücklichen Zielwahlen. Eine Öffnungsabsicht, die noch kein Ziel
   * übergeben hat (Linksuche, vorgemerkte Wiederholung), gilt nur bei unverändertem Stand. */
  const zielwahlStand = useCallback(() => zielwahlen.current, []);

  const entwerteGesetz = useCallback((referenzen: readonly Gesetzesreferenz[]) => {
    for (const versuch of new Set([laufend.current, startlauf.current, fehlerbanner.current])) {
      if (!versuch) continue;
      versuch.auftrag.beiGesetzesloeschung?.(referenzen);
      if (
        referenzen.some(
          (referenz) =>
            istGleichesGesetz(referenz, versuch.auftrag.ziel.gesetzesreferenz) ||
            (versuch.auftrag.ziel.ausgangsVerlaufEintrag &&
              istGleichesGesetz(
                referenz,
                versuch.auftrag.ziel.ausgangsVerlaufEintrag.gesetzesreferenz,
              )),
        )
      )
        versuch.abbruch();
    }
  }, []);

  function geteilterImport(auftrag: Auftrag): GeteilterImport {
    const referenz = auftrag.ziel.gesetzesreferenz;
    const schluessel = gesetzesreferenzSchluessel(referenz);
    const vorhanden = importe.current.get(schluessel);
    if (vorhanden) {
      if (auftrag.suche) vorhanden.fuerOeffnen = true;
      return vorhanden;
    }
    const sperrbeobachter = new Set<() => void>();
    const beiWartenAufSperre = () => {
      eintrag.wartetAufSperre = true;
      for (const beobachten of sperrbeobachter) beobachten();
    };
    // Befunde eines Imports, den ein gewähltes Importangebot nutzt, gehören zum Import,
    // nicht zur Öffnung: Sie erscheinen gesammelt als „Importiert“, auch nach Schließen
    // oder Ablösung der Öffnung. Bis zu dieser Wahl gelten die üblichen Banner.
    const befunde = erzeugeBannerMeldungsSammlung();
    const meldungEmpfangen: AktionsMeldungEmpfaenger = (meldung) => {
      if (eintrag.fuerOeffnen) befunde.meldungEmpfangen(meldung);
      else meldePersistenzBefund(meldung);
    };
    const importieren = () =>
      importiereGesetzesreferenz(referenz, undefined, meldungEmpfangen, {
        abrufkennung: auftrag.suche?.abrufkennung,
        beiWartenAufSperre,
      });
    const lauf = importVorbereitung
      ? importVorbereitung().then(importieren, importieren)
      : importieren();
    const eintrag: GeteilterImport = {
      lauf,
      wartetAufSperre: false,
      sperrbeobachter,
      fuerOeffnen: !!auftrag.suche,
    };
    importe.current.set(schluessel, eintrag);
    const aufraeumen = () => importe.current.delete(schluessel);
    void lauf.then(aufraeumen, aufraeumen);
    void lauf
      .then((ergebnis) => {
        const meldungen = befunde.abschliessen();
        if (!meldungen.length) return;
        const neu = ergebnis.art === 'erfolg' && !ergebnis.unveraendert;
        zeigeAktionsMeldungsBanner(meldungen, {
          namen: neu ? [ergebnis.gesetz.kurztitel] : [],
          ueberschrift: () => 'Importiert',
        });
      })
      .catch(() => befunde.abschliessen());
    return eintrag;
  }

  /** Meldet das Warten auf die Sperre, solange der Versuch aktuell ist. */
  function beobachteSperre(eintrag: GeteilterImport, auftrag: Auftrag, aktuell: () => boolean) {
    const melden = auftrag.beiWartenAufSperre;
    if (!melden) return () => {};
    const beobachten = () => {
      if (aktuell()) melden();
    };
    if (eintrag.wartetAufSperre) beobachten();
    eintrag.sperrbeobachter.add(beobachten);
    return () => eintrag.sperrbeobachter.delete(beobachten);
  }

  function starteVersuch(auftrag: Auftrag, abbruchgriff: { aktuell?: () => void } = {}) {
    const lauf = auftrag.startwiederherstellung ? startlauf : laufend;
    const alt = lauf.current;
    if (auftrag.schluessel !== undefined && alt?.auftrag.schluessel === auftrag.schluessel)
      return { fertig: alt.fertig, abbrechen: () => {} };
    if (auftrag.startwiederherstellung) alt?.abbruch();
    else entwerte();

    let fertigMelden = () => {};
    const fertig = new Promise<void>((resolve) => {
      fertigMelden = resolve;
    });
    const versuch: Versuch = { auftrag, fertig, abbruch, abgeschlossen: false };
    const absicht = new AbortController();
    lauf.current = versuch;
    abbruchgriff.aktuell = abbruch;
    const aktuell = () => lauf.current === versuch;
    const schliesseBanner = () => {
      if (versuch.banner) bannerSchliessen(versuch.banner);
      versuch.banner = undefined;
    };
    const abschliessen: AbschlussMelden = (erfolg, grund) => {
      if (versuch.abgeschlossen) return;
      versuch.abgeschlossen = true;
      if (aktuell()) lauf.current = null;
      fertigMelden();
      auftrag.melden?.(erfolg, grund);
    };
    function abbruch() {
      absicht.abort();
      if (fehlerbanner.current === versuch) fehlerbanner.current = null;
      schliesseBanner();
      abschliessen(false, 'abgebrochen');
    }

    async function laden(): Promise<Ergebnis | undefined> {
      const { ziel } = auftrag;
      if (!ladeGesetz) return NICHT_LESBAR;
      const vorhanden = await ladeGesetz(ziel.gesetzesreferenz);
      if (!aktuell()) return;
      if (vorhanden.status === 'geladen') return { gesetz: vorhanden.gesetz };
      if (vorhanden.status === 'nicht-lesbar') return NICHT_LESBAR;
      if (ziel.nurInstalliert) return fehler('Gesetz nicht mehr vorhanden.', false);

      fortschritt(`${ziel.gesetzesreferenz.kurztitel} wird importiert …`);
      auftrag.importBeginnt?.();
      const geteilt = geteilterImport(auftrag);
      const sperreAbmelden = beobachteSperre(geteilt, auftrag, aktuell);
      const importiert = await geteilt.lauf.finally(sperreAbmelden);
      // Eine abgelöste Öffnung meldet keinen Fehler; der Import läuft zu Ende.
      if (!aktuell()) return;
      if (
        importiert.bestandspruefung.status === 'nicht-lesbar' ||
        importiert.ladeabschluss.status === 'nicht-lesbar'
      )
        return NICHT_LESBAR;
      if (importiert.art === 'fehler') {
        const { grund, meldung } = importiert.fehler;
        // Die Anzeige bleibt allgemein; nur Importe aus dem Öffnen nennen bei fehlender
        // Verbindung die Quelle. Die genaue Ursache geht ins Protokoll – als Text, weil
        // Android-logcat Objekte nur als [object Object] zeigt.
        if (grund !== 'nichtVerfuegbar')
          console.error(
            `Import von „${ziel.gesetzesreferenz.kurztitel}“ fehlgeschlagen (${grund}): ${meldung}`,
          );
        return fehler(
          importFehlertext(ziel, grund, auftrag.suche ? meldung : undefined),
          grund !== 'nichtVerfuegbar',
          grund === 'keineVerbindung',
        );
      }
      // Der Import hat den Bestand bestätigt; das Änderungsereignis kann noch ausstehen.
      const geladen = await ladeGesetz(ziel.gesetzesreferenz, undefined, {
        bestaetigteAenderung: true,
      });
      if (geladen.status === 'nicht-lesbar') return NICHT_LESBAR;
      if (
        geladen.status === 'geladen' &&
        istGleichesGesetz(importiert.gesetz, ziel.gesetzesreferenz)
      )
        return { gesetz: geladen.gesetz };
      return fehler('Das angeforderte Gesetz konnte nicht geladen werden.');
    }

    function fortschritt(text: string) {
      if (auftrag.ohneFortschrittsbanner || (versuch.banner && !bannerIstOffen(versuch.banner)))
        return;
      versuch.banner ??= zeigeBanner({ art: 'vorgangsfortschritt', text });
      bannerAktualisieren(versuch.banner, { text, laedt: true });
    }

    function fehlerAnzeigen(anzeige: Oeffnungsfehleranzeige) {
      const { text, wiederholbar } = anzeige;
      if (auftrag.fehlerZeigen) {
        schliesseBanner();
        auftrag.fehlerZeigen(anzeige);
        abschliessen(false, wiederholbar ? 'nicht-lesbar' : 'fehlt');
        return;
      }
      const bannerId =
        versuch.banner && bannerIstOffen(versuch.banner)
          ? versuch.banner
          : zeigeBanner({ art: 'vorgangsfortschritt', text, typ: 'warnung' });
      versuch.banner = bannerId;
      if (wiederholbar) {
        fehlerbanner.current?.abbruch();
        fehlerbanner.current = versuch;
      }
      bannerAktualisieren(bannerId, {
        text,
        typ: 'warnung',
        laedt: false,
        aktion: wiederholbar
          ? {
              label: 'Erneut versuchen',
              onClick: () => {
                if (
                  fehlerbanner.current !== versuch ||
                  !bannerIstOffen(bannerId) ||
                  auftrag.wiederholungBeginnen?.() === false
                )
                  return;
                abbruch();
                if (auftrag.wiederholen) auftrag.wiederholen();
                else starteVersuch(auftrag, abbruchgriff);
              },
            }
          : null,
      });
      abschliessen(false, wiederholbar ? 'nicht-lesbar' : 'fehlt');
    }

    async function anzeigenOderNormzielMelden(
      gesetz: GesetzDarstellung,
      xmlId: string | null | undefined,
      meldungen: string[],
    ) {
      const { ziel } = auftrag;
      if (xmlId === null && (ziel.exaktesNormziel || auftrag.pruefeZiel)) {
        abschliessen(false, 'normziel');
        zeigeNormzielHinweis(ziel.tiefenlink, meldungen[0]);
        return;
      }
      await auftrag.anzeigen((wechsel) => {
        if (!aktuell() || auftrag.kontextGueltig?.() === false || !wechsel(gesetz, xmlId))
          return false;
        abschliessen(xmlId !== null, xmlId === null ? 'normziel' : undefined);
        if (meldungen.length) for (const text of meldungen) zeigeNormzielHinweis(undefined, text);
        else if (xmlId === null) zeigeNormzielHinweis(ziel.tiefenlink);
        return true;
      }, absicht.signal);
      if (aktuell()) abschliessen(false, 'abgebrochen');
    }

    function istGueltig() {
      if (!aktuell()) return false;
      if (auftrag.kontextGueltig?.() !== false) return true;
      abbruch();
      return false;
    }

    async function bestimmeZiel(gesetz: GesetzDarstellung, meldungen: string[]) {
      const { suche, ziel, pruefeZiel } = auftrag;
      if (pruefeZiel) return pruefeZiel(gesetz);
      const suchXmlId = suche
        ? await loeseNormzielNachImportAuf(gesetz, suche.anfrage, suche.gefundenUeber, (meldung) =>
            meldungen.push(meldung.text),
          )
        : undefined;
      return meldungen.length && !suchXmlId
        ? null
        : oeffnungsziel(gesetz, suchXmlId ? { ...ziel, xmlId: suchXmlId } : ziel);
    }

    async function ausfuehren() {
      const timer =
        ladefortschritt && !auftrag.ohneFortschrittsbanner
          ? setTimeout(() => {
              if (aktuell() && !versuch.banner)
                fortschritt(`${auftrag.ziel.gesetzesreferenz.kurztitel} wird geladen …`);
            }, 150)
          : undefined;
      try {
        const ergebnis = await laden();
        if (!istGueltig() || !ergebnis) return;
        if ('text' in ergebnis) return fehlerAnzeigen(ergebnis);
        const { gesetz } = ergebnis;
        const meldungen: string[] = [];
        const xmlId = await bestimmeZiel(gesetz, meldungen);
        if (!istGueltig()) return;
        clearTimeout(timer);
        schliesseBanner();
        if (auftrag.vorAnzeige && !(await auftrag.vorAnzeige())) {
          if (aktuell()) abschliessen(false, 'abgebrochen');
          return;
        }
        if (!istGueltig()) return;
        await anzeigenOderNormzielMelden(gesetz, xmlId, meldungen);
      } catch (ursache) {
        console.error('Gesetz konnte nicht geöffnet werden:', ursache);
        if (istGueltig())
          fehlerAnzeigen(fehler('Das Gesetz konnte nicht geladen oder importiert werden.'));
      } finally {
        clearTimeout(timer);
      }
    }

    void ausfuehren();
    return { fertig, abbrechen: () => abbruchgriff.aktuell?.() };
  }

  return {
    starten: (auftrag: Auftrag) => starteVersuch(auftrag),
    entwerte,
    entwerteGesetz,
    zielwahlStand,
  };
}
