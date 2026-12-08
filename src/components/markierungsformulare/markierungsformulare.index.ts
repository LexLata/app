// Gemeinsame Markierungsformulare und ihre Abschlussmeldungen.

/** Kommentarzustand, Ausgangsstellenprüfung und Speicherablauf für Desktop und Mobile. */
export {
  useKommentarformular,
  type KommentarAbschlussStand,
} from './kommentar/useKommentarformular';
/** Gemeinsame Felder, Textbezug und Meldungen des Kommentars. */
export { KommentarFormularInhalt } from './kommentar/KommentarFormularInhalt';

/** Eingabe, Prüfung, Import und Speicherabschluss des Verweisformulars. */
export { useVerweisformular } from './verweismarkierung/useVerweisformular';
/** Gemeinsame Felder, Meldungen und Aktionen, mit Platzierung durch die jeweilige Hülle. */
export { VerweisFormularInhalt } from './verweismarkierung/VerweisFormularInhalt';
/** Ergänzt Meldungen um den tatsächlich erreichten Markierungsabschluss. */
export {
  ergaenzeMarkierungsHinweise,
  uebergebeMarkierungsFensterHinweise,
} from './markierungsHinweise';
