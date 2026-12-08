// useGesetzOeffnen.ts
// Einziger Weg für sofortige Gesetzesöffnungen (Verweisklick, Öffnen-Overlay,
// Lesezeichen, interne Navigation, Verlaufsnavigation, ⇧⌘T): erst das Gesetz
// laden bzw. importieren, dann gesetzOeffnen im gewählten Modus, Sprung zum
// Ziel, Verlaufseintrag und Rückmeldung. Bis zum Erfolg bleibt jeder Tab
// unverändert; ein Fehler zeigt ein Banner, beim Importangebot aus dem Öffnen
// stattdessen die Trefferzeile.
//
// Je Fenster läuft höchstens eine Öffnung; eine neuere Öffnung gewinnt (E3). Eine
// abgelöste Öffnung lässt ihren Import zu Ende laufen, zeigt ihn aber nicht an.
// Ausgenommen ist die Tabwiederherstellung beim Fensterstart (eigener Lauf).
import { hoereGlobal } from '@/lib/plattform/fensterkommunikation/fensterkommunikation.index';
import type { useAppTabs } from './useAppTabs';
import {
  normziel,
  useOeffnungssteuerung,
  verweisOeffnungsziel,
  zeigeNormzielHinweis,
  type AbschlussMelden,
  type Suchimport,
} from '@/hooks/oeffnungssteuerung/oeffnungssteuerung.index';
import type { VerweisKlickziel } from '@/lib/darstellung/darstellung.index';
import { useEffect, type RefObject } from 'react';
import type {
  Tab,
  ElementOeffnenParams,
  OeffnenModus,
  Navigationsziel,
  TabVerlauf,
} from '@/lib/domain/app/appTypes';
import { verlaufNachGesetzesloeschung } from '@/lib/domain/app/tabVerlauf';
import { istGleichesGesetz } from '@/lib/domain/gesetz/gesetzesreferenz';
import type { GesetzDarstellung, Gesetzesreferenz } from '@/lib/domain/gesetz/gesetzTypes';
import { geschlossenenTabPoppen } from '@/desktop/lib/persistenz/fenster/fenster.index';

type Tabsteuerung = ReturnType<typeof useAppTabs>;

/** Angaben einer sofortigen Öffnung, wie sie auch „Erneut versuchen“ erneut startet. */
interface Oeffnungsangabe {
  ziel: Navigationsziel;
  modus?: OeffnenModus;
  /** Ausdrücklicher Ausgangstab; sonst der beim Start aktive Tab. */
  ausgangsTabId?: string;
  melden?: AbschlussMelden;
  wiederholungBeginnen?: () => boolean;
  /** Nach erfolgreichem Öffnen, z. B. Verlauf eines wiedergeöffneten Tabs setzen. */
  nachOeffnen?: (tabId: string) => void;
  beiGesetzesloeschung?: (referenzen: readonly Gesetzesreferenz[]) => void;
  /** Tabwiederherstellung beim Fensterstart: weder abgelöst noch ablösend (kein E3). */
  ausserhalbE3?: true;
  /** Importangebot aus dem Öffnen; die Ansicht zeigt Import und Fehler selbst. */
  suchimport?: Suchimport;
}

interface Oeffnung extends Oeffnungsangabe {
  aktivBeiStart: string | null;
  /** Ausgangstab war beim Start ohne Gesetz. */
  ausgangLeerBeiStart: boolean;
}

interface UseGesetzOeffnenParams {
  ladeGesetz: Tabsteuerung['ladeGesetz'];
  gesetzOeffnen: Tabsteuerung['gesetzOeffnen'];
  holeTabGesetz: Tabsteuerung['holeTabGesetz'];
  erstelleLeerenTab: Tabsteuerung['erstelleLeerenTab'];
  /** Gerenderter Tabstand; Änderungen schließen gegenstandslose Fehlerbanner. */
  tabs: Tab[];
  tabsRef: RefObject<Tab[]>;
  aktiverTabIdRef: RefObject<string | null>;
  sprung: Tabsteuerung['sprung'];
  verlaufHinzufuegen: Tabsteuerung['verlaufHinzufuegen'];
  verlaufSetzen: (tabId: string, verlauf: TabVerlauf) => void;
}

