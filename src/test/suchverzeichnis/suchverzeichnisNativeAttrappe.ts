// Native Datei- und Sperrattrappe für öffentliche Suchverzeichnis- und Importabnahmen.
const { mitRegistriertemImportvorgang } = await vi.hoisted(
  () => import('@/test/plattform/datenordnerAttrappe'),
);
import { beforeEach, vi } from 'vitest';
import { verweigereRessourcenAuflistung } from '@/test/plattform/ressourcenAuflistung';
import { initialisiereMarkierungen } from '@/lib/markierungen/markierungskonflikte/markierungskonflikte.index';
const suchverzeichnisNativ = vi.hoisted(() => ({
  dateien: new Map<string, string>(),
  invoke: vi.fn(),
  lesen: vi.fn(),
  ordnerFehler: false,
  zeit: 1,
  sperrfehler: 0,
  stempel: new Map<string, number>(),
  sperren: new Map<string, Promise<void>>(),
  freigaben: new Map<string, () => void>(),
  nummer: 0,
  pruefwarte: Promise.resolve(),
  pruefungBlockieren: false,
  /** Ordnerauflistungen (readDir und nativer Stempelbefehl) in Aufrufreihenfolge. */
  auflistungen: new Array<string>(),
}));
vi.mock('@tauri-apps/api/core', () => ({
  invoke: mitRegistriertemImportvorgang(suchverzeichnisNativ.invoke),
  isTauri: () => false,
}));
vi.mock('@tauri-apps/api/path', () => ({
  join: async (...t: string[]) => t.join('/'),
  resolveResource: async (p: string) => p,
}));
vi.mock('@tauri-apps/api/event', () => ({ emit: vi.fn(), emitTo: vi.fn() }));
vi.mock('@tauri-apps/api/window', () => ({ getCurrentWindow: () => ({ label: 'main' }) }));
const relativ = (p: string) => p.replace('/daten/LexLata/', '');
vi.mock('@tauri-apps/plugin-fs', () => ({
  exists: async (p: string) => suchverzeichnisNativ.dateien.has(relativ(p)),
  mkdir: async () => {},
  readTextFile: (p: string) => suchverzeichnisNativ.lesen(relativ(p)),
  readDir: async (pfad: string) => {
    suchverzeichnisNativ.auflistungen.push(relativ(pfad));
    if (suchverzeichnisNativ.ordnerFehler) throw Error('gesperrt');
    verweigereRessourcenAuflistung(relativ(pfad));
    return [...suchverzeichnisNativ.dateien.keys()]
      .filter(
        (p) =>
          p.startsWith(relativ(pfad) + '/') && !p.slice(relativ(pfad).length + 1).includes('/'),
      )
      .map((p) => ({ name: p.slice(relativ(pfad).length + 1), isFile: true }));
  },
}));
export const ref = { kurztitel: 'Probe', normgeber: 'de-bund' };
export const xml =
  '<gesetz><infos><kurztitel>Probe</kurztitel><langtitel>Probegesetz</langtitel><normgeber>de-bund</normgeber><quellabrufzeit>2025-01-02T03:04:05Z</quellabrufzeit></infos><inhalt><norm id="p1"><bezeichnung>§ 1</bezeichnung><text><absatz>Inhalt</absatz></text></norm></inhalt></gesetz>';
async function erwerbeSperre(pfad: string): Promise<string> {
  if (pfad === 'markierungskonflikte.xml' && suchverzeichnisNativ.pruefungBlockieren)
    await suchverzeichnisNativ.pruefwarte;
  if (pfad === 'cache/suchverzeichnis.json' && suchverzeichnisNativ.sperrfehler > 0) {
    suchverzeichnisNativ.sperrfehler--;
    throw 'wartefrist';
  }
  const vor = suchverzeichnisNativ.sperren.get(pfad);
  const token = `${pfad}-${++suchverzeichnisNativ.nummer}`;
  const jetzt = new Promise<void>((resolve) => suchverzeichnisNativ.freigaben.set(token, resolve));
  suchverzeichnisNativ.sperren.set(pfad, jetzt);
  await vor;
  return token;
}

