// Native Einzel-Fenster-Fassade für ältere App-Abnahmen; getrennte Fenster prüfen die Phasenabnahmen.
export function startaufgabenBefehlsgrenze(nurImportindex = false) {
  let schritt = 0;
  let fehler: { schritt: number; meldung: string } | null = null;
  const auftrag = () =>
    !fehler && schritt < (nurImportindex ? 1 : 5) ? { kennung: 1, schritt } : null;
  return (befehl: string, args: Record<string, unknown> = {}) => {
    if (befehl === 'startaufgaben_fortschritt') return { schritt, fehler, vorbehalte: [] };
    if (befehl === 'startaufgaben_abmelden' || befehl === 'startaufgaben_vorbehalt_aufheben')
      return;
    if (befehl === 'startaufgaben_fehlschlagen') {
      fehler = { schritt, meldung: String(args.meldung) };
      return true;
    }
    if (befehl === 'startaufgaben_wiederholen') {
      const war = !!fehler;
      fehler = null;
      return war;
    }
    if (befehl === 'startaufgaben_abschliessen') schritt++;
    return auftrag();
  };
}
