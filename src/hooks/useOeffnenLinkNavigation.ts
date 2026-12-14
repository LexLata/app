// Suchspezifische Ausführung eines Öffnen-Links in beiden Apps: erster Treffer des
// Linktexts, nötigenfalls mit Import, sonst Öffnen-Ansicht mit Linkeingabe und Meldung.
// Zustellung, Kennung, Lebensdauer und Reihenfolge der Aufträge gehören der App
// (Desktop: nativer Empfänger in useInterneNavigation; Mobile: useMobileOeffnenLinks).
import { leseSuchverzeichnis } from '@/lib/persistenz/gesetz/gesetz.index';
import {
  bereiteSuchverzeichnisVor,
  beiSuchverzeichnisVorbereitung,
  holeSuchverzeichnisFortschritt,
} from '@/lib/gesetz-laden/gesetz-laden.index';
import { useCallback } from 'react';
import type { Navigationsziel, SuchOverlayVorbelegung } from '@/lib/domain/app/appTypes';
import type { OeffnenLinkZiel } from '@/lib/domain/app/tiefenLink';
import {
  berechneTreffer,
  brauchtImportindexPruefung,
  parseSuchanfrage,
} from '@/lib/domain/app/oeffnen/oeffnen.index';
import {
  beiImportindexInvalidiert,
  istImportindexSuchbestandAktuell,
  sucheKandidatenAlleQuellen,
} from '@/lib/import/importindex/importindex.index';
import type {
  AbschlussMelden,
  Oeffnungsfehleranzeige,
  Suchimport,
} from '@/hooks/oeffnungssteuerung/oeffnungssteuerung.index';
import { importangebotsziel } from '@/hooks/oeffnen-treffer/oeffnen-treffer.index';

/** Ergebnis eines Öffnen-Link-Versuchs: erledigt (angezeigt oder Rückmeldung gezeigt),
 * abgelöst (der Auftrag gilt nicht mehr) oder vorübergehend unausführbar (der Bestand war
 * nicht verlässlich lesbar; die App wiederholt nach dem nächsten erfolgreichen Abgleich). */
export type OeffnenLinkErgebnis = 'erledigt' | 'abgeloest' | 'unausfuehrbar';

/** Gemeinsamer Maßstab für den Abschluss der Öffnung eines Linkziels: Erfolg, fehlendes
 * Normziel oder fehlendes Gesetz erledigen den Auftrag, ein unlesbarer Bestand nicht. */
export function oeffnenLinkErgebnis(
  erfolg: boolean,
  grund?: Parameters<AbschlussMelden>[1],
): OeffnenLinkErgebnis {
  if (erfolg || grund === 'normziel' || grund === 'fehlt') return 'erledigt';
  return grund === 'nicht-lesbar' ? 'unausfuehrbar' : 'abgeloest';
}

/** Gemeinsamer Wiederholungsanstoß: meldet jeden erfolgreichen Suchverzeichnisabgleich,
 * nach dem der Bestand vollständig lesbar ist. */
export function beiErfolgreichemSuchverzeichnisabgleich(anstossen: () => void) {
  return beiSuchverzeichnisVorbereitung((abschluss) => {
    if (abschluss?.abgeglichen && !abschluss.eintraege.some((e) => e.status === 'nicht-lesbar'))
      anstossen();
  });
}

const BESTAND_UNLESBAR = 'Das Gesetz konnte nicht verlässlich geladen werden.';

interface Optionen {
  /** Vorbereitung der Importindizes, auf die der Auftrag zuerst wartet; ein Fehler beendet
   * den Auftrag mit der Meldung zu den Importangeboten. */
  importindizesVorbereiten?: () => Promise<void>;
  /** Zeigt die Öffnen-Ansicht mit Linkeingabe und Meldung (ohne Treffer, Fehler). */
  zeigeSuchfehler: (zustand: Exclude<SuchOverlayVorbelegung, string>) => void;
}

/**
 * Liefert die Ausführung eines Öffnen-Links. Sie sucht ohne aktives Gesetz oder Anzeigezeitpunkte
 * mit der Standard-EU-Sichtbarkeit, öffnet den ersten tatsächlichen Treffer über `oeffnen`
 * (Importangebote mit Suchauftrag) und zeigt bei fehlenden Treffern oder Fehlern beim
 * Import oder Laden der Importangebote die Öffnen-Ansicht.
 * `istAktuell` prüft vor jeder Wirkung, ob der Auftrag noch gilt. Bei „unausfuehrbar“
 * merkt die App den Auftrag bis zum nächsten erfolgreichen Abgleich vor.
 */