beforeEach(() => {
  initialisiereMarkierungen();
  suchverzeichnisNativ.dateien.clear();
  suchverzeichnisNativ.stempel.clear();
  suchverzeichnisNativ.sperren.clear();
  suchverzeichnisNativ.freigaben.clear();
  suchverzeichnisNativ.sperrfehler = 0;
  suchverzeichnisNativ.ordnerFehler = false;
  suchverzeichnisNativ.pruefwarte = Promise.resolve();
  suchverzeichnisNativ.pruefungBlockieren = false;
  suchverzeichnisNativ.zeit = 1;
  suchverzeichnisNativ.auflistungen = [];
  suchverzeichnisNativ.invoke.mockReset();
  suchverzeichnisNativ.lesen.mockReset();
  suchverzeichnisNativ.lesen.mockImplementation(async (p) => {
    const t = suchverzeichnisNativ.dateien.get(p);
    if (t === undefined) throw Error('fehlt');
    return t;
  });
  suchverzeichnisNativ.invoke.mockImplementation(async (name, args) => {
    if (name === 'gesetz_dateistempel_lesen') {
      suchverzeichnisNativ.auflistungen.push('gesetze');
      if (suchverzeichnisNativ.ordnerFehler) throw Error('gesperrt');
      return [...suchverzeichnisNativ.dateien]
        .filter(([p]) => p.startsWith('gesetze/') && p.toLowerCase().endsWith('.xml'))
        .map(([p, t]) => ({
          name: p.slice(8),
          dateistempel: {
            groesse: String(t.length),
            aenderungszeit: String(suchverzeichnisNativ.stempel.get(p) ?? 1),
          },
        }));
    }
    if (name === 'datei_sperre_erwerben') return erwerbeSperre(args.relativerPfad);
    if (name === 'datei_sperre_freigeben') suchverzeichnisNativ.freigaben.get(args.token)?.();
    if (['datei_sperre_fortsetzen', 'gesetz_vorgangs_sperre_versuchen_zu_erhalten'].includes(name))
      return true;
    if (name === 'atomar_datei_schreiben' || name === 'aktualisiere_gesetzesmetadaten') {
      suchverzeichnisNativ.dateien.set(args.relativerPfad, args.inhalt);
      suchverzeichnisNativ.stempel.set(args.relativerPfad, ++suchverzeichnisNativ.zeit);
    }
    if (name === 'app_daten_loeschen') suchverzeichnisNativ.dateien.delete(args.relativerPfad);
    if (name === 'pruefvorgang_registrieren') return `v-${++suchverzeichnisNativ.nummer}`;
    if (name === 'pruefvorgang_quellen_abwarten') return suchverzeichnisNativ.pruefwarte;
    // Dieser Befehl liefert einen booleschen Budgetentscheid, keinen Prüfstand.
    if (name === 'pruefvorgang_wiederholung_uebernehmen') return false;
    if (name.startsWith('pruefvorgang_'))
      return { offeneQuellen: 0, offenePruefungen: 0, vollbedarf: false };
    if (name === 'archiviere_beschaedigte_datei') {
      const inhalt = suchverzeichnisNativ.dateien.get(args.relativerPfad);
      if (inhalt === undefined || inhalt !== args.erwarteterInhalt)
        return { status: 'veraendert', sicherungspfad: null };
      const sicherungspfad = `${args.relativerPfad}.bak`;
      suchverzeichnisNativ.dateien.set(sicherungspfad, inhalt);
      suchverzeichnisNativ.dateien.delete(args.relativerPfad);
      return { status: 'archiviert', sicherungspfad };
    }
  });
});

export { suchverzeichnisNativ };
