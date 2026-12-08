// Detailprüfung der Auswahl: startet bei Auswahl und bei tatsächlich geändertem gespeichertem Befund.

import {
  type Auswahl,
  detailAnlass,
  istAuswahlBestaetigt,
  zuMarkierungsAuswahl,
} from './MarkierungskonfliktFenster.helpers';
import type {
  AnzeigeGesetzKonflikte,
  KonfliktDetailErgebnis,
} from '@/lib/markierungen/markierungskonflikte/markierungskonflikte.index';
import { pruefeKonfliktDetail } from '@/lib/markierungen/markierungskonflikte/markierungskonflikte.index';
import { useEffect, useEffectEvent, useState } from 'react';
import { erzeugeAktionsMeldungsSammlung, schliesseKonfliktMeldungenAb } from './konfliktMeldungen';
import type { useKonfliktaktionslauf } from './useKonfliktaktionslauf';

/**
 * Ein eigenes gespeichertes Prüfergebnis ändert den Anlass höchstens einmal;
 * die erneute Prüfung schreibt dann nichts mehr. Verspätete Ergebnisse nach
 * Auswahlwechsel, Reload oder Fensterende werden verworfen; die Persistenz
 * im Prüfauftrag schließt unabhängig davon ab.
 */
export function useKonfliktDetail({
  auswahl,
  detailZurRueckkehr,
  mobil = false,
  gesetze,
  wirdGeladen,
  aktionsAbschlussOffen,
  aktionsStartErlaubt,
  registriereAbschluss,
  auswahlIdentitaet,
  setAktionsFehler,
  setEinzelImportFehler,
  onKonfliktDetail,
}: {
  auswahl: Auswahl | null;
  detailZurRueckkehr?: {
    detail: KonfliktDetailErgebnis;
    gesetze: readonly AnzeigeGesetzKonflikte[];
  } | null;
  mobil?: boolean;
  /** Gespeicherte Übersicht; bestimmt zusammen mit der Auswahl den Prüfanlass. */
  gesetze: readonly AnzeigeGesetzKonflikte[];
  wirdGeladen: boolean;
  aktionsAbschlussOffen: boolean;
  aktionsStartErlaubt?: ReturnType<typeof useKonfliktaktionslauf>['aktionsStartErlaubt'];
  registriereAbschluss?: (lauf: Promise<unknown>) => void;
  auswahlIdentitaet: string | null;
  setAktionsFehler: ReturnType<typeof useKonfliktaktionslauf>['setAktionsFehler'];
  setEinzelImportFehler?: ReturnType<typeof useKonfliktaktionslauf>['setEinzelImportFehler'];
  onKonfliktDetail?: (detail: KonfliktDetailErgebnis | null) => void;
}) {
  const aktuelleGesetze = mobil && auswahl ? gesetze : null;
  const nachladen = mobil && wirdGeladen;
  const [ergebnis, setErgebnis] = useState<{
    anlass: string;
    detail: KonfliktDetailErgebnis;
    gesetze: typeof aktuelleGesetze;
  } | null>(null);
  const [laufend, setLaufend] = useState<string | null>(null);
  const anlass = auswahl ? detailAnlass(auswahl, gesetze) : null;

  const uebernommenesDetail =
    auswahl &&
    !nachladen &&
    !aktionsAbschlussOffen &&
    detailZurRueckkehr?.gesetze === aktuelleGesetze &&
    istAuswahlBestaetigt(auswahl, detailZurRueckkehr.detail)
      ? detailZurRueckkehr.detail
      : null;

  const starte = useEffectEvent(() => {
    setErgebnis(null);
    setLaufend(null);
    onKonfliktDetail?.(uebernommenesDetail);
    if (uebernommenesDetail) return;
    if (!auswahl || anlass === null) return;
    if (nachladen || aktionsAbschlussOffen || aktionsStartErlaubt?.current?.() === false) return;
    setEinzelImportFehler?.(null);
    setAktionsFehler((vorher) => (vorher?.bereich === 'auswahl' ? null : vorher));
    let aktuell = true;
    setLaufend(anlass);
    const sammlung = erzeugeAktionsMeldungsSammlung();
    const lauf = pruefeKonfliktDetail(zuMarkierungsAuswahl(auswahl), sammlung.meldungEmpfangen)
      .then(async (detail) => {
        const lokal = await schliesseKonfliktMeldungenAb(sammlung, true, false, mobil);
        if (!aktuell) return;
        if (lokal) setAktionsFehler({ text: lokal, bereich: 'auswahl', auswahlIdentitaet });
        setErgebnis({ anlass, detail, gesetze: aktuelleGesetze });
        onKonfliktDetail?.(detail);
      })
      .catch(async (fehler: unknown) => {
        const lokal = await schliesseKonfliktMeldungenAb(sammlung, false, false, mobil);
        if (!aktuell) return;
        console.error('Konflikt konnte nicht geprüft werden:', fehler);
        setAktionsFehler({
          text: lokal ?? 'Der Konflikt konnte nicht geprüft werden.',
          bereich: 'auswahl',
          auswahlIdentitaet,
        });
      })
      .finally(() => {
        if (aktuell) setLaufend(null);
      });
    registriereAbschluss?.(lauf);
    return () => {
      aktuell = false;
    };
  });
  useEffect(
    () => starte(),
    [anlass, aktionsAbschlussOffen, aktuelleGesetze, nachladen, uebernommenesDetail],
  );

  return {
    /** Bestätigtes Detailergebnis zum aktuellen Anlass, sonst null. */
    detail:
      uebernommenesDetail ??
      (!nachladen &&
      !aktionsAbschlussOffen &&
      ergebnis?.anlass === anlass &&
      ergebnis.gesetze === aktuelleGesetze
        ? ergebnis.detail
        : null),
    detailLaeuft: anlass !== null && laufend === anlass,
  };
}
