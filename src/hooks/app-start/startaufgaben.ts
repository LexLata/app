// Gemeinsame Startaufgaben je Fensterkontext; Rust vergibt den Besitzer, bestätigt nur dessen
// aktuellen Schritt und hält Fehler und Vorbehalte für alle wartenden Hauptfenster.
import { rufeBefehl } from '@/lib/plattform/tauri-befehle/tauri-befehle.index';
import { hoereImEigenenFenster } from '@/lib/plattform/fensterkommunikation/fensterkommunikation.index';
import { beiSuchverzeichnisVorbereitung } from '@/lib/gesetz-laden/gesetz-laden.index';
import { bereiteImportindizesVor } from '@/lib/import/importindex/importindex.index';
import type { Plattformart } from '@/lib/plattform/plattformart';
import { erstelleStartschritte, IMPORTINDEX_FEHLER, IMPORTINDEX_SCHRITT } from './startschritte';

type Stand = Awaited<ReturnType<typeof leseStand>>;

function leseStand() {
  return rufeBefehl('startaufgaben_fortschritt');
}

function meldungVon(fehler: unknown) {
  return fehler instanceof Error ? fehler.message : String(fehler);
}

/**
 * Kooperative Freigabe der nachrangigen Startschritte (ab Schritt 1) im eigenen Fenster: Solange
 * eine Zurückhaltung besteht (Indexcache-Bereithaltung noch nicht abgeschlossen oder
 * fehlgeschlagen), beginnt dieses Fenster als Besitzer keinen weiteren Schritt. Kein Warten auf
 * andere Fenster; keine eigene Aufgabenwarteschlange.
 */
export function erstelleNachrangfreigabe() {
  const zurueckhaltungen = new Set<symbol>();
  const warter = new Set<() => void>();
  function pruefe() {
    if (zurueckhaltungen.size > 0) return;
    for (const wecke of [...warter]) wecke();
    warter.clear();
  }
  return {
    /** Hält zurück, bis die gelieferte (idempotente) Freigabe aufgerufen wird. */
    zurueckhalten(): () => void {
      const kennung = Symbol('zurueckhaltung');
      zurueckhaltungen.add(kennung);
      return () => {
        zurueckhaltungen.delete(kennung);
        pruefe();
      };
    },
    abwarten(): Promise<void> {
      if (zurueckhaltungen.size === 0) return Promise.resolve();
      return new Promise<void>((resolve) => warter.add(resolve));
    },
  };
}

export type Nachrangfreigabe = ReturnType<typeof erstelleNachrangfreigabe>;

/** Bereitet im eigenen Kontext vor (teilt laufenden Versuch und vollständiges Ergebnis).
 * `nachtragen`: ein nun vollständiges Ergebnis hebt den nativen Vorbehalt auf. */
export async function bereiteImportindizesImKontextVor(nachtragen = false): Promise<void> {
  const abgleich = await bereiteImportindizesVor();
  if (nachtragen && abgleich.art === 'vollstaendig')
    await rufeBefehl('startaufgaben_vorbehalt_aufheben', { schritt: IMPORTINDEX_SCHRITT });
  if (abgleich.art === 'fehlgeschlagen') throw new Error(IMPORTINDEX_FEHLER);
}

/**
 * Empfänger der App-Startaufgaben eines Fensterkontexts. `starten` meldet das Fenster an
 * (erst nach der ersten Anzeige bzw. Sitzungswiederherstellung) und arbeitet als nativer
 * Besitzer die Schritte ab. `importindizesVorbereiten` ist der Bedarfspfad.
 */
