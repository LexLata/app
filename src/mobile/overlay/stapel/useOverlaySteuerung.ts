// useOverlaySteuerung.ts
//
// Overlay-Steuerung der Mobile-App: typisierter Stapel modaler Ebenen über der
// Hauptansicht (siehe Plan Mobile 1, Verträge). Einzige Zustandsquelle für
// Stapel, Modalität, Schließen und Zurück; fachliche Inhalte kennt sie nicht.
//
// - Darstellungsform je Overlayart fest (Vollbild / Teiloverlay, vom Aufrufer). Zulässig:
//   Vollbild über allem, Teiloverlay über Hauptansicht oder Vollbild; kein
//   Teiloverlay direkt über Teiloverlay (wird abgewiesen).
// - Ausblenden: entfernte Ebenen bleiben für AUSBLEND_MS als nicht bedienbare
//   „schließende“ Ebenen sichtbar (gemeinsamer Übergang auch für den ganzen
//   Stapel); die darunterliegende Ebene ist sofort aktiv. Bei reduzierter
//   Bewegung werden sie sofort entfernt.

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  gleicherVertragsstand,
  pruefeSchliessbedingungen,
  schliesseAlleAb,
  type Schliessbedingung,
  type Schliessvertrag,
} from './schliessvertrag';
import { useOverlayFokus } from './useOverlayFokus';
import type {
  OverlayDarstellung,
  OverlayEbene,
  OverlayOberflaeche,
  OverlaySteuerung,
  StapelErsatz,
} from './overlaySteuerung.types';

export type {
  OverlayDarstellung,
  OverlayEbene,
  OverlayOberflaeche,
  OverlaySteuerung,
} from './overlaySteuerung.types';

/** Dauer der Ausblendung; entspricht den Animationen in mobile.css. */
export const AUSBLEND_MS = 200;

function reduzierteBewegung(): boolean {
  return window.matchMedia?.('(prefers-reduced-motion: reduce)')?.matches === true;
}

type Ebenenersatz<A extends string> = Omit<OverlayEbene<A>, 'id'> & {
  beimEntfernen?: (id: number) => void;
};

function istZulaessigeKombination(
  oberste: OverlayDarstellung | undefined,
  neu: OverlayDarstellung,
): boolean {
  return !(oberste === 'teiloverlay' && neu === 'teiloverlay');
}

