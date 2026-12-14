// Bestätigt Öffnungsaufträge durch den Wechsel der mobilen Hauptansicht.
import { useEffect, useEffectEvent, useLayoutEffect, useRef, useState } from 'react';
import {
  useOeffnungssteuerung,
  type AbschlussMelden,
  type Importanzeige,
  type Suchauftrag,
  type Suchimport,
} from '@/hooks/oeffnungssteuerung/oeffnungssteuerung.index';
import {
  gesetzesreferenzSchluessel,
  istGleichesGesetz,
  referenzVon,
} from '@/lib/domain/gesetz/gesetzesreferenz';
import {
  gleicheGesetzesdatenAb,
  uebernehmeGesetzImportmetadaten,
  type erzeugeGeladeneGesetze,
  type GesetzLader,
} from '@/lib/gesetz-laden/gesetz-laden.index';
import {
  startelementFuerGesetz,
  startelementNachGesetzesaktualisierung,
} from '@/hooks/gesetz-laden/startelementFuerGesetz';
import type { GesetzDarstellung, Gesetzesreferenz } from '@/lib/domain/gesetz/gesetzTypes';
import type { Navigationsziel, VerlaufEintrag } from '@/lib/domain/app/appTypes';
import type { OverlaySteuerung } from '@/mobile/overlay/stapel/useOverlaySteuerung';

type MobileHauptansicht =
  | { art: 'suche' }
  | {
      art: 'textansicht';
      gesetz: GesetzDarstellung;
      initialNorm?: string;
      /** Erneute Sprünge zur selben XML-ID benötigen eine neue Kennung. */
      zielKennung: number;
      reloadVersion: number;
    };