/** Modi, die an den Ausgangstab gebunden sind („selber Tab“). */
function bindetAusgangstab(modus: OeffnenModus | undefined): boolean {
  return modus === 'aktiver-tab' || modus === 'immer-aktiver-tab';
}

export function useGesetzOeffnen({
  ladeGesetz,
  gesetzOeffnen,
  holeTabGesetz,
  erstelleLeerenTab,
  tabs,
  tabsRef,
  aktiverTabIdRef,
  sprung,
  verlaufHinzufuegen,
  verlaufSetzen,
}: UseGesetzOeffnenParams) {
  const steuerung = useOeffnungssteuerung(ladeGesetz);
  const { entwerte, entwerteGesetz } = steuerung;

  useEffect(() => {
    const anmeldung = hoereGlobal('gesetze-geloescht', ({ payload }) => entwerteGesetz(payload));
    void anmeldung.bereit.catch((fehler: unknown) =>
      console.error('Löschereignisse konnten nicht angemeldet werden:', fehler),
    );
    return () => anmeldung.abmelden();
  }, [entwerteGesetz]);

  useEffect(() => {
    entwerte((tabId) => typeof tabId === 'string' && !tabs.some((tab) => tab.id === tabId));
  }, [entwerte, tabs]);

  const tabVorhanden = (tabId: string | null | undefined) =>
    !!tabId && tabsRef.current.some((tab) => tab.id === tabId);
  const tabLeer = (tabId: string | null | undefined) =>
    !!tabId && tabsRef.current.some((tab) => tab.id === tabId && !tab.gesetzesreferenz);

  function oeffnungStarten(angabe: Oeffnungsangabe): () => void {
    const ausgangsTabId = angabe.ausgangsTabId ?? aktiverTabIdRef.current ?? undefined;
    if (angabe.ausgangsTabId && bindetAusgangstab(angabe.modus) && !tabVorhanden(ausgangsTabId)) {
      if (!angabe.ausserhalbE3) entwerte();
      angabe.melden?.(false, 'abgebrochen');
      return () => {};
    }
    const oeffnung: Oeffnung = {
      ...angabe,
      ausgangsTabId,
      aktivBeiStart: aktiverTabIdRef.current,
      ausgangLeerBeiStart: tabLeer(ausgangsTabId),
    };
    let abbrechen = steuerung.starten({
      ...angabe.suchimport,
      ziel: angabe.ziel,
      besitzer: bindetAusgangstab(angabe.modus) ? ausgangsTabId : undefined,
      schluessel:
        !angabe.melden && !angabe.nachOeffnen && !angabe.suchimport
          ? JSON.stringify([angabe.modus, angabe.ausgangsTabId, angabe.ziel])
          : undefined,
      startwiederherstellung: angabe.ausserhalbE3,
      melden: angabe.melden,
      beiGesetzesloeschung: angabe.beiGesetzesloeschung,
      wiederholungBeginnen: angabe.wiederholungBeginnen,
      anzeigen: (wechsleZiel) => {
        wechsleZiel((gesetz, xmlId) => anzeigen(oeffnung, gesetz, xmlId));
      },
      wiederholen: () => {
        abbrechen = oeffnungStarten({
          ...angabe,
          ausgangsTabId,
          ausserhalbE3: undefined,
        });
      },
    }).abbrechen;
    return () => abbrechen();
  }

  function anzeigen(
    oeffnung: Oeffnung,
    gesetz: GesetzDarstellung,
    xmlId: string | null | undefined,
  ) {
    const { ausgangsTabId } = oeffnung;
    const ausgangVorhanden = tabVorhanden(ausgangsTabId);
    // Hat die Startwiederherstellung oder eine gleichzeitige Öffnung den beim
    // Start leeren Ausgangstab inzwischen belegt, bleibt dieser Inhalt erhalten;
    // das Ziel kommt in einem neuen Tab hinzu.
    const ausgangInzwischenBelegt =
      ausgangVorhanden && oeffnung.ausgangLeerBeiStart && !tabLeer(ausgangsTabId);
    const modus =
      bindetAusgangstab(oeffnung.modus) && ausgangInzwischenBelegt ? 'immer-neu' : oeffnung.modus;
    // Ausgangstab geschlossen oder in ein anderes Fenster gezogen: „selber Tab“
    // öffnet nichts, ein neuer Tab entsteht trotzdem in diesem Fenster.
    if (bindetAusgangstab(modus) && !ausgangVorhanden) return false;
    // Ein bloßer Tabwechsel während des Ladens wird nicht überschrieben; ein an
    // einen nicht aktiven Ausgangstab gebundenes Ziel wird dort ohne Aktivierung geöffnet.
    const aktivieren =
      (aktiverTabIdRef.current === oeffnung.aktivBeiStart ||
        !tabVorhanden(oeffnung.aktivBeiStart)) &&
      (!bindetAusgangstab(modus) || oeffnung.aktivBeiStart === ausgangsTabId);
    let startelement: string | undefined;
    const tabId = gesetzOeffnen(
      gesetz,
      xmlId ?? undefined,
      modus,
      (id) => {
        startelement = id;
      },
      {
        ausgangsTabId: ausgangVorhanden ? ausgangsTabId : undefined,
        aktivieren,
        verlaufNavigation:
          oeffnung.melden && oeffnung.ziel.ohneVerlauf
            ? xmlId === null
              ? 'normziel-fehlt'
              : true
            : undefined,
      },
    );
    oeffnung.nachOeffnen?.(tabId);
    schreibeSprung(oeffnung, tabId, startelement);
    return true;
  }

  function schreibeSprung(oeffnung: Oeffnung, tabId: string, startelement?: string) {
    const { ziel, ausgangsTabId } = oeffnung;
    // Bloße Aktivierung eines vorhandenen Tabs ohne Ziel ist kein Sprung.
    if (ziel.ohneVerlauf || !startelement) return;
    const eintrag = { gesetzesreferenz: ziel.gesetzesreferenz, xmlId: startelement };
    const ausgang = ziel.ausgangsVerlaufEintrag;
    const getrennterAusgangstab = !!ausgangsTabId && ausgangsTabId !== tabId;
    // A7: Bei getrennten Tabs ausschließlich die Ausgangsnorm im Quelltab
    // eintragen, keinesfalls dessen oder des Zieltabs abweichende aktive Stelle.
    const verlasseneStelle = ausgang && (getrennterAusgangstab ? eintrag : ausgang);
    const gesprungen = sprung(tabId, eintrag, verlasseneStelle ? { verlasseneStelle } : undefined);
    if (!gesprungen || !ausgang || !ausgangsTabId || !getrennterAusgangstab) return;
    const ausgangstab = tabsRef.current.find((t) => t.id === ausgangsTabId);
    if (
      ausgangstab?.gesetzesreferenz &&
      istGleichesGesetz(ausgangstab.gesetzesreferenz, ausgang.gesetzesreferenz)
    )
      // Der Ausgangstab wird nicht aktiviert. Auch seine bereits aktive
      // Ausgangsnorm muss eingetragen werden; dies ist kein Sprung auf sie.
      verlaufHinzufuegen(ausgangsTabId, ausgang);
  }

  function sofortOeffnen(
    ziel: Navigationsziel,
    modus?: OeffnenModus,
    ausgangsTabId?: string,
    melden?: AbschlussMelden,
    wiederholungBeginnen?: () => boolean,
    suchimport?: Suchimport,
  ): () => void {
    return oeffnungStarten({
      ziel: {
        ...ziel,
        gesetzesreferenz: {
          kurztitel: ziel.gesetzesreferenz.kurztitel,
          normgeber: ziel.gesetzesreferenz.normgeber,
        },
      },
      modus,
      ausgangsTabId,
      melden,
      wiederholungBeginnen,
      suchimport,
    });
  }

  function elementOeffnen(params: ElementOeffnenParams): void {
    const { gesetz, bezeichnung, xmlId, modus, ohneVerlauf } = params;
    entwerte();
    const ziel = { gesetzesreferenz: gesetz, bezeichnung, xmlId };
    const normXmlId = normziel(gesetz, ziel);
    if (normXmlId === null) zeigeNormzielHinweis();
    let startelement: string | undefined;
    const tabId = gesetzOeffnen(gesetz, normXmlId ?? undefined, modus, (id) => {
      startelement = id;
    });
    if (!ohneVerlauf && startelement)
      sprung(tabId, {
        gesetzesreferenz: { kurztitel: gesetz.kurztitel, normgeber: gesetz.normgeber },
        xmlId: startelement,
      });
    // Bereits gelieferte Darstellungsdaten stammen aus einem abgeschlossenen
    // Ladevorgang; der gemeinsame Bestand liefert denselben Einzelzugriff.
    void ladeGesetz(gesetz).catch(console.error);
  }

  function handleVerweisKlick(
    ausgangsXmlId: string,
    zielnorm: VerweisKlickziel,
    neuerTab: boolean,
  ): void {
    const tab = tabsRef.current.find((t) => t.id === aktiverTabIdRef.current);
    const tabGesetz = holeTabGesetz(tab);
    if (!tab || !tabGesetz) return;
    sofortOeffnen(
      verweisOeffnungsziel(tabGesetz, ausgangsXmlId, zielnorm),
      neuerTab ? 'immer-neu' : 'aktiver-tab',
      tab.id,
    );
  }

  function handleLesezeichenOeffnen(bezeichnung: string, referenz: Gesetzesreferenz) {
    sofortOeffnen(
      {
        gesetzesreferenz: { kurztitel: referenz.kurztitel, normgeber: referenz.normgeber },
        bezeichnung,
        lesezeichen: true,
      },
      'aktiver-tab',
    );
  }

  /** ⇧⌘T: verbraucht den Stapel einmal; Tab und Verlauf entstehen erst nach
   * erfolgreichem Laden. Beim Fensterstart (Menüanfrage ohne offenes Fenster)
   * darf sie den leeren aktiven Tab befüllen und läuft außerhalb von E3: Eine
   * gleichzeitige interne Navigation oder ein Tiefenlink öffnet zusätzlich. */
  function tabWiederherstellen(optionen?: { beimFensterstart?: boolean }): void {
    const beimFensterstart = !!optionen?.beimFensterstart;
    const geschlossener = geschlossenenTabPoppen();
    if (!geschlossener) {
      if (!beimFensterstart) entwerte();
      erstelleLeerenTab();
      return;
    }
    const { verlauf, gesetzesreferenz } = geschlossener;
    const ziel = verlauf.eintraege[verlauf.position];
    const xmlId =
      ziel && istGleichesGesetz(ziel.gesetzesreferenz, gesetzesreferenz) ? ziel.xmlId : undefined;
    const leerenAktivTabErsetzen = beimFensterstart && tabLeer(aktiverTabIdRef.current);
    const stand = { verlauf };
    oeffnungStarten({
      ausserhalbE3: beimFensterstart || undefined,
      ziel: {
        gesetzesreferenz: {
          kurztitel: gesetzesreferenz.kurztitel,
          normgeber: gesetzesreferenz.normgeber,
        },
        xmlId,
        ohneVerlauf: true,
      },
      modus: leerenAktivTabErsetzen ? 'immer-aktiver-tab' : 'immer-neu',
      nachOeffnen: (tabId) => verlaufSetzen(tabId, stand.verlauf),
      beiGesetzesloeschung: (referenzen) => {
        stand.verlauf = verlaufNachGesetzesloeschung(stand.verlauf, referenzen);
      },
    });
  }

  return {
    /** Verwirft ausstehende Öffnungen und deren Fehlerbanner (Startwiederherstellung ausgenommen). */
    entwerte: () => entwerte(),
    entwerteGesetz,
    /** Stand der ausdrücklichen Zielwahlen des Fensters (siehe Öffnungssteuerung). */
    zielwahlStand: steuerung.zielwahlStand,
    elementOeffnen,
    gesetzesreferenzOeffnen: sofortOeffnen,
    handleVerweisKlick,
    handleLesezeichenOeffnen,
    tabWiederherstellen,
  };
}
