// Detailprüfung der Auswahl: startet bei Auswahl und bei tatsächlich geändertem gespeichertem Befund.

import {
  type Auswahl,
  detailAnlass,
  zuMarkierungsAuswahl,
} from '@/components/hilfsfenster/markierungskonflikte/MarkierungskonfliktFenster.helpers';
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
  gesetze,
  aktionsAbschlussOffen,
  aktionsStartErlaubt,
  registriereAbschluss,
  auswahlIdentitaet,
  setAktionsFehler,
  setEinzelImportFehler,
  onKonfliktDetail,
}: {
  auswahl: Auswahl | null;
  /** Gespeicherte Übersicht; bestimmt zusammen mit der Auswahl den Prüfanlass. */
  gesetze: readonly AnzeigeGesetzKonflikte[];
  aktionsAbschlussOffen: boolean;
  aktionsStartErlaubt: ReturnType<typeof useKonfliktaktionslauf>['aktionsStartErlaubt'];
  registriereAbschluss?: (lauf: Promise<unknown>) => void;
  auswahlIdentitaet: string | null;
  setAktionsFehler: ReturnType<typeof useKonfliktaktionslauf>['setAktionsFehler'];
  setEinzelImportFehler: ReturnType<typeof useKonfliktaktionslauf>['setEinzelImportFehler'];
  onKonfliktDetail?: (detail: KonfliktDetailErgebnis | null) => void;
}) {
  const [ergebnis, setErgebnis] = useState<{
    anlass: string;
    detail: KonfliktDetailErgebnis;
  } | null>(null);
  const [laufend, setLaufend] = useState<string | null>(null);
  const anlass = auswahl ? detailAnlass(auswahl, gesetze) : null;

  const starte = useEffectEvent(() => {
    setErgebnis(null);
    setLaufend(null);
    onKonfliktDetail?.(null);
    if (!auswahl || anlass === null) return;
    if (aktionsAbschlussOffen || aktionsStartErlaubt.current?.() === false) return;
    setEinzelImportFehler(null);
    setAktionsFehler((vorher) => (vorher?.bereich === 'auswahl' ? null : vorher));
    let aktuell = true;
    setLaufend(anlass);
    const sammlung = erzeugeAktionsMeldungsSammlung();
    const lauf = pruefeKonfliktDetail(zuMarkierungsAuswahl(auswahl), sammlung.meldungEmpfangen)
      .then(async (detail) => {
        const lokal = await schliesseKonfliktMeldungenAb(sammlung, true);
        if (!aktuell) return;
        if (lokal) setAktionsFehler({ text: lokal, bereich: 'auswahl', auswahlIdentitaet });
        setErgebnis({ anlass, detail });
        onKonfliktDetail?.(detail);
      })
      .catch(async (fehler: unknown) => {
        const lokal = await schliesseKonfliktMeldungenAb(sammlung, false);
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
  useEffect(() => starte(), [anlass, aktionsAbschlussOffen]);

  return {
    /** Bestätigtes Detailergebnis zum aktuellen Anlass, sonst null. */
    detail: ergebnis && ergebnis.anlass === anlass ? ergebnis.detail : null,
    detailLaeuft: anlass !== null && laufend === anlass,
  };
}
