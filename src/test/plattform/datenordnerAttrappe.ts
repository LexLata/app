// Native Grenze des Datenordners für Testattrappen: beantwortet den Befehl
// datenordner_pfad mit einem festen absoluten Testordner und reicht alle
// übrigen Befehle unverändert an die jeweilige Attrappe weiter.
// eslint-disable-next-line @typescript-eslint/no-explicit-any -- Attrappen haben unterschiedlich getypte Argumente.
type Befehlsaufruf = (name: string, ...argumente: any[]) => unknown;

export function mitDatenordner(invoke: Befehlsaufruf, basis = '/daten/LexLata') {
  // eslint-disable-next-line @typescript-eslint/no-explicit-any -- gleiche Begründung: Attrappen reichen unterschiedlich getypte Ergebnisse durch.
  return (name: string, ...argumente: any[]): any =>
    name === 'datenordner_pfad' ? Promise.resolve(basis) : invoke(name, ...argumente);
}

/** Appweite Voll-Lauf-Sperre stets frei: für Tests, deren Thema nicht die Laufkoordination ist. */
export function mitFreierVollLaufSperre(invoke: Befehlsaufruf): Befehlsaufruf {
  return (name, ...argumente) => {
    if (name === 'app_vorgang_beginnen')
      return Promise.resolve({ art: 'erworben', token: 'voll-lauf' });
    if (name === 'app_vorgang_abschliessen') return Promise.resolve(null);
    return invoke(name, ...argumente);
  };
}

/** Standardantwort für Tests, deren Thema außerhalb der Vorgangskoordination liegt. */
export function mitRegistriertemImportvorgang(invoke: Befehlsaufruf, basis?: string) {
  return mitDatenordner(
    (name, ...argumente) =>
      name === 'import_aktualisierung_starten'
        ? Promise.resolve(argumente[0]?.vorgangskennung)
        : invoke(name, ...argumente),
    basis,
  );
}
