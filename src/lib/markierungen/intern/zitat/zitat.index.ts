// zitat.index.ts
//
// Zugang zur Zitatinterpretation innerhalb von markierungen.
// Die Verweismarkierungsaktion lädt ihn beim Speichern bei Bedarf.

export { parseZitat, analysiereZitatZiele } from '@/lib/markierungen/intern/zitat/zitatParser';
export type {
  ZusatzArt,
  RohNormZitat,
  AmbiguerPunkt,
} from '@/lib/markierungen/intern/zitat/zitatParser';