export function empfangeAppStartAufgaben(
  plattform: Plattformart = 'desktop',
  nachrang: Nachrangfreigabe = erstelleNachrangfreigabe(),
) {
  const anmeldung = crypto.randomUUID();
  let aktiv = true;
  let laeuft = false;
  let erneut = false;
  let angemeldet = false;
  /** Dieses Fenster hat einen Schritt fehlschlagen lassen und wiederholt nach Abgleich. */
  let eigenerFehlschlag = false;
  let technischerFehler: { ursache: unknown } | undefined;
  /** Auftrag in Arbeit; ein technischer Fehler wird für ihn als Fehlschlag gemeldet. */
  let laufenderAuftrag: { kennung: number; schritt: number } | null = null;
  let registrierung: Promise<void> | undefined;
  let abmeldenListener = () => {};
  let abmeldenAbgleich = () => {};
  const warter = new Set<() => void>();
  let beenden = () => {};
  const beendet = new Promise<void>((resolve) => (beenden = resolve));
  const schritte = erstelleStartschritte(plattform, () => aktiv);
  let abschluss = Promise.resolve();

  function weckeWarter() {
    for (const wecke of [...warter]) wecke();
  }
  function naechsteWeckung() {
    return new Promise<void>((resolve) => {
      const wecke = () => {
        warter.delete(wecke);
        resolve();
      };
      warter.add(wecke);
    });
  }
  function pruefeVerfuegbar() {
    if (technischerFehler) throw technischerFehler.ursache;
    if (!aktiv) throw new Error('Die App-Startaufgaben dieses Fensters sind beendet.');
  }
  /** Nachrangige Schritte überholen die Indexcache-Bereithaltung dieses Fensters nicht. */
  async function nachrangAbwarten(schritt: number) {
    if (schritt > IMPORTINDEX_SCHRITT) await Promise.race([nachrang.abwarten(), beendet]);
  }
  async function fuehreSchritteAus() {
    let auftrag = await rufeBefehl('startaufgaben_lesen', { anmeldung });
    while (aktiv && auftrag) {
      laufenderAuftrag = auftrag;
      await new Promise<void>((resolve) => setTimeout(resolve, 0));
      if (!aktiv) return;
      await nachrangAbwarten(auftrag.schritt);
      if (!aktiv) return;
      const schritt = schritte[auftrag.schritt];
      if (!schritt) throw new Error('Unbekannte App-Startaufgabe');
      let vorbehalt;
      try {
        vorbehalt = await schritt();
      } catch (fehler) {
        if (!aktiv) return;
        // Fehler werden nicht bestätigt: Folgeschritte warten auf eine Wiederholung.
        console.error(`App-Startaufgabe ${auftrag.schritt} fehlgeschlagen:`, fehler);
        eigenerFehlschlag = true;
        await rufeBefehl('startaufgaben_fehlschlagen', {
          anmeldung,
          ...auftrag,
          meldung: meldungVon(fehler),
        });
        laufenderAuftrag = null;
        weckeWarter();
        return;
      }
      if (!aktiv) return;
      auftrag = await rufeBefehl('startaufgaben_abschliessen', {
        anmeldung,
        ...auftrag,
        vorbehalt: vorbehalt ?? null,
      });
      // Eigene Bedarfe sofort neu prüfen, unabhängig vom Eintreffen des nativen Ereignisses.
      weckeWarter();
    }
    laufenderAuftrag = null;
  }
  /** Technischer Fehler beim Abarbeiten (z. B. gestörter IPC-Aufruf): wie ein fehlgeschlagener
   * Schritt nativ melden, damit Wiederholung (Bedarf bzw. Abgleich) und Besitzerwechsel greifen.
   * Nur wenn auch das scheitert, gilt der Empfänger bis zur nächsten erfolgreichen Abarbeitung
   * als technisch gestört. */
  async function meldeTechnischenFehler(fehler: unknown) {
    const auftrag = laufenderAuftrag;
    laufenderAuftrag = null;
    if (!auftrag || !aktiv) throw fehler;
    const gemeldet = await rufeBefehl('startaufgaben_fehlschlagen', {
      anmeldung,
      ...auftrag,
      meldung: meldungVon(fehler),
    });
    // Nicht gemeldet: Der Auftrag ist nativ schon erledigt oder entwertet; Stand neu lesen.
    if (gemeldet) eigenerFehlschlag = true;
    else erneut = true;
  }
  async function abarbeiten() {
    if (!aktiv) return;
    laeuft = true;
    try {
      do {
        erneut = false;
        await fuehreSchritteAus().catch((fehler: unknown) => {
          console.error('App-Startaufgaben technisch gestört:', fehler);
          return meldeTechnischenFehler(fehler);
        });
        // Erfolgreich bzw. nativ gemeldet: Bedarfe folgen wieder dem nativen Stand.
        if (angemeldet) technischerFehler = undefined;
      } while (aktiv && erneut);
    } finally {
      laeuft = false;
    }
  }
  function wecken() {
    weckeWarter();
    if (laeuft) {
      erneut = true;
      return;
    }
    abschluss = abarbeiten().catch((fehler: unknown) => {
      technischerFehler ??= { ursache: fehler };
      weckeWarter();
      console.error('App-Startaufgaben fehlgeschlagen:', fehler);
    });
  }
  function starten() {
    if (registrierung) return registrierung;
    const listener = hoereImEigenenFenster('startaufgaben-verfuegbar', wecken);
    abmeldenListener = listener.abmelden;
    // Nach einem eigenen Fehlschlag gibt der nächste erfolgreiche Abgleich die Schritte frei.
    abmeldenAbgleich = beiSuchverzeichnisVorbereitung((ergebnis) => {
      if (!ergebnis || ergebnis.fehler || !eigenerFehlschlag || !angemeldet || !aktiv) return;
      eigenerFehlschlag = false;
      void rufeBefehl('startaufgaben_wiederholen').catch(console.error);
    });
    registrierung = listener.bereit
      .then(async () => {
        if (!aktiv) return;
        await rufeBefehl('startaufgaben_anmelden', { anmeldung });
        angemeldet = true;
        if (!aktiv) await rufeBefehl('startaufgaben_abmelden', { anmeldung });
        else wecken();
      })
      .catch((fehler: unknown) => {
        technischerFehler ??= { ursache: fehler };
        weckeWarter();
        throw fehler;
      });
    return registrierung;
  }
  /** Vorbehalt des Importindexschritts: beim Bedarf zuvor bekannt → erneut versuchen,
   * während des Wartens entstanden → nutzbar oder konkreter Fehler. */
  async function uebernimmImportindexstand(stand: Stand, vorBedarf: boolean) {
    const vorbehalt = stand.vorbehalte.find((v) => v.schritt === IMPORTINDEX_SCHRITT);
    if (!vorbehalt) return;
    if (vorBedarf) return bereiteImportindizesImKontextVor(true);
    if (!vorbehalt.nutzbar) throw new Error(vorbehalt.meldung);
  }
  async function importindizesVorbereiten(): Promise<void> {
    // Vor der Anmeldung (z. B. mobiler Startlink vor der ersten Anzeige) ohne Abhängigkeit
    // vom Startabschluss; der reguläre Schritt übernimmt ein vollständiges Ergebnis.
    if (!registrierung) return bereiteImportindizesImKontextVor();
    await registrierung;
    pruefeVerfuegbar();
    // Vor jedem Lesen anmelden, damit keine Weckung zwischen Lesen und Warten verloren geht.
    let weckung = naechsteWeckung();
    const stand = await leseStand();
    if (stand.schritt > IMPORTINDEX_SCHRITT) return uebernimmImportindexstand(stand, true);
    if (stand.fehler?.schritt === IMPORTINDEX_SCHRITT)
      await rufeBefehl('startaufgaben_wiederholen');
    for (;;) {
      await weckung;
      pruefeVerfuegbar();
      weckung = naechsteWeckung();
      const neu = await leseStand();
      if (neu.schritt > IMPORTINDEX_SCHRITT) return uebernimmImportindexstand(neu, false);
      if (neu.fehler?.schritt === IMPORTINDEX_SCHRITT) throw new Error(neu.fehler.meldung);
    }
  }
  return {
    starten,
    importindizesVorbereiten,
    abmelden: () => {
      aktiv = false;
      beenden();
      abmeldenListener();
      abmeldenAbgleich();
      weckeWarter();
      if (angemeldet) void rufeBefehl('startaufgaben_abmelden', { anmeldung }).catch(console.error);
      return abschluss;
    },
  };
}

export type AppStartEmpfang = ReturnType<typeof empfangeAppStartAufgaben>;