/** darstellungJeArt: feste Darstellungsform je Overlayart (stabile Referenz). */
export function useOverlaySteuerung<A extends string>(
  darstellungJeArt: Readonly<Record<A, OverlayDarstellung>>,
): OverlaySteuerung<A> {
  type Ebene = OverlayEbene<A>;
  const beimEntfernen = useRef<((art: A) => void) | null>(null);
  const beimEntfernenAnmelden = useCallback((rueckruf: (art: A) => void) => {
    beimEntfernen.current = rueckruf;
    return () => {
      beimEntfernen.current = null;
    };
  }, []);
  const [stapel, setStapel] = useState<readonly Ebene[]>([]);
  // Synchron mitgeführt, damit schnell aufeinanderfolgende Aufrufe denselben
  // Stand sehen (z. B. Öffnen und sofortige Prüfung der Kombination).
  const stapelRef = useRef<readonly Ebene[]>([]);
  const naechsteId = useRef(1);
  const oberflaechen = useRef(new Map<number, () => OverlayOberflaeche>());
  const registriereOberflaeche = useCallback((id: number, lesen: () => OverlayOberflaeche) => {
    oberflaechen.current.set(id, lesen);
    return () => {
      oberflaechen.current.delete(id);
    };
  }, []);
  const liesOberflaeche = useCallback((id: number) => {
    const ebene = stapelRef.current.find((e) => e.id === id);
    if (!ebene) return undefined;
    return oberflaechen.current.get(id)?.() ?? ebene.oberflaeche;
  }, []);
  const fokus = useOverlayFokus(stapel);
  const erfasseOberflaeche = useCallback(
    () =>
      stapelRef.current.map(({ id, art }) => ({
        art,
        oberflaeche: oberflaechen.current.get(id)?.(),
        fokuskennung: fokus.liesKennung(id),
      })),
    [fokus],
  );
  const vertraege = useRef(new Map<number, Schliessvertrag>());
  const entfernRueckrufe = useRef(new Map<number, (id: number) => void>());
  const ausblendRueckrufe = useRef(new Map<number, (id: number) => void>());
  const schliessvorgang = useRef<{
    stapel: readonly Ebene[];
    abbruch: AbortController;
    bedingungen: Schliessbedingung[];
    wechsleZiel?: () => boolean;
    ergebnis?: Promise<boolean>;
  } | null>(null);
  const montiert = useRef(true);
  const [schliessende, setSchliessende] = useState<readonly Ebene[]>([]);
  const ausblendTimer = useRef(new Set<ReturnType<typeof setTimeout>>());
  useEffect(() => {
    montiert.current = true;
    const timer = ausblendTimer.current;
    return () => {
      montiert.current = false;
      timer.forEach(clearTimeout);
      schliessvorgang.current?.abbruch.abort();
    };
  }, []);

  const setze = useCallback(
    (neu: readonly Ebene[]) => {
      const entfernt = stapelRef.current.filter((e) => !neu.includes(e));
      fokus.planeWiederherstellung(entfernt);
      for (const e of entfernt) {
        vertraege.current.delete(e.id);
      }
      stapelRef.current = neu;
      setStapel(neu);
      for (const e of entfernt) {
        const rueckruf = entfernRueckrufe.current.get(e.id);
        entfernRueckrufe.current.delete(e.id);
        rueckruf?.(e.id);
        beimEntfernen.current?.(e.art);
      }
      if (entfernt.length === 0) return;
      function beendeAnzeige() {
        for (const { id } of entfernt) {
          const rueckruf = ausblendRueckrufe.current.get(id);
          ausblendRueckrufe.current.delete(id);
          rueckruf?.(id);
        }
      }
      if (reduzierteBewegung()) {
        beendeAnzeige();
        return;
      }
      setSchliessende((vorher) => [...vorher, ...entfernt]);
      const timer = setTimeout(() => {
        ausblendTimer.current.delete(timer);
        setSchliessende((vorher) => vorher.filter((e) => !entfernt.includes(e)));
        beendeAnzeige();
      }, AUSBLEND_MS);
      ausblendTimer.current.add(timer);
    },
    [fokus],
  );

  // Reihenfolge nach id = Öffnungsreihenfolge; schließende bleiben an ihrem Platz.
  const anzeige = useMemo(
    () =>
      [
        ...stapel.map((e) => ({ ...e, schliessend: false })),
        ...schliessende.map((e) => ({ ...e, schliessend: true })),
      ].sort((a, b) => a.id - b.id),
    [stapel, schliessende],
  );

  const oeffneEbene = useCallback(
    (
      art: A,
      beimEntfernen?: (id: number) => void,
      nachAusblenden?: (id: number) => void,
      oberflaeche?: OverlayOberflaeche,
    ) => {
      const aktuell = stapelRef.current;
      const darstellung = darstellungJeArt[art];
      if (!istZulaessigeKombination(aktuell.at(-1)?.darstellung, darstellung)) return undefined;
      const id = naechsteId.current++;
      fokus.merkeAktivesElement(id);
      if (beimEntfernen) entfernRueckrufe.current.set(id, beimEntfernen);
      if (nachAusblenden) ausblendRueckrufe.current.set(id, nachAusblenden);
      setze([...aktuell, { id, art, darstellung, oberflaeche }]);
      schliessvorgang.current?.abbruch.abort();
      return id;
    },
    [setze, darstellungJeArt, fokus],
  );
  const oeffne = useCallback(
    (art: A, beimEntfernen?: (id: number) => void, oberflaeche?: OverlayOberflaeche) =>
      oeffneEbene(art, beimEntfernen, undefined, oberflaeche) !== undefined,
    [oeffneEbene],
  );
  const oeffneMitId = useCallback(
    (art: A, nachAusblenden: (id: number) => void) => oeffneEbene(art, undefined, nachAusblenden),
    [oeffneEbene],
  );

  const ersetze = useCallback(
    (ersatz: StapelErsatz<A>, aktuell: readonly Ebene[]) => {
      const ebenen = ersatz.ebenen.filter(
        ({ istWiederherstellbar }) => istWiederherstellbar?.() !== false,
      );
      const neu: Ebene[] = [];
      for (const { art, oberflaeche } of ebenen) {
        const darstellung = darstellungJeArt[art];
        if (!istZulaessigeKombination(neu.at(-1)?.darstellung, darstellung)) return false;
        neu.push({ id: naechsteId.current++, art, darstellung, oberflaeche });
      }
      fokus.merkeWiederhergestellteEbenen(aktuell[0]?.id, neu, ebenen);
      ebenen.forEach(({ beimEntfernen, uebernehmeSchliessaktionVon }, index) => {
        const wiederhergestellt = neu[index];
        if (!wiederhergestellt) return;
        const { id, art } = wiederhergestellt;
        const quelle = aktuell.find(
          (ebene) => ebene.id === uebernehmeSchliessaktionVon && ebene.art === art,
        );
        const rueckruf = quelle && entfernRueckrufe.current.get(quelle.id);
        if (quelle && rueckruf) entfernRueckrufe.current.delete(quelle.id);
        const schliessaktion = rueckruf ?? beimEntfernen;
        if (schliessaktion) entfernRueckrufe.current.set(id, schliessaktion);
      });
      setze(neu);
      ersatz.uebernehmen();
      return true;
    },
    [darstellungJeArt, setze, fokus],
  );

  const schliessen = useCallback(
    function schliessen({
      art,
      id,
      wechsleZiel,
      absicht,
      vorbereiten,
      ebenenersatz,
      danach,
    }: {
      art: 'alle' | 'zurueck' | 'oberste';
      id?: number;
      wechsleZiel?: () => boolean;
      absicht?: AbortSignal;
      vorbereiten?: Parameters<OverlaySteuerung<A>['ersetzeStapel']>[0];
      ebenenersatz?: Ebenenersatz<A>;
      danach?: () => void;
    }): Promise<boolean> {
      if (!montiert.current || absicht?.aborted) return Promise.resolve(false);
      const aktuell = stapelRef.current;
      const oberste = aktuell.at(-1);
      const laufend = schliessvorgang.current;
      if (laufend) {
        // Erst die alte Entscheidung abschließen, damit nie zwei Rückfragen zugleich erscheinen.
        if (wechsleZiel && laufend.abbruch.signal.aborted && laufend.ergebnis) {
          const fortsetzen = () => schliessen({ art, id, wechsleZiel, absicht });
          return laufend.ergebnis.then(fortsetzen, fortsetzen);
        }
        // Für denselben Stack ersetzt eine jüngere Zielwahl nur den Zielwechsel.
        // Sie bleibt an dieselben Bestätigungen und deren Gültigkeit gebunden.
        if (wechsleZiel && laufend.wechsleZiel && laufend.stapel === aktuell && laufend.ergebnis) {
          laufend.wechsleZiel = wechsleZiel;
          return laufend.ergebnis;
        }
        return Promise.resolve(false);
      }
      if (art !== 'alle' && (!oberste || (id !== undefined && oberste.id !== id)))
        return Promise.resolve(false);
      const betroffen = art === 'alle' ? [...aktuell].reverse() : aktuell.slice(-1);
      const bedingungen = betroffen.map(({ id }) => {
        const vertrag = vertraege.current.get(id);
        return {
          id,
          bestaetigung: vertrag?.bestaetigung,
          entscheideSchliessen: vertrag?.entscheideSchliessen,
          abschliessen: vertrag?.abschliessen,
        };
      });
      const abbruch = new AbortController();
      // Einfache Bestätigungen dürfen für ein jüngeres Ziel im selben Stapel gelten.
      const fachlicherAuftrag =
        vorbereiten ||
        bedingungen.some(
          ({ entscheideSchliessen, abschliessen }) => entscheideSchliessen || abschliessen,
        )
          ? absicht
          : undefined;
      const entwerteEntscheidung = () => abbruch.abort();
      const gueltig = () =>
        !abbruch.signal.aborted &&
        stapelRef.current === aktuell &&
        bedingungen.every((bedingung) => {
          const vertrag = vertraege.current.get(bedingung.id);
          return !vertrag?.gesperrt && gleicherVertragsstand(bedingung, vertrag);
        });

      if (!gueltig()) return Promise.resolve(false);
      const vorgang: NonNullable<typeof schliessvorgang.current> = {
        stapel: aktuell,
        abbruch,
        bedingungen,
        wechsleZiel,
      };
      schliessvorgang.current = vorgang;
      fachlicherAuftrag?.addEventListener('abort', entwerteEntscheidung, { once: true });
      function entferneBestaetigteEbenen() {
        if (stapelRef.current !== aktuell) return false;
        const bleibendeEbenen = art === 'alle' ? [] : aktuell.slice(0, -1);
        if (ebenenersatz && oberste) {
          const { beimEntfernen, ...ebene } = ebenenersatz;
          const id = naechsteId.current++;
          fokus.uebertrageUrsprung(oberste.id, id);
          if (beimEntfernen) entfernRueckrufe.current.set(id, beimEntfernen);
          bleibendeEbenen.push({ id, ...ebene });
        }
        if (aktuell.length > 0) setze(bleibendeEbenen);
        danach?.();
        return true;
      }
      async function ersetzeWennGueltig(erstelleErsatz: NonNullable<typeof vorbereiten>) {
        while (gueltig()) {
          const ersatz = await erstelleErsatz(gueltig);
          if (!ersatz || !gueltig()) return false;
          if (ersatz.istAktuell()) return ersetze(ersatz, aktuell);
        }
        return false;
      }
      async function ausfuehren() {
        try {
          // Ohne Bedingungen bzw. Abschlüsse synchron, damit einfaches Schließen nicht verzögert.
          const freigabe = pruefeSchliessbedingungen(bedingungen, gueltig, abbruch.signal);
          if (freigabe !== true && !(await freigabe)) return false;
          if (art === 'zurueck' && oberste && vertraege.current.get(oberste.id)?.zurueck?.())
            return true;
          // Erst nach Freigabe aller Ebenen übernehmen.
          const abschluss = schliesseAlleAb(bedingungen, gueltig, abbruch.signal);
          if (abschluss !== true && !(await abschluss)) return false;
          if (!gueltig() || (vorgang.wechsleZiel && !vorgang.wechsleZiel())) return false;
          if (vorbereiten) return await ersetzeWennGueltig(vorbereiten);
          return entferneBestaetigteEbenen();
        } finally {
          fachlicherAuftrag?.removeEventListener('abort', entwerteEntscheidung);
          if (schliessvorgang.current === vorgang) schliessvorgang.current = null;
        }
      }
      vorgang.ergebnis = ausfuehren();
      return vorgang.ergebnis;
    },
    [ersetze, fokus, setze],
  );

  const ersetzeStapel = useCallback<OverlaySteuerung<A>['ersetzeStapel']>(
    (vorbereiten, absicht) => schliessen({ art: 'alle', absicht, vorbereiten }),
    [schliessen],
  );
  const schliesseOberste = useCallback<OverlaySteuerung<A>['schliesseOberste']>(
    (id, danach) => schliessen({ art: 'oberste', id, danach }),
    [schliessen],
  );
  const ersetzeOberste = useCallback<OverlaySteuerung<A>['ersetzeOberste']>(
    (id, art, beimEntfernen, oberflaeche) => {
      const darstellung = darstellungJeArt[art];
      const darunter = stapelRef.current.at(-2)?.darstellung;
      if (!istZulaessigeKombination(darunter, darstellung)) return Promise.resolve(false);
      return schliessen({
        art: 'oberste',
        id,
        ebenenersatz: { art, darstellung, beimEntfernen, oberflaeche },
      });
    },
    [darstellungJeArt, schliessen],
  );
  const zurueck = useCallback((id?: number) => schliessen({ art: 'zurueck', id }), [schliessen]);
  const alleSchliessen = useCallback(
    (wechsleZiel: () => boolean, absicht?: AbortSignal) =>
      schliessen({ art: 'alle', wechsleZiel, absicht }),
    [schliessen],
  );

  const istGesperrt = useCallback((id: number) => vertraege.current.get(id)?.gesperrt === true, []);
  const pruefungFuerGeste = useCallback(
    (id: number) => {
      const aktuell = stapelRef.current;
      return () => stapelRef.current === aktuell && aktuell.at(-1)?.id === id && !istGesperrt(id);
    },
    [istGesperrt],
  );

  const meldeVertrag = useCallback((id: number, vertrag: Schliessvertrag | null) => {
    if (!stapelRef.current.some((ebene) => ebene.id === id)) return;
    if (vertrag) vertraege.current.set(id, vertrag);
    else vertraege.current.delete(id);
    const laufend = schliessvorgang.current;
    const bedingung = laufend?.bedingungen.find((stand) => stand.id === id);
    if (bedingung && !gleicherVertragsstand(bedingung, vertrag ?? undefined))
      laufend?.abbruch.abort();
  }, []);

  const liesStapel = useCallback(() => stapelRef.current, []);
  const istOffen = useCallback(
    (id: number) => stapelRef.current.some((ebene) => ebene.id === id),
    [],
  );

  return useMemo(
    () => ({
      stapel,
      anzeige,
      oeffne,
      oeffneMitId,
      beimEntfernenAnmelden,
      schliesseOberste,
      zurueck,
      alleSchliessen,
      ersetzeStapel,
      ersetzeOberste,
      liesOberflaeche,
      erfasseOberflaeche,
      registriereOberflaeche,
      meldeVertrag,
      istOffen,
      liesStapel,
      istGesperrt,
      pruefungFuerGeste,
    }),
    [
      stapel,
      anzeige,
      oeffne,
      oeffneMitId,
      beimEntfernenAnmelden,
      schliesseOberste,
      zurueck,
      alleSchliessen,
      ersetzeStapel,
      ersetzeOberste,
      liesOberflaeche,
      erfasseOberflaeche,
      registriereOberflaeche,
      meldeVertrag,
      istOffen,
      liesStapel,
      istGesperrt,
      pruefungFuerGeste,
    ],
  );
}
