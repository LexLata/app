// Native Prüfvorgangsbuchhaltung (commands/datei_sperre.rs) für Starttests: offene Quellen,
// offene Teilprüfungen und Vollbedarf.
export function pruefvorgangGrenze() {
  const quellen = new Set<string>();
  const pruefungen = new Set<string>();
  let vollbedarf = false;
  let nummer = 0;
  function aktualisiereVorgang(name: string, id: string) {
    if (name === 'pruefvorgang_quelle_abschliessen' && quellen.delete(id)) pruefungen.add(id);
    if (name === 'pruefvorgang_teilpruefung_abschliessen') pruefungen.delete(id);
    if (name === 'pruefvorgang_abbrechen') quellen.delete(id);
    if (name === 'pruefvorgang_fehler') {
      quellen.delete(id);
      pruefungen.delete(id);
      vollbedarf = true;
    }
  }
  /** Antwort auf einen `pruefvorgang_*`-Befehl. */
  return function pruefvorgang(name: string, args: Record<string, unknown>) {
    if (name === 'pruefvorgang_registrieren') {
      const id = `v-${++nummer}`;
      quellen.add(id);
      return id;
    }
    if (name === 'pruefvorgang_wiederholung_uebernehmen') return false;
    for (const id of Array.isArray(args.vorgaenge) ? args.vorgaenge : [])
      aktualisiereVorgang(name, id);
    if (name === 'pruefvorgang_vollbedarf') vollbedarf = true;
    if (name === 'pruefvorgang_vollpruefung_abschliessen') {
      pruefungen.clear();
      vollbedarf = false;
    }
    return { offeneQuellen: quellen.size, offenePruefungen: pruefungen.size, vollbedarf };
  };
}
