// Gespeicherter Konfliktbestand, Ladefolge und Fortschreibung der Auswahl.
import { useCallback, useEffect, useEffectEvent, useMemo, useRef, useState } from 'react';
import { gesetzesreferenzSchluessel } from '@/lib/domain/gesetz/gesetzesreferenz';
import type { Gesetzesreferenz } from '@/lib/domain/gesetz/gesetzTypes';
import {
  bietetSammelverknuepfungAn,
  ladeMarkierungskonflikteFuerAnzeige,
  pruefeKonfliktDetail,
  type KonfliktDetailErgebnis,
  type MarkierungskonfliktAnzeigeErgebnis,
} from '@/lib/markierungen/markierungskonflikte/markierungskonflikte.index';
import { erzeugeAktionsMeldungsSammlung, schliesseKonfliktMeldungenAb } from './konfliktMeldungen';
import {
  aktualisiereAuswahl,
  anzahlMarkierungskonflikte,
  identitaetDerAuswahl,
  istAuswahlBestaetigt,
  zuMarkierungsAuswahl,
  type Auswahl,
} from './MarkierungskonfliktFenster.helpers';

/** Liest den gespeicherten Stand und hält ihn über Konfliktänderungsereignisse aktuell. */
export function useKonfliktansicht(
  aktiv: boolean,
  beiAnzeige?: (anzahl: number) => void,
  mobil = false,
) {
  const [anzeige, setAnzeige] = useState<
    | (MarkierungskonfliktAnzeigeErgebnis & {
        verknuepfungsMoeglichkeit: { moeglich: boolean; fehler: string | null };
      })
    | null
  >(null);
  const [wirdGeladen, setWirdGeladen] = useState(false);
  const ladeablauf = useRef<{ generation: number; lauf: Promise<boolean> | null } | null>(null);
  const [ladeFehler, setLadeFehler] = useState(false);
  const [ladeFehlerText, setLadeFehlerText] = useState<string | null>(null);
  const gesetze = anzeige?.gesetze ?? null;
  const anzahl = useMemo(() => anzahlMarkierungskonflikte(gesetze ?? []), [gesetze]);
  const pruefstatus = ladeFehler ? null : (anzeige?.pruefstatus ?? null);
  const [ausgewaehlt, setAusgewaehlt] = useState<Auswahl | null>(null);
  // Zählt Auswahlen durch den Nutzer (nicht die Fortschreibung nach dem Neuladen).
  const [auswahlvorgang, setAuswahlvorgang] = useState(0);
  const waehleAus = (auswahl: Auswahl | null) => {
    setDetailZurRueckkehr(null);
    setAusgewaehlt(auswahl);
    setAuswahlvorgang((n) => n + 1);
  };
  // Zentral gehalten (statt lokal pro GesetzZeile) statt eines reinen Initial-
  // werts, damit ein Gesetz nach einem erfolgreichen Import (siehe
  // wartetAufAufklappen unten) auch nach dem ersten Mount noch automatisch
  // aufklappen kann – ein lokaler useState(initialAufgeklappt) in GesetzZeile
  // reagiert dagegen nicht mehr auf spätere Reloads (Bugfix).
  const [aufgeklappt, setAufgeklappt] = useState<Set<string>>(new Set());
  // Kurztitel, die nach einem erfolgreichen Import (siehe Konfliktseitenleiste:
  // onErfolgreicherImport) automatisch aufgeklappt werden sollen, sobald sie
  // nach dem Reload konkrete Konflikte zeigen. Puffer nötig, weil zwischen
  // "Import erfolgreich" und "neue Konfliktdaten sind da" noch der Broadcast-
  // Reload (markierungskonflikte-geaendert → neuLaden) dazwischenliegt.
  const wartetAufAufklappen = useRef(new Set<string>());
  // Für "Alle Markierungen neu prüfen" (Konfliktseitenleiste): analog zum initialen Laden
  // (Effekt unten) soll danach ebenfalls das erste Gesetz mit konkreten
  // Konflikten aufklappen, aber NUR wenn noch nichts aufgeklappt ist (der
  // Nutzer könnte ja schon manuell etwas anderes aufgeklappt haben – das
  // soll nicht überschrieben werden). Ein Ref statt State genügt, da reines
  // einmaliges Konsumieren beim nächsten neuLaden() reicht und kein eigenes
  // Rerender auslösen muss.
  const aufklappenNachAllePruefungRef = useRef(false);

  const nachfehlerRef = useRef(false);
  const [aktionsAbschlussOffen, setAktionsAbschlussOffen] = useState(false);

  // Flüchtige Lebensdauer einschließlich Folgeläufen und nativer Hinweisannahme.
  const abschluesse = useRef(new Set<Promise<unknown>>());
  const registriereAbschluss = useCallback((lauf: Promise<unknown>) => {
    abschluesse.current.add(lauf);
    void lauf.finally(() => abschluesse.current.delete(lauf)).catch(() => {});
  }, []);
  const onAktionsNachfehler = useCallback(() => {
    nachfehlerRef.current = true;
    setAktionsAbschlussOffen(true);
  }, []);

  // Ein laufender Auftrag nimmt weitere Auslöser auf. Überholte Zwischenstände
  // werden verworfen; Liste und allgemeines Aktionsangebot werden gemeinsam übernommen.
  function neuLaden(): Promise<boolean> {
    const ablauf = ladeablauf.current;
    if (!ablauf || nachfehlerRef.current) return Promise.resolve(false);
    ablauf.generation++;
    if (ablauf.lauf) return ablauf.lauf;
    setWirdGeladen(true);
    ablauf.lauf = arbeiteLadeauftraegeAb(ablauf).finally(() => {
      ablauf.lauf = null;
      if (ladeablauf.current === ablauf) setWirdGeladen(false);
    });
    registriereAbschluss(ablauf.lauf);
    return ablauf.lauf;
  }

  async function arbeiteLadeauftraegeAb(
    ablauf: NonNullable<typeof ladeablauf.current>,
  ): Promise<boolean> {
    for (;;) {
      const ergebnis = await bearbeiteLadeauftrag(ablauf, ablauf.generation);
      if (ergebnis !== null) return ergebnis;
    }
  }

  async function bearbeiteLadeauftrag(
    ablauf: NonNullable<typeof ladeablauf.current>,
    generation: number,
  ): Promise<boolean | null> {
    const stand = await liesAnzeige();
    if (ladeablauf.current !== ablauf || nachfehlerRef.current) return false;
    if (generation !== ablauf.generation) return null;
    setLadeFehlerText(stand.lokal);
    if ('fehler' in stand) {
      console.error('Markierungskonflikte konnten nicht geladen werden:', stand.fehler);
      setLadeFehler(true);
      // Bereits sichtbare Befunde und ihre Auswahl bleiben beim Ladefehler erhalten.
      return false;
    }
    uebernehmeAnzeige(stand.ergebnis, stand.lokal);
    return stand.ergebnis.pruefstatus === 'aktuell' && stand.lokal === null;
  }

  async function liesAnzeige() {
    const sammlung = erzeugeAktionsMeldungsSammlung();
    const geladen = await ladeMarkierungskonflikteFuerAnzeige(sammlung.meldungEmpfangen)
      .then((ergebnis) => ({ ergebnis }))
      .catch((fehler: unknown) => ({ fehler }));
    const lokal = await schliesseKonfliktMeldungenAb(sammlung, 'ergebnis' in geladen, false, mobil);
    return { ...geladen, lokal };
  }

  const [detailZurRueckkehr, setDetailZurRueckkehr] = useState<{
    detail: KonfliktDetailErgebnis;
    gesetze: MarkierungskonfliktAnzeigeErgebnis['gesetze'];
  } | null>(null);

  function erfasseOberflaeche() {
    return {
      auswahl: ausgewaehlt ? identitaetDerAuswahl(ausgewaehlt) : null,
      aufgeklappt: [...aufgeklappt],
    };
  }

  async function bereiteRueckkehrVor(
    { auswahl, aufgeklappt }: ReturnType<typeof erfasseOberflaeche>,
    gueltig: () => boolean,
  ) {
    const stand = await pruefeRueckkehrstand(auswahl, gueltig);
    if (!stand) return;
    const { ergebnis, detail, istAktuell } = stand;
    const ausGespeichertemStand = auswahl ? aktualisiereAuswahl(auswahl, ergebnis.gesetze) : null;
    const auswahlNeu =
      ausGespeichertemStand && istAuswahlBestaetigt(ausGespeichertemStand, detail)
        ? ausGespeichertemStand
        : null;
    return {
      istAktuell,
      hatDetail: auswahlNeu !== null,
      uebernehmen() {
        // Ein anschließendes Änderungsereignis lädt wie üblich nach.
        if (ladeablauf.current) ladeablauf.current.generation++;
        aufklappenNachAllePruefungRef.current = false;
        wartetAufAufklappen.current.clear();
        uebernehmeAnzeige(ergebnis, null);
        setLadeFehlerText(null);
        setAufgeklappt(new Set(aufgeklappt));
        waehleAus(auswahlNeu);
        setDetailZurRueckkehr(auswahlNeu && detail ? { detail, gesetze: ergebnis.gesetze } : null);
      },
    };
  }

  async function pruefeRueckkehrstand(
    auswahl: ReturnType<typeof erfasseOberflaeche>['auswahl'],
    gueltig: () => boolean,
  ) {
    while (gueltig() && !nachfehlerRef.current) {
      const ablauf = ladeablauf.current;
      await ablauf?.lauf;
      const generation = ablauf?.generation;
      const istAktuell = () =>
        gueltig() &&
        !nachfehlerRef.current &&
        ladeablauf.current === ablauf &&
        ablauf?.generation === generation;

      if (!istAktuell()) continue;
      const gelesen = await liesRueckkehrstand(auswahl, istAktuell)
        .then((stand) => ({ stand }))
        .catch((fehler: unknown) => ({ fehler }));
      if (!istAktuell()) continue;
      if ('fehler' in gelesen) throw gelesen.fehler;
      if (gelesen.stand) return { ...gelesen.stand, istAktuell };
    }
  }

  async function liesRueckkehrstand(
    auswahl: ReturnType<typeof erfasseOberflaeche>['auswahl'],
    istAktuell: () => boolean,
  ) {
    const detail = auswahl ? await pruefeRueckkehrAuswahl(auswahl, mobil) : null;
    // Auch die Detailprüfung selbst kann den Prüfstand fortschreiben.
    if (!istAktuell()) return;
    const stand = await liesAnzeige();
    if (!istAktuell()) return;
    if ('fehler' in stand || stand.lokal !== null || stand.ergebnis.pruefstatus !== 'aktuell') {
      throw new Error(stand.lokal ?? 'Der aktuelle Prüfstand konnte nicht geladen werden.', {
        cause: 'fehler' in stand ? stand.fehler : undefined,
      });
    }
    return { detail, ergebnis: stand.ergebnis };
  }

  function uebernehmeAnzeige(
    ergebnis: MarkierungskonfliktAnzeigeErgebnis,
    lokal: string | null,
  ): void {
    const neu = ergebnis.gesetze;
    setLadeFehler(false);
    setDetailZurRueckkehr(null);
    setAnzeige({
      ...ergebnis,
      // Allgemeines Angebot allein aus gespeicherten Befunden, ohne Probeberechnung.
      verknuepfungsMoeglichkeit: {
        moeglich:
          lokal === null &&
          ergebnis.pruefstatus !== 'ausstehend' &&
          bietetSammelverknuepfungAn(neu),
        fehler: lokal,
      },
    });
    beiAnzeige?.(anzahlMarkierungskonflikte(neu));
    if (aufklappenNachAllePruefungRef.current) {
      aufklappenNachAllePruefungRef.current = false;
      setAufgeklappt((vorher) => {
        if (vorher.size > 0) return vorher; // Nutzer hat schon etwas aufgeklappt – nicht überschreiben.
        const erstes = neu.find(
          (g) => !g.fehlendesGesetz && (g.eintraege.length > 0 || g.nichtamtlicheTitelXmlFehlt),
        );
        return erstes ? new Set([gesetzesreferenzSchluessel(erstes.gesetz)]) : vorher;
      });
    }
    const neuAufklappen = neu
      .filter(
        (g) =>
          wartetAufAufklappen.current.has(gesetzesreferenzSchluessel(g.gesetz)) &&
          !g.fehlendesGesetz &&
          (g.eintraege.length > 0 || g.nichtamtlicheTitelXmlFehlt),
      )
      .map((g) => gesetzesreferenzSchluessel(g.gesetz));
    if (neuAufklappen.length > 0) {
      neuAufklappen.forEach((schluessel) => wartetAufAufklappen.current.delete(schluessel));
      setAufgeklappt((vorher) => new Set([...vorher, ...neuAufklappen]));
    }
    // Auswahl mit den frischen Daten erneuern. Entfällt die Zeile, wird die
    // nächste verbleibende Zeile desselben Verweises ausgewählt, sonst die
    // davor. Das aktualisiert nur die Konfliktseitenleiste und navigiert nicht im Hauptfenster.
    setAusgewaehlt((vorher) => (vorher ? aktualisiereAuswahl(vorher, neu) : null));
  }

  function onAufgeklapptAendern(gesetz: Gesetzesreferenz, wert: boolean): void {
    const kurztitel = gesetzesreferenzSchluessel(gesetz);
    setAufgeklappt((vorher) => {
      const neu = new Set(vorher);
      if (wert) neu.add(kurztitel);
      else neu.delete(kurztitel);
      return neu;
    });
  }

  function onErfolgreicherImport(gesetz: Gesetzesreferenz): void {
    const kurztitel = gesetzesreferenzSchluessel(gesetz);
    wartetAufAufklappen.current.add(kurztitel);
  }

  async function onAlleGeprueft(): Promise<void> {
    nachfehlerRef.current = false;
    aufklappenNachAllePruefungRef.current = true;
    if (!(await neuLaden())) {
      onAktionsNachfehler();
      throw new Error('Die aktualisierte Konfliktanzeige konnte nicht vollständig geladen werden.');
    }
    setAktionsAbschlussOffen(false);
  }

  const aufKonflikteGeaendert = useEffectEvent((status?: string) => {
    if (status === 'ausstehend') {
      // Der gespeicherte Status sperrt sofort; Quellen und Liste erst nach Abschluss nachladen.
      setAnzeige((vorher) => (vorher ? { ...vorher, pruefstatus: 'ausstehend' } : vorher));
      if (ladeablauf.current) ladeablauf.current.generation++;
      if (!anzeige) void neuLaden();
      return;
    }
    void neuLaden();
  });

  const starteLaden = useEffectEvent(() => {
    aufklappenNachAllePruefungRef.current = true;
    void neuLaden();
  });

  useEffect(() => {
    if (!aktiv) return;
    const ablauf = { generation: 0, lauf: null };
    ladeablauf.current = ablauf;
    let abbau: (() => void) | undefined;
    // Alle Schreibpfade des Prüfstands melden Änderungen über dieses Ereignis.
    void (async () => {
      try {
        const { listen } = await import('@tauri-apps/api/event');
        if (ladeablauf.current !== ablauf) return;
        const entfernen = await listen<{ pruefstatus?: string }>(
          'markierungskonflikte-geaendert',
          (event) => {
            if (ladeablauf.current === ablauf) aufKonflikteGeaendert(event?.payload?.pruefstatus);
          },
        );
        if (ladeablauf.current === ablauf) abbau = entfernen;
        else entfernen();
      } catch (fehler) {
        console.error(
          'Listener für Markierungskonflikt-Updates konnte nicht eingerichtet werden:',
          fehler,
        );
      } finally {
        if (ladeablauf.current === ablauf) starteLaden();
      }
    })();
    return () => {
      ladeablauf.current = null;
      abbau?.();
    };
  }, [aktiv]);

  const warteAufAbschluesse = async () => {
    while (abschluesse.current.size > 0) await Promise.allSettled([...abschluesse.current]);
    return true;
  };

  return {
    anzeige,
    anzahl,
    gesetze,
    pruefstatus,
    wirdGeladen,
    liesBestandsGeneration: () => ladeablauf.current?.generation,
    ladeFehler,
    ladeFehlerText,
    setLadeFehlerText,
    ausgewaehlt,
    auswahlvorgang,
    waehleAus,
    aufgeklappt,
    erfasseOberflaeche,
    bereiteRueckkehrVor,
    detailZurRueckkehr,
    onAufgeklapptAendern,
    aktionsAbschlussOffen,
    onAktionsNachfehler,
    registriereAbschluss,
    warteAufAbschluesse,
    onErfolgreicherImport,
    onAlleGeprueft,
  };
}

async function pruefeRueckkehrAuswahl(
  auswahl: ReturnType<typeof identitaetDerAuswahl>,
  mobil: boolean,
) {
  const sammlung = erzeugeAktionsMeldungsSammlung();
  let detail: KonfliktDetailErgebnis;
  try {
    detail = await pruefeKonfliktDetail(zuMarkierungsAuswahl(auswahl), sammlung.meldungEmpfangen);
  } catch (fehler) {
    const lokal = await schliesseKonfliktMeldungenAb(sammlung, false, false, mobil);
    throw new Error(lokal ?? 'Der Konflikt konnte nicht geprüft werden.', { cause: fehler });
  }
  const lokal = await schliesseKonfliktMeldungenAb(sammlung, true, false, mobil);
  if (lokal) throw new Error(lokal);
  return detail;
}