export function useZielnavigation(
  ladeGesetz: GesetzLader | undefined,
  alleSchliessen: OverlaySteuerung['alleSchliessen'],
  verlauf: {
    liesAktivesElement: () => VerlaufEintrag | undefined;
    sprung: (eintrag: VerlaufEintrag, verlasseneStelle?: VerlaufEintrag) => void;
    meldeFallback: (eintrag: VerlaufEintrag) => void;
    entferneGesetze: (referenzen: readonly Gesetzesreferenz[]) => void;
  },
  bestand?: ReturnType<typeof erzeugeGeladeneGesetze> | null,
  /** Vor jedem Quellenimport abgewartete Importindexvorbereitung (Bedarfspfad des App-Starts). */
  importindizesVorbereiten?: () => Promise<void>,
) {
  const [hauptansicht, setHauptansicht] = useState<MobileHauptansicht>({ art: 'suche' });
  const zielwechsel = useRef(0);
  const reloadVersion = useRef(0);
  const angezeigt = useRef<GesetzDarstellung | null>(null);
  // Importbedürftige Ziele nutzen den gemeinsamen Importindexabgleich (laufend oder neu).
  const steuerung = useOeffnungssteuerung(ladeGesetz, true, importindizesVorbereiten);
  const sichtbaresGesetz = hauptansicht.art === 'textansicht' ? hauptansicht.gesetz : undefined;
  const { kurztitel, normgeber } = sichtbaresGesetz ?? {};

  useLayoutEffect(() => {
    if (!bestand || !kurztitel || !normgeber) return;
    // Die Hauptansicht hält wie ein offener Desktop-Tab ihr Gesetz im Fensterbestand.
    const referenz = { kurztitel, normgeber };
    bestand.meldeOffenenTab(referenz);
    return () => bestand.meldeGeschlossenenTab(referenz);
  }, [bestand, kurztitel, normgeber]);

  const uebernimmBestandsaktualisierung = useEffectEvent((neu: GesetzDarstellung) => {
    const bisher = angezeigt.current;
    if (!bisher || bisher === neu || !istGleichesGesetz(bisher, neu)) return;
    const abgleich = gleicheGesetzesdatenAb(bisher, neu);
    if (abgleich.gesetz === bisher) return;
    angezeigt.current = abgleich.gesetz;
    if (!abgleich.fachlichGeaendert) {
      setHauptansicht((aktuell) =>
        aktuell.art === 'textansicht' ? { ...aktuell, gesetz: abgleich.gesetz } : aktuell,
      );
      return;
    }
    const initialNorm = startelementBeiAktualisierung(neu, undefined);
    const zielKennung = ++zielwechsel.current;
    const version = ++reloadVersion.current;
    setHauptansicht({
      art: 'textansicht',
      gesetz: neu,
      initialNorm,
      zielKennung,
      reloadVersion: version,
    });
  });
  function verarbeiteLoeschung(referenzen: readonly Gesetzesreferenz[]) {
    steuerung.entwerteGesetz(referenzen);
    verlauf.entferneGesetze(referenzen);
    const bisher = angezeigt.current;
    if (bisher && referenzen.some((referenz) => istGleichesGesetz(referenz, bisher))) {
      angezeigt.current = null;
      setHauptansicht({ art: 'suche' });
    }
  }

  const uebernimmLoeschung = useEffectEvent(verarbeiteLoeschung);
  useEffect(() => {
    return bestand?.abonnieren((aenderung) => {
      if (aenderung?.geladen) uebernimmBestandsaktualisierung(aenderung.geladen);
      if (aenderung?.geloescht) uebernimmLoeschung(aenderung.geloescht);
    });
  }, [bestand]);

  function startelementBeiAktualisierung(
    gesetz: GesetzDarstellung,
    zielXmlId: string | null | undefined,
  ) {
    if (zielXmlId) return zielXmlId;
    const aktiv = verlauf.liesAktivesElement();
    return startelementNachGesetzesaktualisierung(
      gesetz,
      aktiv && istGleichesGesetz(aktiv.gesetzesreferenz, gesetz) ? aktiv.xmlId : undefined,
    );
  }

  function oeffne(
    ziel: Navigationsziel,
    optionen: Importanzeige & {
      besitzer?: number;
      kontextGueltig?: () => boolean;
      pruefeZiel?: (gesetz: GesetzDarstellung) => Promise<string | null>;
      suche?: Suchauftrag;
      vorAnzeige?: Suchimport['vorAnzeige'];
      melden?: AbschlussMelden;
      wiederholungBeginnen?: () => boolean;
      beiBestaetigtemZielwechsel?: () => void;
    } = {},
  ) {
    const { besitzer, suche } = optionen;
    const { ausgangsVerlaufEintrag } = ziel;
    return steuerung.starten({
      ...optionen,
      ziel,
      schluessel:
        optionen.melden || optionen.importBeginnt || optionen.pruefeZiel
          ? undefined
          : JSON.stringify([
              besitzer,
              gesetzesreferenzSchluessel(ziel.gesetzesreferenz),
              ziel.bezeichnung,
              ziel.xmlId,
              ziel.nurInstalliert,
              ziel.exaktesNormziel,
              ziel.favoritfaehigeStartnorm,
              ziel.tiefenlink,
              ziel.lesezeichen,
              ziel.ohneVerlauf,
              ausgangsVerlaufEintrag && [
                gesetzesreferenzSchluessel(ausgangsVerlaufEintrag.gesetzesreferenz),
                ausgangsVerlaufEintrag.xmlId,
              ],
              suche && [
                suche.abrufkennung,
                suche.gefundenUeber,
                suche.anfrage.suchtext,
                suche.anfrage.normPraefix,
                suche.anfrage.artikelNummer,
                suche.anfrage.normNummer,
                suche.anfrage.erwaegungsgrundNummer,
                suche.anfrage.gesetzQuery,
              ],
            ]),
      anzeigen: (wechsleZiel, absicht) => {
        const wechsleHauptansicht = () =>
          wechsleZiel((gesetz, xmlId) => {
            const bisher = angezeigt.current;
            const selbesGesetz = bisher && istGleichesGesetz(bisher, gesetz);
            if (bisher === gesetz && !xmlId) return true;
            const erneuern =
              bisher && selbesGesetz && gleicheGesetzesdatenAb(bisher, gesetz).fachlichGeaendert;
            const bleibtAnStelle = selbesGesetz && !xmlId && !erneuern;
            const wiederherstellung = erneuern
              ? startelementBeiAktualisierung(gesetz, xmlId)
              : undefined;
            angezeigt.current = gesetz;
            if (!bleibtAnStelle) zielwechsel.current++;
            if (erneuern) reloadVersion.current++;
            const kennung = zielwechsel.current;
            const version = reloadVersion.current;
            const startelement = bleibtAnStelle
              ? undefined
              : startelementFuerGesetz(gesetz, wiederherstellung ?? xmlId ?? undefined);
            const eintrag = startelement
              ? { gesetzesreferenz: referenzVon(gesetz), xmlId: startelement }
              : undefined;
            if (eintrag && !ziel.ohneVerlauf && (xmlId || !selbesGesetz))
              verlauf.sprung(eintrag, ziel.ausgangsVerlaufEintrag);
            // Der negative Öffnungsabschluss folgt vor dem React-Echo.
            if (eintrag && ziel.ohneVerlauf && xmlId === null) verlauf.meldeFallback(eintrag);
            setHauptansicht((aktuell) => ({
              art: 'textansicht',
              gesetz,
              initialNorm:
                bleibtAnStelle && aktuell.art === 'textansicht'
                  ? aktuell.initialNorm
                  : startelement,
              zielKennung: kennung,
              reloadVersion: version,
            }));
            return true;
          });
        return alleSchliessen(() => {
          if (!wechsleHauptansicht()) return false;
          optionen.beiBestaetigtemZielwechsel?.();
          return true;
        }, absicht);
      },
    });
  }

  return {
    hauptansicht,
    oeffne,
    entwerte: steuerung.entwerte,
    zielwahlStand: steuerung.zielwahlStand,
    bestaetigeLoeschung: (referenz: Gesetzesreferenz) => {
      verarbeiteLoeschung([referenz]);
      bestand?.entferneGesetze([referenz]);
    },
    aktualisierePruefzeitpunkt: (gesetze: GesetzDarstellung[]) => {
      const bisher = angezeigt.current;
      if (!bisher) return;
      const frisch = gesetze.find((gesetz) => istGleichesGesetz(bisher, gesetz));
      if (!frisch) return;
      const gesetz = uebernehmeGesetzImportmetadaten(bisher, frisch);
      if (gesetz === bisher) return;
      angezeigt.current = gesetz;
      setHauptansicht((aktuell) =>
        aktuell.art === 'textansicht' && aktuell.gesetz === bisher
          ? { ...aktuell, gesetz }
          : aktuell,
      );
    },
    liesAktivesGesetz: () => angezeigt.current,
  };
}
