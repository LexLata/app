// Interface der Fenster-Persistenz: Fensterzustand und Stapel geschlossener
// Tabs. Das Interface ist auf hooks/fenster und lib/domain/fenster
// zugeschnitten; externe Aufrufer verwenden ausschließlich diese Datei.

export type {
  FensterGeometrie,
  GespeichertesFenster,
} from '@/desktop/lib/persistenz/fenster/fensterSpeicher';
export type { GeschlossenerTab } from '@/desktop/lib/persistenz/fenster/geschlosseneTabsSpeicher';
export {
  alleFensterLabels,
  entferneFensterZustand,
  ladeFensterZustand,
  speichereFensterZustand,
  uebernehmeFensterZustandNachMain,
  FensterUebernahmeFehler,
} from '@/desktop/lib/persistenz/fenster/fensterSpeicher';
export {
  geschlossenenTabPoppen,
  geschlossenenTabPushen,
  geschlosseneTabsMenuStatusSynchronisieren,
  geschlosseneTabsNachGesetzesloeschung,
} from '@/desktop/lib/persistenz/fenster/geschlosseneTabsSpeicher';
export {
  hauptFensterGeometrieFuerRustSpeichern,
  letzteFensterGeometrieSpeichern,
  letzteFensterGeometrieLesen,
} from '@/desktop/lib/persistenz/fenster/fensterGeometrieSpeicher';