export function useOeffnenLinkNavigation({ importindizesVorbereiten, zeigeSuchfehler }: Optionen) {
  return useCallback(
    async (
      auftrag: OeffnenLinkZiel,
      istAktuell: () => Promise<boolean>,
      oeffnen: (
        ziel: Navigationsziel,
        suchimport?: Suchimport,
      ) => void | Promise<OeffnenLinkErgebnis>,
      /** Wiederholung nach Abgleich: zeigt die Meldung zum unlesbaren Bestand nicht erneut. */
      wiederholung = false,
    ): Promise<OeffnenLinkErgebnis> => {
      const { suchtext } = auftrag;
      let indexGeneration = 0;
      let auswahlGeneration = 0;
      let verzeichnisGeneration = 0;
      let auswahlVerzeichnisGeneration = 0;
      const verzeichnisAbmelden = beiSuchverzeichnisVorbereitung(() => {
        if (!holeSuchverzeichnisFortschritt()) verzeichnisGeneration++;
      });
      const abmelden = beiImportindexInvalidiert(() => {
        indexGeneration++;
      });
      const fehler = async (meldung: string): Promise<OeffnenLinkErgebnis> => {
        if (!(await istAktuell())) return 'abgeloest';
        zeigeSuchfehler({ suchtext, meldung, ohneAktivesGesetz: true });
        return 'erledigt';
      };
      try {
        await importindizesVorbereiten?.();
        if (!(await istAktuell())) return 'abgeloest';
        const bestandUnlesbar = async (): Promise<OeffnenLinkErgebnis> => {
          // Beim ersten Versuch Linkeingabe mit Meldung; der Auftrag bleibt vorgemerkt.
          if (!wiederholung && (await fehler(BESTAND_UNLESBAR)) === 'abgeloest') return 'abgeloest';
          return (await istAktuell()) ? 'unausfuehrbar' : 'abgeloest';
        };
        // Ein gespeichertes „abgeglichen“ kann aus einem früheren Lauf stammen: Vorläufige
        // installierte Treffer genügen, Import- und Leertrefferentscheidungen erst nach
        // Bestätigung des aktuellen Dateibestands in diesem Versuch.
        let bestaetigt = false;
        let verzeichnis = await leseSuchverzeichnis();
        if (!istVerzeichnisLesbar(verzeichnis)) {
          bestaetigt = await bereiteSuchverzeichnisVor();
          verzeichnis = await leseSuchverzeichnis();
        }
        if (!istVerzeichnisLesbar(verzeichnis)) return await bestandUnlesbar();
        const anfrage = parseSuchanfrage(suchtext);
        // Importfehler zeigt das Suchoverlay mit der Linkeingabe; der Auftrag ist erledigt.
        let importfehler: Oeffnungsfehleranzeige | undefined;
        function oeffneTreffer(treffer: ReturnType<typeof berechneTreffer>[number]) {
          if (treffer.art === 'installiert')
            return oeffnen({
              gesetzesreferenz: treffer.gesetzesreferenz,
              xmlId: treffer.norm?.xmlId,
              nurInstalliert: true,
            });
          const { gesetzesreferenz, suche } = importangebotsziel(treffer, anfrage);
          return oeffnen(
            { gesetzesreferenz },
            {
              suche,
              vorAnzeige: istAktuell,
              // Ein unlesbarer Bestand bleibt ohne Meldung; der Auftrag wartet auf das Nachladen.
              fehlerZeigen: (fehler) => {
                if (!fehler.bestandUnlesbar) importfehler = fehler;
              },
            },
          );
        }
        function oeffneErstenTreffer(index: Parameters<typeof berechneTreffer>[3]) {
          if (suchtext.trim() === '§') return undefined;
          const treffer = berechneTreffer(suchtext, verzeichnis.eintraege, null, index)[0];
          if (!bestaetigt && treffer?.art !== 'installiert') return 'bestaetigen' as const;
          return treffer ? { geoeffnet: oeffneTreffer(treffer) } : undefined;
        }
        async function waehleErstenTreffer() {
          let index: Awaited<ReturnType<typeof sucheKandidatenAlleQuellen>> | null = null;
          // Auftragsprüfung und Indexladen können beide Invalidierungen überholen.
          while (true) {
            const generation = verzeichnisGeneration;
            verzeichnis = await leseSuchverzeichnis();
            if (!(await istAktuell())) return 'abgeloest';
            if (generation !== verzeichnisGeneration) continue;
            index = aktuellerSuchindex(index);
            if (!index && brauchtImportindexPruefung(suchtext)) {
              const vorLaden = indexGeneration;
              index = await sucheKandidatenAlleQuellen();
              // Ohne Invalidierung während des Ladens kann ein nicht aktuelles Ergebnis
              // nie mehr aktuell werden (z. B. nach pagehide): abbrechen statt neu laden.
              if (!istImportindexSuchbestandAktuell(index) && vorLaden === indexGeneration)
                return 'unausfuehrbar';
              continue;
            }
            auswahlGeneration = indexGeneration;
            auswahlVerzeichnisGeneration = verzeichnisGeneration;
            // Auswahl und Öffnungsbeginn im selben Abschluss: dazwischen kein
            // weiteres Await, das einen schon abgelösten Import beginnen ließe.
            // (Der synchrone Anfang von waehleBestaetigt umfasst die erste Auswahl.)
            const auswahl = await waehleBestaetigt(index);
            if (auswahl !== 'erneut') return auswahl;
          }
        }
        /** Wählt; verlangt die Auswahl eine Bestätigung, wird der Dateibestand bestätigt und mit
         * demselben Index erneut gewählt (ein Teilergebnis wird nur einmal gelesen).
         * „erneut“ nach zwischenzeitlicher Indexinvalidierung. */
        async function waehleBestaetigt(index: Parameters<typeof berechneTreffer>[3]) {
          const vorlaeufig = oeffneErstenTreffer(index);
          if (vorlaeufig !== 'bestaetigen') return vorlaeufig;
          bestaetigt = true;
          if (!(await bereiteSuchverzeichnisVor())) return 'unlesbar' as const;
          verzeichnis = await leseSuchverzeichnis();
          if (!(await istAktuell())) return 'abgeloest' as const;
          auswahlVerzeichnisGeneration = verzeichnisGeneration;
          if (auswahlGeneration !== indexGeneration) return 'erneut' as const;
          const auswahl = oeffneErstenTreffer(index);
          // Nach der Bestätigung verlangt die Auswahl keine weitere.
          return auswahl === 'bestaetigen' ? ('unlesbar' as const) : auswahl;
        }
        async function pruefeLeertreffer(): Promise<OeffnenLinkErgebnis | null> {
          if (!(await istAktuell())) return 'abgeloest';
          // Auch der letzte native Check darf keine alte Leertrefferentscheidung
          // freigeben. Wiederholen nur nach tatsächlicher Invalidierung.
          if (
            auswahlGeneration !== indexGeneration ||
            auswahlVerzeichnisGeneration !== verzeichnisGeneration
          )
            return null;
          zeigeSuchfehler({
            suchtext,
            meldung: 'Kein Treffer für diesen Link.',
            ohneAktivesGesetz: true,
          });
          return 'erledigt';
        }
        async function oeffneAuswahl(
          geoeffnet: ReturnType<typeof oeffneTreffer>,
        ): Promise<OeffnenLinkErgebnis> {
          const ergebnis = (await geoeffnet) ?? 'erledigt';
          if (importfehler) return fehler(importfehler.text);
          // Ein schon abgelöster Auftrag wird nicht zur Wiederholung vorgemerkt.
          if (ergebnis === 'unausfuehrbar' && !(await istAktuell())) return 'abgeloest';
          return ergebnis;
        }
        async function fuehreAuswahlAus(): Promise<OeffnenLinkErgebnis> {
          while (true) {
            const auswahl = await waehleErstenTreffer();
            if (auswahl === 'unlesbar') return await bestandUnlesbar();
            if (typeof auswahl === 'string') return auswahl;
            if (!auswahl) {
              const entscheidung = await pruefeLeertreffer();
              if (entscheidung === null) continue;
              return entscheidung;
            }
            // Ein bereits begonnener Import bleibt an seinem Auftrag hängen.
            return oeffneAuswahl(auswahl.geoeffnet);
          }
        }
        return await fuehreAuswahlAus();
      } catch (ursache) {
        console.error('Öffnen-Link konnte nicht ausgewertet werden:', ursache);
        return fehler('Importangebote konnten nicht geladen werden.');
      } finally {
        abmelden();
        verzeichnisAbmelden();
      }
    },
    [importindizesVorbereiten, zeigeSuchfehler],
  );
}

function aktuellerSuchindex(
  bestand: Awaited<ReturnType<typeof sucheKandidatenAlleQuellen>> | null,
) {
  return bestand && istImportindexSuchbestandAktuell(bestand) ? bestand : null;
}

function istVerzeichnisLesbar(verzeichnis: Awaited<ReturnType<typeof leseSuchverzeichnis>>) {
  return (
    verzeichnis.abgeglichen &&
    !verzeichnis.eintraege.some((eintrag) => eintrag.status === 'nicht-lesbar')
  );
}
