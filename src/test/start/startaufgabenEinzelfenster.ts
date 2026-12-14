// Native Startkoordination für ein einzelnes Hauptfenster (Mobile-Abnahmen): Besitzer,
// Schritte, Fehler, Vorbehalte und Weckereignis wie commands/startaufgaben.rs.
type Vorbehalt = { nutzbar: boolean; meldung: string };

/** Liest das Vorbehaltsargument von `startaufgaben_abschliessen` (fehlend oder null: keiner). */
export function leseVorbehalt(wert: unknown): Vorbehalt | null {
  if (typeof wert !== 'object' || wert === null) return null;
  return {
    nutzbar: 'nutzbar' in wert && wert.nutzbar === true,
    meldung: 'meldung' in wert ? String(wert.meldung) : '',
  };
}

export function startaufgabenEinzelfenster(wecken: () => void) {
  let besitzer: string | undefined;
  let kennung = 0;
  let schritt = 0;
  let fehler: { schritt: number; meldung: string } | null = null;
  let vorbehalte: Array<Vorbehalt & { schritt: number }> = [];
  const auftrag = (anmeldung: unknown) =>
    besitzer === anmeldung && schritt < 5 && !fehler ? { kennung, schritt } : null;
  const gueltig = (args: Record<string, unknown>) =>
    !!auftrag(args.anmeldung) && args.kennung === kennung && args.schritt === schritt;
  return {
    get stand() {
      return { schritt, fehler, vorbehalte };
    },
    /** Antwort auf einen `startaufgaben_*`-Befehl; `undefined` für fremde Befehle. */
    befehl(name: string, args: Record<string, unknown>): { antwort: unknown } | undefined {
      switch (name) {
        case 'startaufgaben_anmelden':
          if (!besitzer) {
            besitzer = String(args.anmeldung);
            kennung++;
          }
          return { antwort: auftrag(args.anmeldung) };
        case 'startaufgaben_lesen':
          return { antwort: auftrag(args.anmeldung) };
        case 'startaufgaben_fortschritt':
          return { antwort: { schritt, fehler, vorbehalte: [...vorbehalte] } };
        case 'startaufgaben_abschliessen': {
          if (!gueltig(args)) return { antwort: null };
          const vorbehalt = leseVorbehalt(args.vorbehalt);
          if (vorbehalt) vorbehalte.push({ schritt, ...vorbehalt });
          schritt++;
          queueMicrotask(wecken);
          return { antwort: auftrag(args.anmeldung) };
        }
        case 'startaufgaben_fehlschlagen':
          if (!gueltig(args)) return { antwort: false };
          fehler = { schritt, meldung: String(args.meldung) };
          queueMicrotask(wecken);
          return { antwort: true };
        case 'startaufgaben_wiederholen':
          if (!fehler) return { antwort: false };
          fehler = null;
          kennung++;
          queueMicrotask(wecken);
          return { antwort: true };
        case 'startaufgaben_vorbehalt_aufheben':
          vorbehalte = vorbehalte.filter((v) => v.schritt !== args.schritt);
          return { antwort: undefined };
        case 'startaufgaben_abmelden':
          if (besitzer === args.anmeldung) {
            besitzer = undefined;
            fehler = null;
          }
          return { antwort: undefined };
        default:
          return undefined;
      }
    },
  };
}
